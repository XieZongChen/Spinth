import { Point } from 'pixi.js';
import { Subject } from 'rxjs';
import { markRender } from '../../common/render';
import { unionRects, type IRect } from '../../common/geometry';
import { DRAG_TRACTION_SCREEN } from '../../common/interaction';
import { quantizeGrid } from '../../common/grid';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerEventInfo,
  IViewportService,
  IVmEngineService,
} from '../../types';
import type { SelectionVm } from '../selection/selectionVm';
import type { RefLineService } from '../refLine/refLineService';
import type { ICloneGhost, SelectorClonePreview } from './selectorClonePreview';
import { filterUnlockedIds } from './lockOps';

export interface DragState {
  startWorld: Point;
  /** 拖拽会话的全量 id（容器级联展开后——预览/落库/取消都作用于它） */
  ids: string[];
  /** **展开前**选区（docs/04-widgets-and-diagrams/containers-and-frames.md：落库归属判定只对用户选中的
   *  件判父；被携带的子元素不参与改判，避免拖容器时子元素被重新归属） */
  selectedIds: string[];
  /** 按下时元素是否已在选区（未拖动松手 = 单击已选中 → 激活编辑，docs/03-render-and-interaction/selection-and-transform.md） */
  wasSelected: boolean;
  initial: Map<string, IRect>;
  /** 拖拽起点的选区外接矩形（选区框绝对定位基准） */
  initialUnion: IRect;
  moved: boolean;
  /** 最后一帧吸附修正后的位移：松手落库用它，禁止从指针原始差值重算
   *  （否则吸附只作用于视觉、松手跳回未对齐位置——docs/03-render-and-interaction/snapping-and-refline.md 视觉=数据 / docs/03-render-and-interaction/selection-and-transform.md 规则 5） */
  lastDx: number;
  lastDy: number;
  /** 纵向会话（docs/04-widgets-and-diagrams/sequence-diagram.md；线选区恒置 'v'）：dx 恒 0、只做纵向
   *  吸附与网格量化、选区框只动 y——线选区里只有轴消息会动，它们只动纵向 */
  axis?: 'v';
  /** Alt+拖拽可进入克隆候选（按下时 Alt 且非 shift；轴会话不参与） */
  cloneCandidate: boolean;
  /** Alt+点击已选中件的延迟拆组目标：未拖动松手才 setSelected([target]) */
  altClickTarget: string | null;
  /** 当前帧是否处于克隆预览态（原件不动，虚影跟随） */
  cloneActive: boolean;
}

/** 拖拽操作上下文：状态仍归 SelectorService（dragState 创建/清空/isDragging），
 *  ops 只经显式 ctx 读写服务依赖——无状态操作函数（docs/01-architecture/conventions.md） */
export interface ISelectorDragContext {
  readonly viewport: IViewportService;
  readonly vmEngine: IVmEngineService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
  readonly selectionVm: SelectionVm;
  readonly dragMove$: Subject<void>;
  getRefLine(): RefLineService;
  onDragCommitted(ids: string[], dx: number, dy: number): void;
  syncSelectionVm(): void;
  /** 网格吸附开关读取（docs/04-widgets-and-diagrams/flowchart.md；组合根注入 gridSnap 服务） */
  gridSnapOn(): boolean;
  /** 容器归属钩子（docs/04-widgets-and-diagrams/containers-and-frames.md/I6）：**在 commitDrag 的 transact
   *  内**调用（与移动同一事务，一次 undo 回退到底）；ids = 展开前选区。
   *  缺省 = 无容器语义（老桩零改动） */
  reconcileParents?: (ids: string[], rectOf: (id: string) => IRect) => void;
  /** Alt+拖拽克隆虚影（交互层视觉代理；缺省 = 不画虚影，动作语义不变） */
  clonePreview?: Pick<SelectorClonePreview, 'show' | 'hide'>;
  /** 克隆松手落库（组合根接 ClipboardService.cloneByOffset）：selector 不直接写库 */
  onCloneDragCommitted?: (ids: string[], dx: number, dy: number) => void;
}

