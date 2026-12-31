import { Subject, type Observable } from 'rxjs';
import type { IRect } from '../../common/geometry';

const EMPTY_HINT$: Observable<string> = new Subject<string>();
import {
  GESTURE_PRIORITY,
  type IActivationLookup,
  type IAxisAnchor,
  type IDataEngineService,
  type IGestureArbiterRegistrar,
  type IHistoryService,
  type IInteractionStateReader,
  type ISelectorService,
  type ISequenceLookup,
  type IViewportService,
  type IVmEngineService,
  type LifelineData,
} from '../../types';
import { genId } from '../../common/id';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import {
  axisAnchorWithInset,
  axisMessageKind,
  axisPortFor,
  collectLineDatas,
  isAxisHost,
  nodeAnchorPoint,
  normalizeMessageJoins,
  r2,
  rewirePortsAfterResize,
  rewiredPorts,
  type LineService,
} from '../line';
import type { LifelineService } from './lifelineService';
import { ActivationService } from './activationService';
import { lifelineAxis, lifelineAxisOf, type LifelineHead } from './lifelineGeometry';
import {
  activationBind,
  ACTIVATION_WIDTH,
  parallelLifelineRect,
  resolveActivationHost,
  returnMessageLayout,
  RETURN_MESSAGE_EXTEND,
  RETURN_MESSAGE_GAP,
} from './sequenceOps';
import { LifelineQuickOverlay } from './lifelineQuickOverlay';
import { MultiKindToolTrait, type IMultiKindFrameHost } from '../../traits/multiKindToolTrait';
import { delegatedAnchorHostsOf, isAnchorDelegate } from '../../traits/anchorDelegateTrait';
import { getAxisAnchor } from '../../traits/axisHostTrait';
import {
  SEQUENCE_DEFAULT_KIND,
  SEQUENCE_DRAW_POLICIES,
  SEQUENCE_FRAGMENT_PRESETS,
  isFragmentKind,
  isSequenceKind,
  type SequenceKind,
} from './sequenceOptions';

export type ISequenceLine = Pick<LineService, 'drawHandlers' | 'registerDrawPolicy' | 'reattach'>;

/** 时序图工具要写的协作者（组合根注入）。缺省 = 无激活条图元 / 无片段 */
export interface ISequenceTools {
  engine: IDataEngineService;
  history: IHistoryService;
  selector: ISelectorService;
  frame?: IMultiKindFrameHost | null;
  gestureArbiter?: IGestureArbiterRegistrar;
  interaction?: Pick<IInteractionStateReader, 'isCanvasGestureBusy'>;
}

/**
 * 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：'sequence' 模式唯一注册者，
 * 按 kind 转发到生命线/激活条/连线/容器；兼任 ISequenceLookup / IActivationLookup。
 */
