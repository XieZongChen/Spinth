import { Disposable } from '../../../base/disposable';
import { armWindowPointerGesture } from '../../../common/windowPointerGesture';
import { genId } from '../../../common/id';
import type { IHostGeom, IRect } from '../../../common/geometry';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IVmEngineService,
  IViewportService,
  LineType,
  ShapeType,
  SmartFlowResolver,
} from '../../../types';
import {
  anchorOf,
  ANCHOR_JOINS,
  nodeAnchorPoint,
  outlineAnchorsOf,
  quantizeJoin,
  r2,
  branchSlotOffset,
  nearestJoin,
  QUICK_ADD_GAP,
  routeElbow,
  type IPt,
  type JoinDir,
} from '../route/lineMath';
import { canQuickAdd } from '../route/lineHitTest';
import { isWidgetLocked } from '../../../platform/selector/lockOps';
import { nearestDot } from '../hover/lineHoverMath';
import { resolveQuickAddSpec, type IQuickAddSpec } from './quickAddProviders';
/** 容器泳道名（模型快照 → 泳道列表；非容器/孤儿 undefined） */
function laneNamesOf(engine: IDataEngineService, id: string): readonly string[] | undefined {
  const data = engine.getModelById?.(id)?.toJSON();
  if (!data || typeof data !== 'object') return undefined;
  const lanes = (data as { lanes?: unknown }).lanes;
  return Array.isArray(lanes) ? (lanes as string[]) : undefined;
}
import {
  QUICK_ADD_DIRECTION_JOIN,
  revealPanDelta,
  type QuickAddDirection,
} from './quickAddDirection';

export { QUICK_ADD_DIRECTION_JOIN, revealPanDelta } from './quickAddDirection';
export type { QuickAddDirection } from './quickAddDirection';
import { JOIN_DIRS } from '../route/lineGeometry';
import type { LineDrawSession } from './lineDrawSession';
import { Rectangle } from 'pixi.js';
import { rotatedRectBounds } from '../../../platform/rectEditor/rotateMath';

/**
 * quick-add 协作者（自 lineService 拆出）：
 * 连接点按下建线跟随 + 点击 quick-add（quickAddPlan 单一决策：方向空闲
 * 正对 / 落位被无连线孤立元素占只连线 / 方向已有带连线元素一上一下交替
 * 错开——参考 视频三段合并，docs/03-render-and-interaction/connectors-and-routing.md）。
 * 拉线会话状态（drawingId/startAnchor/节流通道）归属 LineDrawSession——
 * 本协作者只持会话窄面与业务回调，不再经二次 host 包装。
 */

const OPPOSITE_JOIN: Record<JoinDir, JoinDir> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/** 连线锚定相关字段（countEdgeLines/hasAnyLine 的 toJSON 投影；宿主 reattach 共用） */
export interface ILineAnchorData {
  id: string;
  startNodeId: string | null;
  endNodeId: string | null;
  startJoin: JoinDir | null;
  endJoin: JoinDir | null;
  points: Array<[number, number]>;
  lineType: 'STRAIGHT' | 'ELBOWED' | 'CURVE';
  pinned: boolean;
  /** 沿边参数（docs/03-render-and-interaction/connectors-and-routing.md）：缺失 = 中点（同边线共享，允许重叠；显式 port 分开） */
  startPort?: number;
  endPort?: number;
}

/** quick-add 决策结果（hover 预览与点击共用）：create 的 spec 决定目标控件与落库尺寸 */
export type IQuickAddPlan =
  | { kind: 'connect'; targetId: string; bounds: IRect; endJoin: JoinDir; route: IPt[] }
  | { kind: 'create'; rect: IRect; endJoin: JoinDir; route: IPt[]; spec: IQuickAddSpec };

