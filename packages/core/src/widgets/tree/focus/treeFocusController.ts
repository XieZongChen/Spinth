import { Subject } from 'rxjs';
import { Disposable } from '../../../base/disposable';
import type { IRect } from '../../../common/geometry';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../../types';
import { isTreeWidgetType } from '../../../types';
import type { TreeMapVm } from './../vm/treeMapVm';
import type { TreeNodeModel } from './../model/treeNodeModel';
import type { TreeMapModel } from './../model/treeMapModel';
import { findMindNode, buildNavTree } from './../model/treeMapModel';
import { MIND_COLORS } from './../vm/treeNodeVm';
import { focusFollowDelta } from './../nav/mind';
import {
  describeFocusedState,
  focusedFrame,
  marqueeFocusTarget,
  type ITreeFocusState,
} from './focusGeometry';

/**
 * 脑图焦点域协作者（自 treeService 拆出， 3）：docs/04-widgets-and-diagrams/tree-diagrams.md——
 * 焦点状态机（focusedNodeId 瞬态不存 Yjs）+ 焦点广播（focusChanged$）+ 视窗安全区
 * 跟随 + 方向键导航编排 + selector 委托的节点级选中（focusNode/focusRoot/
 * focusFromMarquee/getFocusFrame）+ 焦点节点查询面（AddButtons/ActionBar 消费）。
 * 焦点状态归属本类；宿主经 getter/setter 转发保 public 契约；拖拽会话守卫
 * （拖拽中不跟随）经 host 回调读取。
 */

/**
 * 焦点跟随的安全区（屏幕像素，docs/04-widgets-and-diagrams/tree-diagrams.md）：左右上取既有设计 WINDOW_FOCUS_PADDING=10；
 * 下边加大到 96 让开底部工具坞与右下缩放胶囊（既有设计是左侧工具栏 76，spinth 的 UI
 * 重设计把工具栏移到画布底部悬浮，让位方向随之改）。
 */
const FOCUS_PADDING = { left: 10, right: 10, top: 10, bottom: 96 } as const;

/** TreeService ↔ 焦点域的边界：拖拽会话态留在服务侧（「拖拽中不跟随」守卫） */
export interface ITreeFocusHost {
  isDragging(): boolean;
}

/** TreeFocusController 构造核心依赖 */
export interface ITreeFocusCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** TreeFocusController 构造协作者依赖 */
export interface ITreeFocusDeps {
  readonly host: ITreeFocusHost;
}

export class TreeFocusController extends Disposable {
  /** 焦点节点 ID（选中态导航的目标；null = 无焦点） */
  focusedNodeId: string | null = null;
  /** 焦点节点变化（移动/建删/点击落点）——AddButtons 等跟随 UI 的重算触发器 */
  readonly focusChanged$ = new Subject<void>();
  /** 焦点高亮当前所在脑图（选区丢图时清除高亮用） */
  private focusMapId: string | null = null;
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;
  private readonly host: ITreeFocusHost;

  constructor(core: ITreeFocusCore, deps: ITreeFocusDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    this.host = deps.host;
  }

  /** 获取当前焦点树图 Vm + 节点 Model */
  getFocused(): { vm: TreeMapVm; mapModel: TreeMapModel; node: TreeNodeModel } | null {
    const mapId = this.selector.selected$.value.find((id) => {
      const vm = this.vmEngine.getVmById(id);
      return vm ? isTreeWidgetType(vm.type) : false;
    });
    if (!mapId) return null;
    const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
    const model = this.engine.getModelById(mapId) as TreeMapModel | undefined;
    if (!vm || !model?.hasRoot()) return null;
    const node = findMindNode(model.root, this.focusedNodeId ?? model.root.id);
    if (!node) {
      this.focusedNodeId = null; // 自愈：焦点指向已删除节点（如 undo）时清空
      return null;
    }
    // 自愈：焦点在折叠隐藏的后代（undo/远端折叠）→ 移到最近的折叠祖先
    // （specs §8.4——单点收口，不等调用方各自处理）
    let anc = node.getParent();
    while (anc) {
      if (anc.isCollapsed()) {
        this.focusedNodeId = anc.id;
        return { vm, mapModel: model, node: anc };
      }
      anc = anc.getParent();
    }
    return { vm, mapModel: model, node };
  }