export class SequenceService
  extends MultiKindToolTrait<SequenceKind>
  implements IActivationLookup, ISequenceLookup
{
  private readonly activation: ActivationService | null = null;
  private readonly engine: IDataEngineService | null = null;
  private readonly history: IHistoryService | null = null;
  private readonly selection: ISelectorService | null = null;
  private readonly sequenceLine: ISequenceLine | null;
  /** 并行生命线快捷柄（单选未锁 LIFELINE 时出现；按需动态加载） */
  private lifelineOverlay: LifelineQuickOverlay | null = null;
  private overlayLoading = false;
  private overlayCancelled = false;
  private readonly interaction: Pick<IInteractionStateReader, 'isCanvasGestureBusy'> | null;
  /** 激活条工具误操作轻提示流（无 activation 协作者时为空流） */
  readonly hint$: Observable<string>;

  constructor(
    viewport: IViewportService,
    private readonly vmEngine: IVmEngineService,
    private readonly lifeline: LifelineService,
    line: ISequenceLine | null = null,
    tools: ISequenceTools | null = null,
  ) {
    super('sequence', SEQUENCE_DEFAULT_KIND, viewport, tools?.frame ?? null, line);
    this.sequenceLine = line;
    this.interaction = tools?.interaction ?? null;
    if (tools?.gestureArbiter) {
      this.addDisposable(
        tools.gestureArbiter.register(GESTURE_PRIORITY.LIFELINE_OVERLAY, (world) =>
          this.handleLifelineGestureDown(world),
        ),
      );
    }
    this.activation = tools
      ? new ActivationService(
          {
            viewport,
            engine: tools.engine,
            history: tools.history,
            selector: tools.selector,
            vmEngine,
          },
          { line },
        )
      : null;
    if (this.activation) {
      this.addDisposable(this.activation);
    }
    this.hint$ = this.activation ? this.activation.hint$ : EMPTY_HINT$;
    this.engine = tools?.engine ?? null;
    this.history = tools?.history ?? null;
    this.selection = tools?.selector ?? null;
    this.registerDrawPolicy(() => SEQUENCE_DRAW_POLICIES[this.currentKind]);
    this.syncTarget();
  }

  override initialize(): void {
    super.initialize();
    // 浮层按需加载（docs/03-render-and-interaction/performance.md §2）：只在进入时序图工具时
    // 动态 import，首屏不计入预算；桩环境无 optionLayer → 永不加载
    this.addDisposable(
      this.viewport.cursorMode$.subscribe((mode) => {
        if (mode === 'sequence') this.ensureLifelineOverlay();
      }),
    );
    // 单选生命线（任意模式，含刷新恢复的文档）也触发按需加载
    const selection = this.selection;
    if (selection) {
      this.addDisposable(
        selection.selected$.subscribe((ids) => {
          if (
            ids.length === 1 &&
            this.engine?.getModelById(ids[0]!)?.toJSON().type === 'LIFELINE'
          ) {
            this.ensureLifelineOverlay();
          }
        }),
      );
    }
  }

  /** 懒加载并装配并行生命线浮层（幂等；首次进入时序图工具 / 首次刷新时触发） */
  private ensureLifelineOverlay(): void {
    if (this.lifelineOverlay || this.overlayLoading) return;
    const engine = this.engine;
    const selection = this.selection;
    if (!engine || !selection || !this.viewport.optionLayer) return;
    this.overlayLoading = true;
    this.addDisposable(() => {
      this.overlayCancelled = true;
    });
    void import('./lifelineQuickOverlay')
      .then(({ LifelineQuickOverlay }) => {
        if (this.overlayCancelled || !this.viewport.optionLayer) return;
        const overlay = new LifelineQuickOverlay(this.viewport, engine, this.vmEngine, selection, {
          isBusy: () =>
            Boolean(this.lifeline.editingLabelId || this.interaction?.isCanvasGestureBusy()),
          addParallelLifeline: (id) => this.addParallelLifeline(id),
        });
        overlay.initialize();
        this.addDisposable(overlay);
        this.lifelineOverlay = overlay;
        overlay.refresh();
      })
      .catch(() => {
        // 加载失败 = 无浮层（ActionBar 动作仍可用）
        this.overlayLoading = false;
      });
  }

  /** 浮层手势入口（组合根 selector hook 转发；未加载时静默放行） */
  handleLifelineGestureDown(world: { x: number; y: number }): boolean {
    this.ensureLifelineOverlay();
    return this.lifelineOverlay?.handleGestureDown(world) ?? false;
  }

  /** 浮层即时刷新（缩放开始 / 编辑会话进出） */
  refreshLifelineOverlay(): void {
    this.ensureLifelineOverlay();
    this.lifelineOverlay?.refresh();
  }

  protected override isKind(value: string): value is SequenceKind {
    return isSequenceKind(value);
  }

  protected override resolvePreset(kind: SequenceKind) {
    return isFragmentKind(kind) ? (SEQUENCE_FRAGMENT_PRESETS[kind] ?? null) : null;
  }

  protected override resolveTarget(kind: SequenceKind) {
    if (isFragmentKind(kind)) return this.frame?.handlers ?? {};
    if (kind === 'lifeline') return this.lifeline.handlers;
    if (kind === 'activation') return this.activation?.handlers ?? {};
    return this.line?.drawHandlers ?? {};
  }

  /** 轴宿主的轴（视觉感知）；非轴宿主 / vm 缺失返回 null */
  axisOf(id: string): IAxisAnchor | null {
    return getAxisAnchor(this.vmEngine.getVmById(id));
  }

  /** 绑定在某条生命线上的激活条的世界矩形（预览敏感） */
  barsOf(lifelineId: string): IRect[] {
    const out: IRect[] = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (delegatedAnchorHostsOf(vm)[0] !== lifelineId) continue;
      out.push(vm.getBounds());
    }
    return out;
  }

  // ---- IActivationLookup：激活条随生命线的级联钩子 ----

  expandActivations(ids: string[]): string[] {
    const wanted = new Set(ids);
    const bars: Array<{ id: string; z: string }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      const host = delegatedAnchorHostsOf(vm)[0];
      if (host === undefined || !wanted.has(host)) continue;
      bars.push({ id: vm.id, z: this.engine?.getModelById(vm.id)?.toJSON().zOrder ?? '' });
    }
    return bars.sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0)).map((b) => b.id);
  }

  reconcileActivations(ids: string[], rectOf: (id: string) => IRect): void {
    const engine = this.engine;
    if (!engine) return;
    let hosts: ReadonlyArray<{ id: string; axis: IAxisAnchor }> | null = null;
    for (const id of ids) {
      const vm = this.vmEngine.getVmById(id);
      if (!isAnchorDelegate(vm)) continue;
      const model = engine.getModelById(id);
      if (!model) continue;
      hosts ??= this.axisHosts(rectOf);
      const rect = rectOf(id);
      const hostId = resolveActivationHost(rect, hosts);
      const bind = activationBind(
        rect,
        hosts.find((h) => h.id === hostId),
        vm.anchorFollowHosts()[0],
      );
      if (!bind) continue;
      if ('lifelineId' in bind) model.update({ lifelineId: bind.lifelineId } as never);
      if (bind.x !== undefined) model.updateRect({ x: bind.x });
    }
  }

  adoptActivationsByLanding(ids: string[]): void {
    const engine = this.engine;
    if (!engine) return;
    const modelRectOf = this.modelRectOf;
    const fresh = ids.filter((id) => {
      const vm = this.vmEngine.getVmById(id);
      return isAnchorDelegate(vm) && vm.anchorFollowHosts().length === 0;
    });
    if (fresh.length === 0) return;
    const hosts = this.axisHosts(modelRectOf);
    for (const id of fresh) {
      const model = engine.getModelById(id);
      if (!model) continue;
      const rect = modelRectOf(id);
      const hit = hosts.find((h) => h.id === resolveActivationHost(rect, hosts));
      if (!hit) continue;
      model.update({ lifelineId: hit.id } as never);
      model.updateRect({ x: hit.axis.x - ACTIVATION_WIDTH / 2 });
      this.sequenceLine?.reattach(hit.id, { rect: modelRectOf(hit.id), rotation: 0 });
    }
  }

  onHeadChanged(id: string, oldHead: LifelineData['head']): void {
    const engine = this.engine;
    const vm = this.vmEngine.getVmById(id);
    const data = engine?.getModelById(id)?.toJSON() as Partial<LifelineData & IRect> | undefined;
    if (!engine || !vm || !isAxisHost(vm) || !data) return;
    const rect = {
      x: data.x ?? 0,
      y: data.y ?? 0,
      width: data.width ?? 0,
      height: data.height ?? 0,
    };
    const oldAxis = lifelineAxis(rect, oldHead);
    const newAxis = lifelineAxis(rect, data.head);
    if (!oldAxis || !newAxis) return;
    const lines = collectLineDatas(engine, this.vmEngine);
    for (const { id: lineId, ...patch } of rewiredPorts(id, oldAxis, newAxis, lines)) {
      engine.getModelById(lineId)?.update(patch as never);
    }
    this.sequenceLine?.reattach(id, { rect, rotation: 0 });
    this.reconcileActivations(this.expandActivations([id]), this.modelRectOf);
  }

  // ---- 快捷创建（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9 / §3.10） ----

  /** 在源生命线右侧创建等高同头的并行生命线，并自动进头部标签编辑 */
  addParallelLifeline(srcId: string): void {
    const engine = this.engine;
    const history = this.history;
    const selection = this.selection;
    if (!engine || !history || !selection) return;
    if (!this.viewport.editable$.value) return;
    if (isWidgetLocked(engine, srcId)) return;
    const src = engine.getModelById(srcId)?.toJSON();
    if (!src || src.type !== 'LIFELINE') return;
    const others: IRect[] = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LIFELINE' || vm.id === srcId) continue;
      const d = engine.getModelById(vm.id)?.toJSON();
      if (!d || d.type !== 'LIFELINE') continue;
      others.push({ x: d.x, y: d.y, width: d.width, height: d.height });
    }
    const rect = parallelLifelineRect(
      { x: src.x, y: src.y, width: src.width, height: src.height },
      others,
    );
    const id = genId();
    engine.transact(() =>
      engine.add({
        id,
        type: 'LIFELINE',
        zOrder: engine.genInitialOrder(),
        label: 'Participant',
        ...(src.head !== undefined ? { head: src.head } : {}),
        ...rect,
      } as never),
    );
    history.stopCapturing();
    selection.setSelected([id]);
    // 进头部标签编辑：浮层按钮在手势 down 内执行，同一手势的 up 会立即提交关闭
    // 刚开的编辑器——推迟到下一帧（用户已松手）
    const open = (): void => {
      this.lifeline.enterLabelEdit(id, undefined, { selectAll: true });
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(open);
    else setTimeout(open, 0);
  }

  /** 由选中的水平消息一键生成反向返回消息（虚线、+36px；轴底不足自动延长生命线） */
  createReturnMessage(lineId: string): void {
    const engine = this.engine;
    const history = this.history;
    const selection = this.selection;
    if (!engine || !history || !selection) return;
    if (!this.viewport.editable$.value) return;
    if (isWidgetLocked(engine, lineId)) return;
    const json = engine.getModelById(lineId)?.toJSON();
    if (!json || json.type !== 'LINE') return;
    if (axisMessageKind(json, (id) => this.axisOf(id)) !== 'horizontal') return;
    if (json.dashed) return;
    const startId = json.startNodeId;
    const endId = json.endNodeId;
    if (!startId || !endId) return;
    const first = json.points[0];
    const startAxis = this.axisOf(startId);
    const endAxis = this.axisOf(endId);
    if (!first || !startAxis || !endAxis) return;
    const y0 = first[1];
    const newId = genId();
    engine.transact(() => {
      // ① 轴底不足：延长不足端生命线并保住既有消息高度（端口重写 + 重路由）
      if (returnMessageLayout(y0, [startAxis.bottom, endAxis.bottom]).extend) {
        this.extendLifelineForReturn(startId, y0);
        this.extendLifelineForReturn(endId, y0);
      }
      const startGeom = this.lifelineGeomOf(startId);
      const endGeom = this.lifelineGeomOf(endId);
      if (!startGeom || !endGeom) return;
      const startAxisNow = lifelineAxisOf(startGeom.rect, startGeom.head);
      const endAxisNow = lifelineAxisOf(endGeom.rect, endGeom.head);
      // ② 反向两点：起点 = 源消息终点轴、终点 = 源消息起点轴
      const y = Math.min(
        y0 + RETURN_MESSAGE_GAP,
        Math.min(startAxisNow.bottom, endAxisNow.bottom) - 4,
      );
      const startPort = axisPortFor(endAxisNow, y);
      const endPort = axisPortFor(startAxisNow, y);
      const [startJoin, endJoin] = normalizeMessageJoins(
        { x: endAxisNow.x, y },
        { x: startAxisNow.x, y },
      );
      const p0 =
        nodeAnchorPoint(
          this.vmEngine,
          endId,
          { rect: endGeom.rect, rotation: 0 },
          startJoin,
          startPort,
        ) ?? axisAnchorWithInset(endAxisNow, startJoin, startPort, 0);
      const p1 =
        nodeAnchorPoint(
          this.vmEngine,
          startId,
          { rect: startGeom.rect, rotation: 0 },
          endJoin,
          endPort,
        ) ?? axisAnchorWithInset(startAxisNow, endJoin, endPort, 0);
      engine.add({
        id: newId,
        type: 'LINE',
        zOrder: engine.genInitialOrder(),
        points: [
          [r2(p0.x), r2(p0.y)],
          [r2(p1.x), r2(p1.y)],
        ],
        startNodeId: endId,
        endNodeId: startId,
        startJoin,
        endJoin,
        startPort,
        endPort,
        lineType: 'STRAIGHT',
        dashed: true,
        startArrow: 'none',
        endArrow: 'arrow',
        textSide: 'above',
        color: json.color,
        strokeWidth: json.strokeWidth,
      } as never);
      // ③ 延长后的宿主重路由（既有消息保持原高度，同值零写）
      if (startGeom) this.sequenceLine?.reattach(startId, { rect: startGeom.rect, rotation: 0 });
      if (endGeom) this.sequenceLine?.reattach(endId, { rect: endGeom.rect, rotation: 0 });
    });
    history.stopCapturing();
    selection.setSelected([newId]);
  }

  /** 生命线矩形 + 头型（模型快照） */
  private lifelineGeomOf(id: string): { rect: IRect; head?: LifelineHead } | null {
    const data = this.engine?.getModelById(id)?.toJSON();
    if (!data || data.type !== 'LIFELINE') return null;
    return {
      rect: { x: data.x, y: data.y, width: data.width, height: data.height },
      head: data.head,
    };
  }

  /** 轴底不足以容纳返回消息时，延长单条生命线（+48）并按旧锚点高度重写既有消息端口 */
  private extendLifelineForReturn(id: string, y0: number): void {
    const engine = this.engine;
    if (!engine) return;
    const geom = this.lifelineGeomOf(id);
    if (!geom) return;
    const axis = lifelineAxis(geom.rect, geom.head);
    if (!axis || axis.bottom - y0 >= RETURN_MESSAGE_GAP + 4) return;
    const next: IRect = { ...geom.rect, height: geom.rect.height + RETURN_MESSAGE_EXTEND };
    engine.getModelById(id)?.updateRect({ height: next.height });
    rewirePortsAfterResize(
      id,
      { rect: geom.rect, rotation: 0 },
      { rect: next, rotation: 0 },
      { engine, vmEngine: this.vmEngine },
    );
    this.sequenceLine?.reattach(id, { rect: next, rotation: 0 });
  }

  private readonly modelRectOf = (id: string): IRect => {
    const d = this.engine?.getModelById(id)?.toJSON() as Partial<IRect> | undefined;
    return { x: d?.x ?? 0, y: d?.y ?? 0, width: d?.width ?? 0, height: d?.height ?? 0 };
  };

  private axisHosts(rectOf: (id: string) => IRect): Array<{ id: string; axis: IAxisAnchor }> {
    const out: Array<{ id: string; z: string; axis: IAxisAnchor }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (!isAxisHost(vm)) continue;
      const data = this.engine?.getModelById(vm.id)?.toJSON() as Partial<LifelineData> | undefined;
      const axis = data ? lifelineAxis(rectOf(vm.id), data.head) : null;
      if (axis) out.push({ id: vm.id, z: data?.zOrder ?? '', axis });
    }
    return out.sort((a, b) => (a.z < b.z ? 1 : a.z > b.z ? -1 : 0));
  }
}
