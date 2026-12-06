import { BehaviorSubject, type Observable } from 'rxjs';
import { Disposable } from '../../base/disposable';
import type {
  FrameData,
  IDataEngineService,
  IHistoryService,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import type { ILineDrawPolicy } from '../line/anchor/lineAxisAnchor';
import type { LineService } from '../line/lineService';
import type { FrameService } from '../frame/frameService';
import type { SymbolService } from '../symbol/symbolService';
import { BpmnCreateService } from './bpmnCreateService';
import {
  BPMN_DEFAULT_KIND,
  BPMN_DRAW_POLICIES,
  BPMN_POOL_PRESETS,
  isBpmnCreateKind,
  isBpmnFlowKind,
  isBpmnKind,
  isBpmnPoolKind,
  type BpmnKind,
} from './bpmnOptions';
import {
  validateBpmnDiagram,
  type IBpmnValidationIssue,
  type IBpmnWidgetSnapshot,
} from './bpmnValidate';

type BpmnFrame = Pick<FrameService, 'handlers' | 'createPreset'>;
type BpmnLine = Pick<LineService, 'drawHandlers' | 'drawPolicyProbe'>;

/**
 * BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：一个 CursorMode（'bpmn'）对应 15 种图元。
 * 本服务是 'bpmn' 模式的唯一指针注册者，事件到达时按 kind 转发：事件/网关与
 * 任务 → 自有创建手势；池/双泳道池 → 容器手势 + 预设（按函数引用归属清理）；
 * 三种流 → 连线拉线管线 + presetOnly 策略。校验结果经 validation$ 交给装配层
 * 写入 defaultToolOptions，React 面板只读消费，不新增公共 API 成员。
 */
export class BpmnService extends Disposable {
  private kind: BpmnKind = BPMN_DEFAULT_KIND;
  readonly kind$ = new BehaviorSubject<BpmnKind>(BPMN_DEFAULT_KIND);
  readonly validation$ = new BehaviorSubject<string>('');
  private readonly createTool: BpmnCreateService;
  private readonly prevProbe: (() => ILineDrawPolicy | undefined) | null;
  private readonly probe: () => ILineDrawPolicy | undefined;
  private ownedFramePreset: (() => Partial<FrameData>) | null = null;
  private lastIssues: IBpmnValidationIssue[] = [];

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly selector: ISelectorService,
    symbolService: Pick<SymbolService, 'createSymbol'>,
    private readonly frame: BpmnFrame | null,
    private readonly line: BpmnLine | null,
    private readonly widgetsChanged$: Observable<void>,
  ) {
    super();
    this.createTool = new BpmnCreateService(viewport, engine, history, selector, symbolService);
    this.prevProbe = line?.drawPolicyProbe ?? null;
    this.probe = () => {
      if (this.viewport.cursorMode$.value !== 'bpmn' || !isBpmnFlowKind(this.kind)) {
        return this.prevProbe?.();
      }
      return BPMN_DRAW_POLICIES[this.kind];
    };
    if (line) line.drawPolicyProbe = this.probe;
    this.targetOf(this.kind);
    this.addDisposable(() => {
      if (this.line && this.line.drawPolicyProbe === this.probe) {
        this.line.drawPolicyProbe = this.prevProbe;
      }
      this.clearOwnedFramePreset();
    });
  }

  get currentKind(): BpmnKind {
    return this.kind;
  }

  bindGridSnap(probe: () => boolean): void {
    this.createTool.bindGridSnap(probe);
  }

  /** 工具坞二级菜单写入口：合法值切换、同值忽略；preset 立即按新种类归属 */
  setKind(kind: string): void {
    if (!isBpmnKind(kind) || kind === this.kind) return;
    this.kind = kind;
    this.kind$.next(kind);
    this.targetOf(kind);
  }

  /** 只清自己写入的池预设；UML 包 / 时序片段 / 外部预设不能被误杀 */
  private clearOwnedFramePreset(): void {
    if (this.frame && this.ownedFramePreset && this.frame.createPreset === this.ownedFramePreset) {
      this.frame.createPreset = null;
    }
    this.ownedFramePreset = null;
  }

  private targetOf(kind: BpmnKind): IPointerHandlers {
    if (isBpmnPoolKind(kind)) {
      const preset = BPMN_POOL_PRESETS[kind];
      if (this.frame) {
        this.frame.createPreset = preset;
        this.ownedFramePreset = preset;
      }
      return this.frame?.handlers ?? {};
    }
    this.clearOwnedFramePreset();
    if (isBpmnFlowKind(kind)) return this.line?.drawHandlers ?? {};
    if (isBpmnCreateKind(kind)) this.createTool.setKind(kind);
    return this.createTool.handlers;
  }

  readonly handlers: IPointerHandlers = {
    onPointerDown: (e) => this.targetOf(this.kind).onPointerDown?.(e),
    onPointerMove: (e) => this.targetOf(this.kind).onPointerMove?.(e),
    onPointerUp: (e) => this.targetOf(this.kind).onPointerUp?.(e),
    onPointerUpOutside: (e) => this.targetOf(this.kind).onPointerUpOutside?.(e),
    onPointerCancel: (e) => this.targetOf(this.kind).onPointerCancel?.(e),
    onRightClick: (e) => this.targetOf(this.kind).onRightClick?.(e),
  };

  initialize(): void {
    this.viewport.registerGlobalEventListener('bpmn', this.handlers);
    const modeSub = this.viewport.cursorMode$.subscribe((mode) => {
      if (mode !== 'bpmn') {
        this.clearOwnedFramePreset();
        this.clearValidation();
      }
    });
    const changedSub = this.widgetsChanged$.subscribe(() => {
      if (this.validation$.value !== '') this.clearValidation();
    });
    this.addDisposable(() => {
      modeSub.unsubscribe();
      changedSub.unsubscribe();
    });
  }

  /** 只读快照校验；结果 JSON 推给装配层写 defaultToolOptions['bpmn'].validation */
  runValidation(): void {
    const issues = validateBpmnDiagram(this.snapshotWidgets());
    this.lastIssues = issues;
    this.validation$.next(JSON.stringify({ issues, checkedAt: Date.now() }));
  }

  /** 点击告警条目定位：空 widgetIds（缺起止事件）跳过 */
  focusValidationIssue(index: number): void {
    const issue = this.lastIssues[index];
    if (!issue || issue.widgetIds.length === 0) return;
    const alive = issue.widgetIds.filter((id) => this.engine.getModelById(id) != null);
    if (alive.length === 0) return;
    this.selector.setSelected(alive);
  }

  clearValidation(): void {
    this.lastIssues = [];
    this.validation$.next('');
  }

  private snapshotWidgets(): IBpmnWidgetSnapshot[] {
    const out: IBpmnWidgetSnapshot[] = [];
    for (const vm of this.vmEngine.getAllVms()) {
      const d = this.engine.getModelById(vm.id)?.toJSON() as Record<string, unknown> | undefined;
      if (!d) continue;
      out.push({
        id: String(d.id ?? vm.id),
        type: typeof d.type === 'string' ? d.type : vm.type,
        parentId: typeof d.parentId === 'string' ? d.parentId : undefined,
        shapeType: typeof d.shapeType === 'string' ? d.shapeType : undefined,
        badge: typeof d.badge === 'string' ? d.badge : undefined,
        symbol: typeof d.symbol === 'string' ? d.symbol : undefined,
        dashed: typeof d.dashed === 'boolean' ? d.dashed : undefined,
        startArrow: typeof d.startArrow === 'string' ? d.startArrow : undefined,
        endArrow: typeof d.endArrow === 'string' ? d.endArrow : undefined,
        startNodeId: typeof d.startNodeId === 'string' ? d.startNodeId : null,
        endNodeId: typeof d.endNodeId === 'string' ? d.endNodeId : null,
      });
    }
    return out;
  }
}