export interface ILineQuickAddDeps {
  hideOverlays(): void;
  getDefaultLineType(): LineType;
  getDefaultStrokeWidth(): number;
  getDefaultShapeType(): ShapeType;
  onSettled(): void;
  /** 源件的存活父容器 id（docs/04-widgets-and-diagrams/containers-and-frames.md；缺省 = 不归属） */
  quickAddParentOf?(srcId: string): string | null;
  /** 新节点落进父容器：同捕获窗内写 parentId + 钳制 zOrder + 超出内容区时撑大容器 */
  adoptQuickAddChild?(parentId: string, childId: string, rect: IRect): void;
  /** 域工具注册的智能流型解析回调（如 BPMN 同池顺序流 / 跨池消息流） */
  resolveSmartFlow?: SmartFlowResolver;
}

export type ILineQuickAddSession = Pick<
  LineDrawSession,
  'beginFromQuickAdd' | 'endSession' | 'queueMove' | 'settle' | 'startAnchor'
>;

/** LineQuickAdd 构造核心依赖 */
export interface ILineQuickAddCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

export class LineQuickAdd extends Disposable {
  /** 连接点手势的路标（client 坐标，区分点击与拖拽） */
  private connectorDownClient: { x: number; y: number } | null = null;
  /** 按下即建的草稿线 id（quick-add / settle 收尾引用——宿主 drawingId 同值） */
  private sessionId: string | null = null;

  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;
  private readonly session: ILineQuickAddSession;