/** 拖拽态创建（selector.onPointerDown 命中分支尾段）：
 *  initial（per-id）= getLocalRect（commitDrag/预览的输入语义——数据矩形）；
 *  initialUnion = 世界 AABB union（选区框视觉，θ≠0 外接矩形大于数据矩形）。
 *  无有效选中（union 为空）返回 null（主类不建 dragState）。
 *  线选区里没有任何可平移件才返回 null（普通线四覆写空操作，docs/03-render-and-interaction/connectors-and-routing.md「线不可
 *  整体拖动」）：空会话仍发 dragMove$ 触发「拖拽中隐藏 ActionBar」（docs/05-ui-and-platform/ui-layer.md），
 *  而松手零写入 → widgetsChanged$ 恢复链不触发——浮动栏停隐直到选区重建
 *  （近形禁拖后线身抓取被拒落回此处，用户实测「拖完线身操作栏
 *  消失且点线无反应」）。线选区里只要有轴消息就建会话（恒纵向，DragState.axis；
 *  docs/04-widgets-and-diagrams/sequence-diagram.md）。含形状的混合选区照常（形状移动带动线跟随）。 */
export function createDragState(
  ctx: ISelectorDragContext,
  ids: string[],
  e: IPointerEventInfo,
  wasSelected: boolean,
  /** 展开前选区（docs/04-widgets-and-diagrams/containers-and-frames.md；缺省 = ids，老调用零改动） */
  selectedIds?: string[],
  /** Alt 克隆候选（缺省 false：既有拖拽零行为差） */
  opts: { cloneCandidate?: boolean; altClickTarget?: string | null } = {},
): DragState | null {
  ids = filterUnlockedIds(ctx.engine, ids);
  if (selectedIds) selectedIds = filterUnlockedIds(ctx.engine, selectedIds);
  if (ids.length === 0) return null;
  const lineOnly = ids.every((id) => ctx.vmEngine.getVmById(id)?.type === 'LINE');
  // 线选区：没有任何可平移件（无轴消息）→ 不建——空操作会话只带来 ActionBar
  // 停隐副作用。可平移 = LineVm.isAxisMessage 探针（服务层不按 type 分支）
  if (lineOnly && !ids.some((id) => ctx.vmEngine.getVmById(id)?.isAxisMessage?.())) return null;
  const initial = new Map<string, IRect>();
  const worldBounds: IRect[] = [];
  for (const id of ids) {
    const vm = ctx.vmEngine.getVmById(id);
    if (vm) {
      initial.set(id, vm.getLocalRect());
      worldBounds.push(vm.getBounds());
    }
  }
  const initialUnion = unionRects(worldBounds);
  if (!initialUnion) return null;
  return {
    startWorld: e.world.clone(),
    ids,
    selectedIds: selectedIds ?? ids,
    wasSelected,
    initial,
    initialUnion,
    moved: false,
    lastDx: 0,
    lastDy: 0,
    ...(lineOnly ? { axis: 'v' as const } : {}),
    cloneCandidate: opts.cloneCandidate ?? false,
    altClickTarget: opts.altClickTarget ?? null,
    cloneActive: false,
  };
}

/** 拖拽预览帧（selector.onPointerMove 的 dragState 分支）：阻尼判定 → 参考线
 *  吸附 → per-type 平移预览 + 选区框绝对定位（零 Yjs 写，docs/01-architecture/overview.md 铁律 4）。
 *  最后一帧吸附修正写入 state.lastDx/lastDy（松手落库用）。 */