  /** 焦点节点当前分支色（ActionBar 色板当前值；getLineColor 含父链继承） */
  getFocusedLineColor(): string | null {
    const f = this.getFocused();
    if (!f) return null;
    return f.node.getLineColor(MIND_COLORS.lineFallback);
  }

  /** 设置焦点节点分支色（ActionBar 写入；自身落盘——「分支主题设一次色整棵子树
   * 继承」，docs/04-widgets-and-diagrams/tree-diagrams.md；空 hex 忽略） */
  setFocusedNodeColor(hex: string): void {
    const f = this.getFocused();
    if (!f || !hex.startsWith('#')) return;
    const yNode = f.node.yMap;
    yNode.doc!.transact(() => yNode.set('lineColor', hex));
    this.history.stopCapturing();
  }

  /** 按图种能力判断是否消费焦点节点分支色写入：要求非根焦点、归属 mapId 且支持分支色 */
  applyFocusedNodeLineColor(mapId: string, hex: string): boolean {
    if (!hex.startsWith('#')) return false;
    const f = this.getFocused();
    if (!f || f.node === f.mapModel.root || f.vm.id !== mapId) return false;
    if (!f.mapModel.kind.supportsLineColor) return false;
    const yNode = f.node.yMap;
    yNode.doc!.transact(() => yNode.set('lineColor', hex));
    this.history.stopCapturing();
    return true;
  }

  /** 是否处于「单选脑图且有焦点节点」态（删除等通用命令的节点级分流条件；
   *  根焦点返回 false——根操作与整图等价，走通用路径删整图即可） */
  isNodeFocused(): boolean {
    const f = this.getFocused();
    return !!f && f.node !== f.mapModel.root;
  }

  /** 焦点节点快照（AddButtons/ActionBar 定位源；几何见 focusGeometry） */
  getFocusedState(): ITreeFocusState | null {
    const f = this.getFocused();
    return f ? describeFocusedState(f) : null;
  }