  constructor(
    core: ILineQuickAddCore,
    private readonly deps: ILineQuickAddDeps & { readonly session: ILineQuickAddSession },
  ) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    this.session = deps.session;
  }

  /**
   * 选中形状的连接点抓取（docs/04-widgets-and-diagrams/flowchart.md
   * §23 拆分——docs/03-render-and-interaction/connectors-and-routing.md 协作者表：连接点手势归本协作者）：点击/拖拽
   * 四向连接点 = 从该侧建线（点击 = quick-add、拖拽 = 拉线，同一管线分流）。
   * 抓取判定按**外移点**（轮廓锚点外 24px；θ=0——旋转件已禁）；anchors =
   * 绘制/快照/抓取/落线起点同一集合（§7.1 第 3 层反馈层统一）。
   */
  maybeAnchorGrab(world: { x: number; y: number }): boolean {
    const sel = this.selector.selected$.value;
    if (sel.length !== 1) return false;
    const vm = this.vmEngine.getVmById(sel[0]!);
    // 资格单源（轴宿主 / 不可作目标的件不出四点，docs/04-widgets-and-diagrams/sequence-diagram.md）；
    // 旋转件不出四点（docs/03-render-and-interaction/selection-and-transform.md）
    if (!vm || !canQuickAdd(vm) || vm.getRotation() !== 0) return false;
    const geom = vm.getHostGeom();
    const anchors = outlineAnchorsOf(vm, geom);
    const scale = this.viewport.vpScale$.value || 1;
    const nearest = nearestDot(anchors, world, scale, 0);
    if (nearest.d > 12 / scale) return false;
    // 连线起点 = 该侧轮廓锚点（非矩形形状贴轮廓——与 hover ghost 预览同点）
    this.startConnectorFrom(anchors[ANCHOR_JOINS.indexOf(nearest.j)]!, nearest.j, world);
    return true;
  }

  /**
   * 连接点按下（参考同款）：立即创建锚定起点的连线并进入指针跟随，
   * window pointerup 按位移分流——位移 < 4px = 点击（quick-add：连线 +
   * 默认矩形）；否则按拖拽连线落定（命中锚定 / 空白自由端）。
   */
  startConnectorFrom = (anchor: IPt, join: JoinDir, world: { x: number; y: number }): void => {
    // 起点 = 选中形状（连接点归属）；不依赖 hover 链路（CI 慢环境下 hover 状态可能滞后）
    const sel = this.selector.selected$.value;
    const target = sel.length === 1 ? (this.vmEngine.getVmById(sel[0]!) ?? null) : null;
    if (!target || target.type === 'LINE' || target.type === 'PEN') return;
    this.connectorDownClient = this.viewport.worldToClient(world); // 统一 client 口径（点击/拖拽位移判定）
    const id = this.createDraft(target.id, anchor, join);
    if (!id) return;
    // 触控/笔被打断（来电/手势导航）时 pointerup 不达——cancel 走 Up 同款
    // 清理与落库，但 moved<4 不触发 quick-add（打断不是点击）
    this.disarmWindow = armWindowPointerGesture({
      onMove: this.quickDragMove,
      onUp: this.quickDragUp,
      onCancel: this.quickDragCancel,
    });
  };

  /** 建 quick-add 草稿线（指针点击 / 拖拽 / 键盘三入口共用；不 arm 指针手势） */
  private createDraft(targetId: string, anchor: IPt, join: JoinDir): string | null {
    this.deps.hideOverlays();
    const id = genId();
    this.sessionId = id;
    this.session.beginFromQuickAdd(id, { nodeId: targetId, join, point: anchor });
    this.engine.add({
      id,
      type: 'LINE',
      zOrder: this.engine.genInitialOrder(),
      points: [
        [r2(anchor.x), r2(anchor.y)],
        [r2(anchor.x), r2(anchor.y)],
      ],
      startNodeId: targetId,
      endNodeId: null,
      startJoin: join,
      endJoin: null,
      color: '#64748b',
      strokeWidth: this.deps.getDefaultStrokeWidth(),
      startArrow: 'none',
      endArrow: 'solid',
      // 多态连线样式（源控件决定：BPMN 顺序流实心三角 / ER 1:N 鸦爪 / 普通开放箭头）
      ...this.specOf(targetId).lineStyle,
      // 会话默认线型/线宽（宿主注入——与 line 工具拉线同源）
      lineType: this.deps.getDefaultLineType(),
    } as never);
    return id;
  }

  private disarmWindow: (() => void) | null = null;

  private readonly quickDragMove = (e: PointerEvent): void => {
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    // 34ms 节流走宿主通道（与 line 工具管线共用——曾直调落库绕过节流，
    // 每 move 一次 Yjs 全量 points 重写， P1）
    this.session.queueMove(world);
  };

  /** pointercancel → Up 同款收尾，但取消「点击 = quick-add」语义 */
  private readonly quickDragCancel = (e: PointerEvent): void => this.quickDragUp(e, true);

  private readonly quickDragUp = (e: PointerEvent, cancelled = false): void => {
    this.disarmWindow = null;
    const down = this.connectorDownClient;
    this.connectorDownClient = null;
    const id = this.sessionId;
    this.sessionId = null;
    this.session.endSession();
    this.deps.hideOverlays();
    if (!id) return;
    const moved = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 4;
    if (!moved) {
      if (cancelled) {
        // 打断 ≠ 点击（不 quick-add）也不落库——按下即建的零长草稿线走
        // settle 删除（探针：裸退会让零长线残留模型）
        this.session.settle(id);
        return;
      }
      // 点击 = quick-add：连线 + 默认矩形（选中新形状）
      this.quickAddConnectedShape(id);
      return;
    }
    this.session.settle(id);
  };

  /**
   * quick-add：新矩形**尺寸 = 源形状**，落位/路由统一由 plan 决策
   * （方向空闲正对 / 落位被无连线孤立元素占只连线 / 方向已有带连线元素
   * 一上一下交替错开），连线锚定两端（参考 视频三段合并）。
   */
  quickAddConnectedShape(lineId: string): void {
    const s = this.session.startAnchor;
    if (!s?.nodeId || !s.join) return;
    const line = this.engine.getModelById(lineId);
    if (!line) return;
    const sb = this.vmEngine.getVmById(s.nodeId)?.getBounds() ?? {
      x: s.point.x,
      y: s.point.y,
      width: 140,
      height: 72,
    };
    const plan = this.plan(s.nodeId, sb, s.point, s.join, lineId);
    if (plan.kind === 'connect') {
      line.update({
        points: plan.route.map((p) => [r2(p.x), r2(p.y)] as [number, number]),
        endNodeId: plan.targetId,
        endJoin: plan.endJoin,
        // 智能流型（跨池接已有件 → 消息流）：与连线落定同事务
        ...(this.smartFlowPatch(s.nodeId, plan.targetId) ?? {}),
      } as never);
      this.deps.onSettled(); // 落定全量重排（捕获窗内 = 单撤销单元；单点口径零写）
      // stopCapturing 延后一拍（微任务相）：新建/新锚形状的首帧几何广播会触发
      // 挂线 reattach 的滞后写（vm root 未应用新帧——docs/02-data-and-storage/data-engine.md 幻影撤销项家族），
      // 并入同一捕获窗 → quick-add 一次操作恒一步 undo、不暴露草稿中间态
      queueMicrotask(() => this.history.stopCapturing());
      this.selector.setSelected([lineId]); // 参考同款：选中连线（非目标形状）
      return;
    }
    // 目标控件由源控件数据决定（docs/03-render-and-interaction/connectors-and-routing.md §6.2）：
    // 普通 SHAPE 继承白底黑框等显式样式、BPMN 生成普通任务、UML/ER 生成分栏表、符号/便签同种类
    const node = this.engine.add({
      id: genId(),
      zOrder: this.engine.genInitialOrder(),
      ...plan.spec.payload,
      x: plan.rect.x,
      y: plan.rect.y,
      width: plan.rect.width,
      height: plan.rect.height,
    } as never);
    // 容器内连续建步骤（docs/04-widgets-and-diagrams/containers-and-frames.md）：源件在容器内 →
    // 新件继承同一 parentId，越界时同捕获窗撑大父容器（一次 undo 退回节点+连线+扩容）
    const parentId = this.deps.quickAddParentOf?.(s.nodeId) ?? null;
    if (parentId) this.deps.adoptQuickAddChild?.(parentId, node.id, plan.rect);
    line.update({
      points: plan.route.map((p) => [r2(p.x), r2(p.y)] as [number, number]),
      endNodeId: node.id,
      endJoin: plan.endJoin,
    } as never);
    this.deps.onSettled(); // 落定全量重排（捕获窗内 = 单撤销单元；单点口径零写）
    queueMicrotask(() => this.history.stopCapturing()); // 延后一拍——见 connect 分支注释
    this.selector.setSelected([node.id]);
  }

  /**
   * 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：与点击连接点
   * 完全同一管线（草稿线 + plan 决策 + 单撤销），额外做视口边缘跟随。失败返回 false。
   */
  quickAddInDirection(dir: QuickAddDirection): boolean {
    const sel = this.selector.selected$.value;
    if (sel.length !== 1) return false;
    const vm = this.vmEngine.getVmById(sel[0]!);
    if (!vm || !canQuickAdd(vm) || vm.getRotation() !== 0) return false;
    if (isWidgetLocked(this.engine, vm.id)) return false;
    const geom = vm.getHostGeom();
    const join = QUICK_ADD_DIRECTION_JOIN[dir];
    const anchor = outlineAnchorsOf(vm, geom)[ANCHOR_JOINS.indexOf(join)]!;
    const id = this.createDraft(vm.id, anchor, join);
    if (!id) return false;
    // 与点击同序：先收会话（flush + 清 drawingId）再落定
    this.sessionId = null;
    this.session.endSession();
    this.quickAddConnectedShape(id);
    // 视口边缘跟随：新选中件（新件或连线）越界时最小屏幕位移
    const landed = this.selector.selected$.value;
    const bounds = landed.length === 1 ? this.vmEngine.getVmById(landed[0]!)?.getBounds() : null;
    if (bounds) {
      const delta = revealPanDelta(
        bounds,
        (p) => this.viewport.toScreen(p),
        this.viewport.getClientSize(),
      );
      if (delta.dx || delta.dy) this.viewport.panBy(delta.dx, delta.dy);
    }
    return true;
  }

  /** 智能流型补丁（同池/跨池；未注册解析器或非目标域返回 null） */
  private smartFlowPatch(
    startNodeId: string | null,
    endNodeId: string | null,
  ): { dashed: boolean; startArrow: string; endArrow: string } | null {
    const nodeJson = (id: string | null) =>
      id ? (this.engine.getModelById?.(id)?.toJSON() ?? null) : null;
    return (
      this.deps.resolveSmartFlow?.({
        start: nodeJson(startNodeId),
        end: nodeJson(endNodeId),
        flowKind: null,
        lanesOf: (id) => laneNamesOf(this.engine, id),
      }) ?? null
    );
  }

  /** 源控件的多态目标 spec（模型缺失时回落默认 SHAPE——单测桩兼容） */
  private specOf(srcId: string): IQuickAddSpec {
    const src = this.engine.getModelById?.(srcId)?.toJSON();
    // 桩环境可不注入形状默认型（deps 为空对象）——回落 rect，真实装配恒有值
    return resolveQuickAddSpec(src, this.deps.getDefaultShapeType?.() ?? 'rect');
  }

  /** quick-add 决策结果（hover 预览与点击共用的单一事实源，预览即结果）。
   *  excludeLineId = 正在 quick-add 的 drawing 线（按下即建且已写 startNodeId，
   *  数分支时须排除自己，否则 connect 分支被永久遮蔽）。
   *  目标尺寸取 `resolveQuickAddSpec(src).targetSize`——幽灵矩形与落库尺寸同源 */
  plan(
    srcId: string,
    sb: IRect,
    anchor: IPt,
    join: JoinDir,
    excludeLineId: string | null,
  ): IQuickAddPlan {
    const spec = this.specOf(srcId);
    const targetSize = spec.targetSize;
    const hit = this.quickAddTarget(srcId, anchor, join, targetSize);
    const branches = this.countEdgeLines(srcId, join, excludeLineId);
    if (hit && branches === 0 && !this.hasAnyLine(hit.id)) {
      // 落位被无连线孤立元素占 → 只建连线锚定它（对边参照与拖线吸附同口径；
      // 目标可能旋转——锚点/最近边 θ 感知，避让用世界 AABB，docs/03-render-and-interaction/selection-and-transform.md）
      const endJoin = nearestJoin(hit.geom.rect, anchor, hit.geom.rotation);
      const endAabb = rotatedRectBounds(hit.geom.rect, hit.geom.rotation);
      return {
        kind: 'connect',
        targetId: hit.id,
        bounds: endAabb,
        endJoin,
        route: routeElbow({
          start: anchor,
          startJoin: join,
          end:
            nodeAnchorPoint(this.vmEngine, hit.id, hit.geom, endJoin) ??
            anchorOf(hit.geom.rect, endJoin, hit.geom.rotation),
          endJoin: quantizeJoin(endJoin, hit.geom.rotation),
          startNode: sb,
          endNode: endAabb,
        }),
      };
    }
    const n = JOIN_DIRS[join];
    const cx0 = anchor.x + n.x * (QUICK_ADD_GAP + targetSize.width / 2);
    const cy0 = anchor.y + n.y * (QUICK_ADD_GAP + targetSize.height / 2);
    // 交替错开（branchSlotOffset）：该边已有 branches 条出线 → 新成员第
    // branches+1 槽（一上一下/一右一左）；落位元素带线但边无出线 → 让第
    // 1 槽；方向空闲 → 正对（偏移 0）。正对位被分支成员占照样建新（视频）
    const stagger = branches >= 1 ? branches : hit ? 1 : 0;
    // 卡位步距按**目标卡**的垂直边长（异尺寸：窄 BPMN 网关向下生成宽任务时不再重叠）
    const off = branchSlotOffset(stagger, n.x !== 0 ? targetSize.height : targetSize.width);
    const cx = n.x !== 0 ? cx0 : cx0 - off; // 垂直方向沿 x 交替，起步「先右」= 取负翻转
    const cy = n.x !== 0 ? cy0 + off : cy0; // 水平方向沿 y 交替，起步「先上」
    const rect: IRect = {
      x: cx - targetSize.width / 2,
      y: cy - targetSize.height / 2,
      width: targetSize.width,
      height: targetSize.height,
    };
    const endJoin = OPPOSITE_JOIN[join];
    return {
      kind: 'create',
      rect,
      endJoin,
      spec,
      route: routeElbow({
        start: anchor,
        startJoin: join,
        end: anchorOf(rect, endJoin),
        endJoin,
        startNode: sb,
        endNode: rect,
      }),
    };
  }

  /**
   * quick-add 方向占位检测（hover 预览与点击共用）：候选落位矩形（新形状
   * 该出现的位置）压到已有形状 → 返回该形状（取近边锚点距源锚点最近者）；
   * 无 → null（走建新形状口径）。
   */
  private quickAddTarget(
    srcId: string,
    anchor: IPt,
    join: JoinDir,
    targetSize: { width: number; height: number },
  ): { id: string; geom: IHostGeom } | null {
    // 占位候选矩形 = 新件实际落位尺寸（与幽灵/落库同源）
    const n = JOIN_DIRS[join];
    const cx = anchor.x + n.x * (QUICK_ADD_GAP + targetSize.width / 2);
    const cy = anchor.y + n.y * (QUICK_ADD_GAP + targetSize.height / 2);
    const rect = new Rectangle(
      cx - targetSize.width / 2,
      cy - targetSize.height / 2,
      targetSize.width,
      targetSize.height,
    );
    const hits = this.vmEngine
      .getVmsInRect(rect)
      .filter((v) => v.id !== srcId && v.type !== 'LINE' && v.type !== 'PEN');
    let best: { id: string; geom: IHostGeom; d: number } | null = null;
    for (const v of hits) {
      const g = v.getHostGeom();
      const a = anchorOf(g.rect, nearestJoin(g.rect, anchor, g.rotation), g.rotation);
      const d = Math.hypot(a.x - anchor.x, a.y - anchor.y);
      if (!best || d < best.d) best = { id: v.id, geom: g, d };
    }
    return best;
  }

  /** 源元素某边的已有出线数（交替落位的分支成员计数）：双端
   *  任一挂在该边即计 1——手动拉的线与 quick-add 建的线同权重（参考视频
   *  初始分支即手动连线）。遍历口径同 unbindFrom。 */
  private countEdgeLines(
    nodeId: string,
    join: JoinDir,
    excludeLineId: string | null = null,
  ): number {
    let count = 0;
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE' || vm.id === excludeLineId) continue;
      const data = this.engine.getModelById(vm.id)?.toJSON() as unknown as
        ILineAnchorData | undefined;
      if (!data) continue;
      if (
        (data.startNodeId === nodeId && data.startJoin === join) ||
        (data.endNodeId === nodeId && data.endJoin === join)
      )
        count++;
    }
    return count;
  }

  /** 元素是否已挂任何连线（任一线的任一端）——落位元素带线（线不连源）也
   *  算「方向上有带连线的元素」，触发交替错开而非只连线 */
  private hasAnyLine(nodeId: string): boolean {
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE') continue;
      const data = this.engine.getModelById(vm.id)?.toJSON() as unknown as
        ILineAnchorData | undefined;
      if (data && (data.startNodeId === nodeId || data.endNodeId === nodeId)) return true;
    }
    return false;
  }

  override dispose(): void {
    this.disarmWindow?.();
    this.disarmWindow = null;
    super.dispose();
  }
}