export function applyDragMove(
  ctx: ISelectorDragContext,
  state: DragState,
  e: IPointerEventInfo,
): void {
  const d = state;
  const vertical = d.axis === 'v';
  let dx = vertical ? 0 : e.world.x - d.startWorld.x; // 纵向会话：横向位移无意义
  let dy = e.world.y - d.startWorld.y;
  if (!d.moved) {
    if (Math.hypot(dx, dy) < DRAG_TRACTION_SCREEN / (ctx.viewport.vpScale$.value || 1)) return;
    d.moved = true;
  }
  // 参考线吸附（docs/03-render-and-interaction/snapping-and-refline.md）：作用于选区外接矩形的期望位移；纵向会话只做纵向
  // （轴向实参——消息端点本就对齐生命线中心线，横向不限制每帧都画竖参考线）
  const snapped = ctx.getRefLine().snapForDrag(d.initialUnion, dx, dy, d.axis);
  dx = snapped.dx;
  dy = snapped.dy;
  // 网格吸附（docs/04-widgets-and-diagrams/flowchart.md）：优先级「参考线先、网格后」——
  // 命中轴（对齐线或等间距）不量化（可见反馈优先）；量化基准 = 选区外接矩形
  // 左上角（多元素对齐才整齐），修正量写回 lastDx/lastDy（松手落库同源，不会
  // 「松手跳一格」）。等间距命中时 matchedV/H 为空，凭 spacingV/H 让位网格
  if (ctx.gridSnapOn()) {
    if (!vertical && snapped.matchedV.length === 0 && !snapped.spacingV) {
      dx = quantizeGrid(d.initialUnion.x + dx) - d.initialUnion.x;
    }
    if (snapped.matchedH.length === 0 && !snapped.spacingH) {
      dy = quantizeGrid(d.initialUnion.y + dy) - d.initialUnion.y;
    }
  }
  d.lastDx = dx;
  d.lastDy = dy;
  // 视觉反馈：per-type 平移预览（rect 型 root=init+delta；points 世界坐标型
  // root=delta、几何在 points 上）——选区框统一用初始包络 + 全量 delta 绝对定位
  // （禁止对框做增量累加——多次 pointermove 下会复合漂移，框以倍速飞离形状）
  setDragCloneMode(ctx, d, e.altKey);
  if (d.cloneActive) {
    // 克隆态：原件零位移，只移动 optionLayer 虚影
    ctx.clonePreview?.show(cloneGhostEntries(ctx, d), dx, dy);
  } else {
    applyMovePreview(ctx, d, dx, dy);
  }
  ctx.selectionVm.moveTo({
    x: d.initialUnion.x + dx,
    y: d.initialUnion.y + dy,
    width: d.initialUnion.width,
    height: d.initialUnion.height,
  });
  ctx.dragMove$.next();
  markRender();
}

function applyMovePreview(
  ctx: ISelectorDragContext,
  state: DragState,
  dx: number,
  dy: number,
): void {
  for (const id of state.ids) {
    const vm = ctx.vmEngine.getVmById(id);
    const init = state.initial.get(id);
    if (vm && init) vm.applyDragPreview(init, dx, dy);
  }
}

/** 克隆虚影参与件：LINE 不画 bbox（与选中视觉一致），旋转件按旋转角画四边形 */
function cloneGhostEntries(ctx: ISelectorDragContext, state: DragState): ICloneGhost[] {
  const out: ICloneGhost[] = [];
  for (const id of state.ids) {
    const vm = ctx.vmEngine.getVmById(id);
    const init = state.initial.get(id);
    if (!vm || !init || vm.type === 'LINE') continue;
    out.push({ rect: init, rotation: vm.root.rotation });
  }
  return out;
}

/**
 * Alt 克隆/普通移动的视觉态切换（每帧由当前 altKey 判定，无跨帧隐藏状态）：
 * 进入克隆 → 原件预览复位到初始位；退出克隆 → 收起虚影并恢复移动预览。
 */
export function setDragCloneMode(
  ctx: ISelectorDragContext,
  state: DragState,
  altKey: boolean,
): void {
  if (!state.cloneCandidate || state.axis) return;
  if (state.cloneActive === altKey) return;
  state.cloneActive = altKey;
  if (altKey) {
    for (const id of state.ids) {
      const vm = ctx.vmEngine.getVmById(id);
      const init = state.initial.get(id);
      if (vm && init) vm.applyDragPreview(init, 0, 0);
    }
    return;
  }
  ctx.clonePreview?.hide();
  applyMovePreview(ctx, state, state.lastDx, state.lastDy);
}

export type DragFinish = { kind: 'none' } | { kind: 'alt-click'; id: string } | { kind: 'clone' };