  /**
   * 方向键导航（策略经 kind 分派，docs/04-widgets-and-diagrams/tree-diagrams.md）：横向语义见
   * nav/mind.ts mindNavigate；返回 true = 本次按键已由树消费（键盘层据此跳过
   * 1px 微移——既有设计方向键在树选中态下同样不会平移整图）。
   */
  navigate(key: string): boolean {
    if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') {
      return false;
    }
    const f = this.getFocused();
    if (!f) return false;
    const { vm, mapModel, node } = f;
    const { root, byId } = buildNavTree(mapModel.root);
    // orientation 读图字段（缺省回 kind 默认）；"视图最近"判据沿**主轴**取区间：
    // mind horizontal 沿 y；vertical / org top-down 沿 x（审查三轮——
    // top-down 曾落 else 用 y 区间，org 同层子 y 全同导致 ↓ 恒选最左子）；
    // org left-right届时应走 y，接口已按 orientation 分派
    const orientation = vm.orientation;
    const alongX = orientation === 'vertical' || orientation === 'top-down';
    const next = mapModel.kind.nav(orientation).navigate(node.id, key, {
      root,
      byId,
      spanOf: (id) => {
        const r = vm.getNodeRect(id);
        if (!r) return null;
        return alongX ? { start: r.x, end: r.x + r.width } : { start: r.y, end: r.y + r.height };
      },
    });
    if (next) {
      this.focusedNodeId = next;
      this.emitFocus();
    }
    return true;
  }

  /** 按下子节点即建立节点级选中态（selector 委托，先于 setSelected——
   *  同步记录 focusMapId 与 focusedNodeId，避免随后的 applySelection 因 focusMapId 不匹配
   *  覆盖回根节点导致 ActionBar 先在根节点闪现；未入选区前不提前 emitFocus 以免读旧选区清空焦点） */
  focusNode(mapId: string, nodeId: string): void {
    this.focusMapId = mapId;
    this.focusedNodeId = nodeId;
    if (this.selector.selected$.value.includes(mapId)) {
      this.emitFocus();
    }
  }

  /** 节点级选中态判定（selector 选区框隐藏用；根焦点 = 整图选中语义） */
  isNodeSelected(): boolean {
    return this.isNodeFocused();
  }

  /** 焦点节点的选区框矩形（根/子节点统一；几何见 focusGeometry） */
  getFocusFrame(): IRect | null {
    const f = this.getFocused();
    return f ? focusedFrame(f) : null;
  }

  /** 按下根节点（selector 委托，4.9）：焦点重置根——同图旧焦点在子节点时
   *  selected$ 订阅不会重置，此处精确覆盖 */
  focusRoot(mapId: string): void {
    const model = this.engine.getModelById(mapId) as TreeMapModel | undefined;
    if (!model?.hasRoot()) return;
    this.focusMapId = mapId;
    this.focusedNodeId = model.root.id;
    if (this.selector.selected$.value.includes(mapId)) {
      this.emitFocus();
    }
  }

  /** 框选节点级命中（4.9，docs/04-widgets-and-diagrams/tree-diagrams.md 修订）：根优先，其次首个相交子节点；
   *  命中落点由 focusGeometry.marqueeFocusTarget 单源计算 */
  focusFromMarquee(rect: IRect, mapId: string): void {
    const model = this.engine.getModelById(mapId) as TreeMapModel | undefined;
    const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
    if (!model?.hasRoot() || !vm) return;
    const target = marqueeFocusTarget(model, vm, rect);
    if (target === 'root') this.focusRoot(mapId);
    else if (target) this.focusNode(mapId, target);
  }

  /** 选区变化 → 焦点重置（4.9 节点级选中）：选区不含树图 = 清选中；
   *  选区含树图且焦点无效（点根/框选/切图）= 焦点落该图根（点子节点的
   *  单击分支随后覆盖为精确节点——按下 setSelected 先于此发生，松手覆写） */
  applySelection(ids: string[]): void {
    const mindId = ids.find((id) => {
      const vm = this.vmEngine.getVmById(id);
      return vm ? isTreeWidgetType(vm.type) : false;
    });
    if (!mindId) {
      if (this.focusMapId) this.clearFocusHighlight();
      return;
    }
    if (!this.getFocused() || this.focusMapId !== mindId) {
      const model = this.engine.getModelById(mindId) as TreeMapModel | undefined;
      if (model?.hasRoot()) {
        this.focusMapId = mindId;
        this.focusedNodeId = model.root.id;
        this.emitFocus();
      }
    } else {
      // focusNode / focusRoot 在 setSelected 之前已预置精确目标：选区到位后补发一次焦点广播
      this.emitFocus();
    }
  }

  /** 焦点变化统一出口：广播（AddButtons/ActionBar/awareness/选区框跟随）。
   *   单层化后节点不再自画描边——选中视觉 = SelectionVm 框
   *  （getFocusFrame），组合根接 focusChanged$ → refreshSelectionFrame 驱动 */
  emitFocus(): void {
    this.focusChanged$.next();
    const f = this.getFocused();
    if (f) {
      this.focusMapId = f.mapModel.id;
      this.followFocus(f.vm, f.node);
    } else {
      this.clearFocusHighlight();
    }
  }

  /**
   * 焦点视窗跟随（既有设计 mindFocusController.moveToFocus）：节点与可视安全区
   * 在两轴上的相交长度都够时不动，否则哪个轴不足就对齐哪个轴（mindNav.focusFollowDelta）。
   * 与延迟一拍无关的纯读取：节点世界 rect → toScreen；拖拽进行中不跟随（手势优先，
   * 否则拖到边缘时视口会自己跑）。
   */
  private followFocus(vm: TreeMapVm, node: TreeNodeModel): void {
    if (this.host.isDragging()) return;
    const rect = vm.getNodeRect(node.id);
    if (!rect) return;
    const x = vm.root.x + rect.x;
    const y = vm.root.y + rect.y;
    const tl = this.viewport.toScreen({ x, y });
    const br = this.viewport.toScreen({ x: x + rect.width, y: y + rect.height });
    const size = this.viewport.getClientSize();
    if (!size.width || !size.height) return;
    const delta = focusFollowDelta(
      { left: tl.x, top: tl.y, right: br.x, bottom: br.y },
      {
        left: FOCUS_PADDING.left,
        top: FOCUS_PADDING.top,
        right: size.width - FOCUS_PADDING.right,
        bottom: size.height - FOCUS_PADDING.bottom,
      },
    );
    if (delta.x || delta.y) this.viewport.panBy(delta.x, delta.y);
  }

  private clearFocusHighlight(): void {
    if (!this.focusMapId) return;
    this.focusMapId = null;
    this.focusedNodeId = null;
    this.focusChanged$.next(); // awareness/选区框等订阅者读空焦点
  }

  override dispose(): void {
    this.focusedNodeId = null;
    this.focusChanged$.complete();
    super.dispose();
  }
}
