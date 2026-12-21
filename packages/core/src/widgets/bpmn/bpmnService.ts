import { BehaviorSubject, type Observable } from 'rxjs';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import {
  MultiKindToolServiceBase,
  type MultiKindFrameHost,
  type MultiKindLineHost,
} from '../base/multiKindToolServiceBase';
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
import { resolveSmartBpmnFlowPatch } from './smartFlow';

/** BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：'bpmn' 模式唯一指针注册者，按 kind 转发。 */
export class BpmnService extends MultiKindToolServiceBase<BpmnKind> {
  readonly validation$ = new BehaviorSubject<string>('');
  private readonly createTool: BpmnCreateService;
  private lastIssues: IBpmnValidationIssue[] = [];

  constructor(
    viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly selector: ISelectorService,
    symbolService: Pick<SymbolService, 'createSymbol'>,
    frame: MultiKindFrameHost | null,
    line: MultiKindLineHost | null,
    private readonly widgetsChanged$: Observable<void>,
  ) {
    super('bpmn', BPMN_DEFAULT_KIND, viewport, frame, line);
    this.createTool = new BpmnCreateService(viewport, engine, history, selector, symbolService);
    this.attachDrawPolicyProbe((prev) => () => {
      if (this.viewport.cursorMode$.value !== 'bpmn' || !isBpmnFlowKind(this.currentKind)) {
        return prev?.();
      }
      return BPMN_DRAW_POLICIES[this.currentKind];
    });
    if (line) {
      const prevResolver = line.smartFlowResolver ?? null;
      line.smartFlowResolver = resolveSmartBpmnFlowPatch;
      this.addDisposable(() => {
        if (line.smartFlowResolver === resolveSmartBpmnFlowPatch) {
          line.smartFlowResolver = prevResolver;
        }
      });
    }
    this.syncTarget();
  }

  protected override isKind(value: string): value is BpmnKind {
    return isBpmnKind(value);
  }

  protected override resolvePreset(kind: BpmnKind) {
    return isBpmnPoolKind(kind) ? BPMN_POOL_PRESETS[kind] : null;
  }

  protected override resolveTarget(kind: BpmnKind): IPointerHandlers {
    if (isBpmnPoolKind(kind)) return this.frame?.handlers ?? {};
    if (isBpmnFlowKind(kind)) return this.line?.drawHandlers ?? {};
    if (isBpmnCreateKind(kind)) this.createTool.setKind(kind);
    return this.createTool.handlers;
  }

  bindGridSnap(probe: () => boolean): void {
    this.createTool.bindGridSnap(probe);
  }

  override initialize(): void {
    super.initialize();
    this.addDisposable(
      this.widgetsChanged$.subscribe(() => {
        if (this.validation$.value !== '') this.clearValidation();
      }),
    );
  }

  protected override onModeExit(): void {
    this.clearValidation();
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