/**
 * 拖拽松手分派（selector.onPointerUp 的 dragState 分支）：未拖动 → Alt 延迟拆组或
 * 普通单击；克隆态 → 只调克隆钩子（原图元不动）；普通拖动 → 原有单事务落库。
 * 松手帧的 altKey 决定最终语义（拖拽途中可动态按/松 Alt）。
 */
export function finishDragGesture(
  ctx: ISelectorDragContext,
  state: DragState,
  altKey: boolean,
): DragFinish {
  if (!state.moved) {
    return state.altClickTarget
      ? { kind: 'alt-click', id: state.altClickTarget }
      : { kind: 'none' };
  }
  setDragCloneMode(ctx, state, altKey);
  if (state.cloneActive) {
    ctx.clonePreview?.hide();
    ctx.onCloneDragCommitted?.(state.selectedIds, state.lastDx, state.lastDy);
    return { kind: 'clone' };
  }
  commitDrag(ctx, state);
  return { kind: 'none' };
}

/** 拖拽落库（selector.onPointerUp 的 moved 分支）：松手统一落库——一个事务 =
 *  一次撤销（docs/03-render-and-interaction/selection-and-transform.md）；per-type 语义（rect 型写 x/y，points 型平移
 *  points）封装在 vm.commitDrag。落库用最后一帧吸附修正后的位移（lastDx/lastDy），
 *  不从指针重算——重算会丢弃吸附，出现「拖拽中对齐、松手跳偏」。
 *  锚定线急切重路由钩子夹在 transact 之后与 stopCapturing 之前（并入同一撤销项）。 */
export function commitDrag(ctx: ISelectorDragContext, state: DragState): void {
  const d = state;
  if (!d.moved) return;
  const dx = d.lastDx;
  const dy = d.lastDy;
  ctx.engine.transact(() => {
    for (const id of d.ids) {
      const init = d.initial.get(id);
      const vm = ctx.vmEngine.getVmById(id);
      if (init && vm) {
        vm.commitDrag(init, dx, dy);
      }
    }
    // 容器归属回写（docs/04-widgets-and-diagrams/containers-and-frames.md/I6）：与移动同一事务——归属写
    // 在事务外会裂成第二个 undo 项。rectOf 全算术/model 读（§6.6-1 事务内
    // vm state 是微任务合批旧值）：本次拖动的件 = 初值 + 末帧位移；未动的
    // 件（含父容器恰在选区时已被 initial 覆盖）同理兜到 model 权威值
    if (ctx.reconcileParents) {
      const rectOf = (id: string): IRect => {
        const init = d.initial.get(id);
        if (init) return { ...init, x: init.x + dx, y: init.y + dy };
        const data = ctx.engine.getModelById(id)?.toJSON() as
          { x: number; y: number; width: number; height: number } | undefined;
        return {
          x: data?.x ?? 0,
          y: data?.y ?? 0,
          width: data?.width ?? 0,
          height: data?.height ?? 0,
        };
      };
      ctx.reconcileParents(d.selectedIds, rectOf);
    }
  });
  // 锚定线急切重路由钩子（组合根注入，docs/03-render-and-interaction/selection-and-transform.md）：必须夹在 transact
  // 之后（Yjs 观察者相 state 已同步刷新；root 仍携带末帧预览位移 = 提交后
  // 位置，getBounds 直接可用）与 stopCapturing 之前（并入同一撤销项）——
  // 若留给 onStateChanged$ 微任务相（渲染后才广播）会裂成第二个 undo 项
  ctx.onDragCommitted(d.ids, dx, dy);
  ctx.history.stopCapturing();
}

/** 拖拽取消回弹（selector.onPointerCancel 的 dragState 分支）：预览回弹——
 *  root 只改了视觉 position，按 initial 零位移复位（下一帧渲染依数据重画，
 *  此处显式复位防「冻结在预览位直到下次点击」）；吸附参考线收起。 */
export function cancelDrag(ctx: ISelectorDragContext, state: DragState): void {
  ctx.clonePreview?.hide();
  for (const id of state.ids) {
    const vm = ctx.vmEngine.getVmById(id);
    const init = state.initial.get(id);
    if (vm && init) vm.applyDragPreview(init, 0, 0);
  }
  ctx.getRefLine().hideMatches();
}
