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
  MultiKindToolTrait,
  type IMultiKindFrameHost,
  type IMultiKindLineHost,
} from '../../traits/multiKindToolTrait';
import type { SymbolService } from '../../widgets/symbol/symbolService';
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

/** BpmnService 构造核心依赖 */
export interface IBpmnCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly history: IHistoryService;
  readonly selector: ISelectorService;
}

/** BpmnService 构造协作者依赖 */
export interface IBpmnDeps {
  readonly symbolService: Pick<SymbolService, 'createSymbol'>;
  readonly frame: IMultiKindFrameHost | null;
  readonly line: IMultiKindLineHost | null;
  readonly widgetsChanged$: Observable<void>;
}

/** BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：'bpmn' 模式唯一指针注册者，按 kind 转发。 */
export class BpmnService extends MultiKindToolTrait<BpmnKind> {
  readonly validation$ = new BehaviorSubject<string>('');
  private readonly createTool: BpmnCreateService;
  private lastIssues: IBpmnValidationIssue[] = [];
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly history: IHistoryService;
  private readonly selector: ISelectorService;
  private readonly widgetsChanged$: Observable<void>;

  constructor(core: IBpmnCore, deps: IBpmnDeps) {
    super('bpmn', BPMN_DEFAULT_KIND, core.viewport, deps.frame, deps.line);
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.history = core.history;
    this.selector = core.selector;
    this.widgetsChanged$ = deps.widgetsChanged$;
    this.createTool = new BpmnCreateService(
      core.viewport,
      core.engine,
      core.history,
      core.selector,
      deps.symbolService,
    );
    this.registerDrawPolicy(() =>
      isBpmnFlowKind(this.currentKind) ? BPMN_DRAW_POLICIES[this.currentKind] : undefined,
    );
    if (deps.line?.registerSmartFlowResolver) {
      this.addDisposable(deps.line.registerSmartFlowResolver(resolveSmartBpmnFlowPatch));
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
