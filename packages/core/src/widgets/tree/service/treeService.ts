import { type BehaviorSubject, type Subject } from 'rxjs';
import { Disposable } from '../../../base/disposable';
import type {
  IDataEngineService,
  IEditRouterRegistrar,
  IEditingService,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../../types';
import { TREE_KINDS } from '../registry';
import type { TreeMapVm } from './../vm/treeMapVm';
import type { TreeNodeModel } from './../model/treeNodeModel';
import type { TreeMapModel, IMindNodeSpec } from './../model/treeMapModel';
import { TreeNodeEditor } from './../edit/treeNodeEditor';
import { TreeOps } from './../ops/treeOps';
import { TreeDragController } from './../drag/treeDragController';
import { TreeFocusController } from './../focus/treeFocusController';
import { TreeToolController } from './../tool/treeToolController';
import { installTypeToEdit } from './treeTypeToEdit';
import { collectTreeNodesDebug } from '../debug/treeNodesDebug';
import type { ITreeNodesDebugRow } from '../debug/treeNodesDebug';
import type { IRect } from '../../../common/geometry';
import type { TreeOrientation } from '../../../types/tree';

/**
 * 脑图交互层（docs/04-widgets-and-diagrams/tree-diagrams.md）：mind 工具建图 + Tab/Enter/Delete 节点操作 +
 * 方向键焦点导航 + 节点拖拽重排 + 双击节点文本编辑。
 * TreeFocusController 焦点 ID 不存 Yjs（瞬态本地状态）。
 */

/** TreeService 构造核心依赖 */
export interface ITreeCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** TreeService 构造协作者依赖 */
export interface ITreeDeps {
  readonly editing: IEditingService;
  readonly editRouter?: IEditRouterRegistrar;
}

export class TreeService extends Disposable {
  /** 焦点节点 ID（app.ts awareness 读、测试直接读写——getter/setter 转发保契约，
   *  状态归属 TreeFocusController，拆出；setter 纯赋值不广播，同原字段语义） */
  get focusedNodeId(): string | null {
    return this.focusCtl.focusedNodeId;
  }
  set focusedNodeId(id: string | null) {
    this.focusCtl.focusedNodeId = id;
  }
  /** 焦点节点变化（移动/建删/点击落点）——AddButtons 等跟随 UI 的重算触发器 */
  get focusChanged$(): Subject<void> {
    return this.focusCtl.focusChanged$;
  }
  /** mind 幽灵抑制（react ToolGhost 消费；工具域在 TreeToolController，拆出） */
  get ghostSuppressed$(): BehaviorSubject<boolean> {
    return this.toolCtl.ghostSuppressed$;
  }
  /** dev 调试探针：焦点树的节点几何（实现拆至 debug/treeNodesDebug.ts，
   *   保 400 行；docs/04-widgets-and-diagrams/tree-diagrams.md） */
  get nodesDebug(): ITreeNodesDebugRow[] {
    const f = this.getFocused();
    return f ? collectTreeNodesDebug(f.vm, f.mapModel.root) : [];
  }

  /** dev 调试探针：落点预置块（E2E/单测断言落点位置——数据探针优先于截图） */
  get dropPreviewDebug(): IRect | null {
    return this.dragCtl.dropPreviewDebug;
  }

  /** 节点文本编辑 descriptor 工厂（自本服务拆出、收编
   *  统一会话——深度样式/树落库/键位/焦点回调在此声明，textarea 生命周期在
   *  PlainTextKernel，docs/03-render-and-interaction/text-and-editing.md） */
  private readonly editor: TreeNodeEditor;
  /** 树写 + 节点操作协作者（自本服务拆出） */
  private readonly treeOps: TreeOps;
  /** 拖拽重排协作者（自本服务拆出，会话状态归属协作者） */
  private readonly dragCtl: TreeDragController;
  /** 焦点域协作者（自本服务拆出，焦点状态归属协作者） */
  private readonly focusCtl: TreeFocusController;
  /** mind 工具域协作者（自本服务拆出，建图与幽灵抑制归属协作者） */
  private readonly toolCtl: TreeToolController;

  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;

  constructor(core: ITreeCore, deps: ITreeDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    const { viewport, engine, vmEngine, selector, history } = core;
    const { editing, editRouter } = deps;
    if (editRouter) {
      for (const type of Object.keys(TREE_KINDS)) {
        this.addDisposable(
          editRouter.register(type, ['activate'], (id, world) => {
            if (world) this.enterNodeEditAt(id, world);
          }),
        );
      }
    }
    this.editor = new TreeNodeEditor(
      { viewport, engine, vmEngine, history },
      {
        host: {
          // 编辑态 Tab：建子并聚焦（新节点 id 回传给编辑器继续编辑）
          addChildFocused: () => {
            this.addChild();
            return this.focusedNodeId;
          },
          // 关闭编辑器后的条件化焦点恢复（交互流已接管则不覆写，docs/04-widgets-and-diagrams/tree-diagrams.md 末条）
          restoreFocusAfterEdit: (nodeId) => {
            if (this.focusedNodeId === nodeId || this.focusedNodeId === null) {
              this.focusedNodeId = nodeId;
              this.emitFocus();
            }
          },
          // 进入编辑即建立焦点态（AddButtons/ActionBar 跟随重算触发）
          focusEditedNode: (nodeId) => {
            this.focusedNodeId = nodeId;
            this.emitFocus();
          },
        },
        editing,
      },
    );
    this.treeOps = new TreeOps(engine, history, selector, {
      getFocused: () => this.getFocused(),
      setFocusedNode: (id) => this.writeFocus(id),
    });
    this.addDisposable(this.treeOps);
    this.dragCtl = new TreeDragController(
      { viewport, engine, vmEngine, selector },
      {
        treeOps: this.treeOps,
        host: {
          setFocusedNode: (id) => this.writeFocus(id),
          createTreeMap: (x, y, type, spec) => this.createTreeMap(x, y, type, spec),
        },
      },
    );
    this.addDisposable(this.dragCtl);
    this.focusCtl = new TreeFocusController(
      { viewport, engine, vmEngine, selector, history },
      { host: { isDragging: () => this.dragCtl.active } },
    );
    this.addDisposable(this.focusCtl);
    this.toolCtl = new TreeToolController(
      { viewport, engine, vmEngine, selector, history },
      { host: { setFocusedNode: (id) => this.writeFocus(id) } },
    );
    this.addDisposable(this.toolCtl);
  }

  /** 焦点写入统一出口（各协作者 host 回调共用：= focusedNodeId 赋值 + emitFocus） */
  private writeFocus(id: string | null): void {
    this.focusedNodeId = id;
    this.emitFocus();
  }

  initialize(): void {
    this.viewport.registerGlobalEventListener('mind', {
      onPointerDown: (e) => this.toolCtl.onMindDown(e),
      onPointerMove: (e) => this.toolCtl.onMindMove(e),
    });
    // org 工具（specs §9.1 mode→kind；O 直达/工具坞类型菜单进此模式）
    this.viewport.registerGlobalEventListener('org', {
      onPointerDown: (e) => this.toolCtl.onTreeDown(e, 'ORG_CHART'),
      onPointerMove: (e) => this.toolCtl.onMindMove(e),
    });
    // 选中态键入 → 进编辑并全量替换（既有设计 baseNodeVm.handleTextKeyDown）：
    // 捕获阶段拦下按键，避免同一按键又被工具快捷键消费（既有设计靠编辑器吃键，
    // spinth 无「选中态 DOM 编辑器」，改在捕获阶段 stopPropagation）
    // （node/无 DOM 环境下 SDK 仍可构造：与 viewportService 的 navigator 守卫同款）
    // 选中态键入 → 进编辑（实现拆至 service/treeTypeToEdit.ts，
    // 保 400 行；语义逐字迁移：捕获拦键 + IME 首键三重判定）
    if (typeof window !== 'undefined') {
      this.addDisposable(
        installTypeToEdit(this.viewport, {
          getFocused: () => this.getFocused(),
          enterNodeEdit: (mapId, nodeId, opts) => this.enterNodeEdit(mapId, nodeId, opts ?? {}),
        }),
      );
    }
    // 切出 mind 工具时复位幽灵抑制（抑制语义只属于 mind 模式——react ToolGhost 消费）
    this.addDisposable(
      this.viewport.cursorMode$.subscribe((mode) => {
        if (mode !== 'mind') this.ghostSuppressed$.next(false);
      }),
      // 选区变化 → 焦点重置（4.9 节点级选中；逻辑在 TreeFocusController.applySelection）
      this.selector.selected$.subscribe((ids) => this.focusCtl.applySelection(ids)),
    );
  }

  // ---- mind 工具：建图与幽灵抑制（docs/04-widgets-and-diagrams/tree-diagrams.md；工具域在 TreeToolController，拆出） ----

  /** 建图入口（dragCtl 拖出成图 host 回调 & E2E 用；聚焦新图根在协作者内） */
  /** 按 kind 建树图（org 工具/E2E 用；dragCtl 拖出成新图走源 kind） */
  createTreeMap(
    x: number,
    y: number,
    type: 'MIND_MAP' | 'ORG_CHART',
    rootSpec?: IMindNodeSpec,
  ): string {
    return this.toolCtl.createTreeMap(x, y, type, rootSpec);
  }

  // ---- 节点操作（Tab/Enter/Delete） ----

  /** 获取当前焦点脑图 Vm + 节点 Model（焦点域在 TreeFocusController，拆出） */
  private getFocused(): { vm: TreeMapVm; mapModel: TreeMapModel; node: TreeNodeModel } | null {
    return this.focusCtl.getFocused();
  }

  /** 焦点节点当前分支色（ActionBar 色板当前值） */
  getFocusedLineColor(): string | null {
    return this.focusCtl.getFocusedLineColor();
  }

  /** 设置焦点节点分支色（ActionBar 写入） */
  setFocusedNodeColor(hex: string): void {
    this.focusCtl.setFocusedNodeColor(hex);
  }

  /** 是否处于「单选脑图且有焦点节点」态（删除等通用命令的节点级分流条件） */
  isNodeFocused(): boolean {
    return this.focusCtl.isNodeFocused();
  }

  /** 焦点节点快照（MindAddButtons 定位源） */
  getFocusedState(): ReturnType<TreeFocusController['getFocusedState']> {
    return this.focusCtl.getFocusedState();
  }

  /** Tab / AddButtons：建子节点并聚焦（树写域在 TreeOps，拆出）。
   *  返回 false = 无脑图可建（键盘层不吞 Tab——原生焦点序列放行，
   *  docs/05-ui-and-platform/typography-and-a11y.md 键盘陷阱修复）。谓词与 treeOps 同源
   *  getFocused()（focusedNodeId 空时回退根——有图即建根子），不用
   *  getFocusedState()（其快照依赖几何，桩环境恒 null） */
  addChild(direction?: 'left' | 'right'): boolean {
    if (!this.focusCtl.getFocused()) return false;
    this.treeOps.addChild(direction);
    return true;
  }

  /** Enter / AddButtons：建同级节点（根上退化建子）。返回 false 语义同 addChild */
  addSibling(): boolean {
    if (!this.focusCtl.getFocused()) return false;
    this.treeOps.addSibling();
    return true;
  }

  /** Delete / AddButtons：删节点（删根 = 删整图） */
  deleteFocused(): void {
    this.treeOps.deleteFocused();
  }

  // ---- 折叠（docs/04-widgets-and-diagrams/tree-diagrams.md；数据写在 TreeOps，一次切换一步撤销） ----

  /** 焦点节点设折叠态（ActionBar treeCollapsed 写入口）。编辑态先退出会话
   *  （commit 落库已输入文本）再写。返回 false = 无焦点/不可折叠（无子） */
  setCollapsedFocused(next: boolean): boolean {
    const f = this.getFocused();
    if (!f || f.node.children.length === 0) return false;
    this.exitNodeEdit(true);
    this.treeOps.setCollapsed(f.mapModel.id, f.node.id, next);
    this.emitFocus();
    return true;
  }

  /** 焦点图当前排列（ActionBar treeOrientation 当前值；无焦点 null） */
  getFocusedOrientation(): TreeOrientation | null {
    const f = this.getFocused();
    if (!f) return null;
    // 与 TreeOrientation 对齐（审查三轮）：org 无图字段时回 'top-down'
    // 而非 'horizontal'——ActionBar 排列项仅 mind 出（值域 horizontal/vertical），
    // 但接口语义不应把 org 归横，防下一种 org 方向踩坑
    return f.vm.orientation;
  }

  /** 焦点节点分支色写入（ActionBar 样式动作分流入口；不支持分支色或无非根焦点返回 false） */
  applyFocusedNodeLineColor(mapId: string, hex: string): boolean {
    return this.focusCtl.applyFocusedNodeLineColor(mapId, hex);
  }

  /** 切换选中树图排列（ActionBar treeOrientation 写入口；一步撤销零节点写） */
  setOrientation(mapId: string, orientation: TreeOrientation): void {
    this.treeOps.setOrientation(mapId, orientation);
  }

  /** 焦点节点折叠/展开切换（快捷键 Cmd/Ctrl+. 入口） */
  toggleCollapseFocused(): boolean {
    const f = this.getFocused();
    if (!f) return false;
    return this.setCollapsedFocused(!f.node.isCollapsed());
  }

  /** 折叠徽标命中（selector 按下树节点时先于此询问，specs §8.4：命中则建
   *  选中/焦点并展开，不建拖拽会话）。返回徽标节点 id 或 null；只读态不消费
   *  （只读下指针分发整条丢弃，不会到达此处） */
  hitToggle(mapId: string, world: { x: number; y: number }): string | null {
    const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
    if (!vm) return null;
    const hit = vm.hitBadge({ x: world.x, y: world.y } as never);
    return hit ? hit.model.id : null;
  }

  /** 子节点命中（selector 控件族按下分流门消费） */
  hitItem(mapId: string, world: { x: number; y: number }): string | null {
    const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
    if (!vm) return null;
    const hit = vm.hitNode({ x: world.x, y: world.y } as never);
    return hit ? hit.model.id : null;
  }

  /** 点击徽标 = 展开该节点（ITreeDragDelegate 契约；编辑中的文本先落库） */
  toggleCollapseAt(mapId: string, nodeId: string): void {
    this.exitNodeEdit(true);
    this.treeOps.setCollapsed(mapId, nodeId, false);
  }

  // ---- 方向键导航（docs/04-widgets-and-diagrams/tree-diagrams.md，规则来自 mindNav 纯函数） ----

  /**
   * 智能方向导航（规则在 mindNav 纯函数 + TreeFocusController，拆出）：
   * 返回 true = 本次按键已由脑图消费（键盘层据此跳过 1px 微移）。
   */
  navigate(key: string): boolean {
    return this.focusCtl.navigate(key);
  }

  // ---- 拖拽重排（docs/04-widgets-and-diagrams/tree-diagrams.md；会话状态与落库在 TreeDragController，拆出） ----

  /** cursor 模式按下在脑图节点上（非根）：启动拖拽 */
  startDrag(mapId: string, nodeId: string, world: { x: number; y: number }): boolean {
    return this.dragCtl.startDrag(mapId, nodeId, world);
  }

  /** 拖拽中：DropArea hitTest；返回落点或 null（空白=成新图） */
  dragMove(world: { x: number; y: number }): boolean {
    return this.dragCtl.dragMove(world);
  }

  /** 松手三分支：moved（搬移重选）/ new-map（拖出成图）/ click（焦点落按下节点） */
  dragEnd(world: { x: number; y: number }): 'moved' | 'new-map' | 'click' | null {
    return this.dragCtl.dragEnd(world);
  }

  get isDragging(): boolean {
    return this.dragCtl.active;
  }

  /** ITreeDragDelegate.isDragMoved（docs/03-render-and-interaction/selection-and-transform.md）：节点拖拽已过
   *  判拖阈值——边缘自动滚屏的启用条件（缺省视为未拖起） */
  get isDragMoved(): boolean {
    return this.dragCtl.moved;
  }

  /** 按下子节点即建立节点级选中态（selector 委托；ITreeDragDelegate 契约） */
  focusNode(_mapId: string, nodeId: string): void {
    this.focusCtl.focusNode(_mapId, nodeId);
  }

  /** 节点级选中态判定（selector 选区框隐藏用；根焦点 = 整图选中语义） */
  isNodeSelected(): boolean {
    return this.focusCtl.isNodeSelected();
  }

  /** 焦点节点的选区框矩形（根/子节点统一；selector 委托） */
  getFocusFrame(): IRect | null {
    return this.focusCtl.getFocusFrame();
  }

  /** 按下根节点：焦点重置根（selector 委托，4.9） */
  focusRoot(mapId: string): void {
    this.focusCtl.focusRoot(mapId);
  }

  /** 框选节点级命中（4.9，docs/04-widgets-and-diagrams/tree-diagrams.md 修订；selector 委托） */
  focusFromMarquee(rect: IRect, mapId: string): void {
    this.focusCtl.focusFromMarquee(rect, mapId);
  }

  // ---- 节点文本编辑（docs/04-widgets-and-diagrams/tree-diagrams.md）——textarea 生命周期在 mindNodeEditor.ts，
  //      本服务只保留激活入口与焦点归属（host 回调见构造器） ----

  /**
   * 单击已选中脑图（通用激活通道入口，docs/04-widgets-and-diagrams/tree-diagrams.md）：命中哪个节点就编辑哪个；
   * 未命中节点（点在树空白处）不动。既有设计「选中态元素上再点一次左键 → 编辑态」
   * 对脑图节点同样生效（mindSelector 订阅 singleEdited$）。
   */
  enterNodeEditAt(mapId: string, world: { x: number; y: number }): boolean {
    return this.editor.enterNodeEditAt(mapId, world);
  }

  enterNodeEdit(
    mapId: string,
    nodeId: string,
    opts: { replaceWith?: string; selectAll?: boolean } = {},
  ): void {
    this.editor.enterNodeEdit(mapId, nodeId, opts);
  }

  /** 退出节点编辑；commit=true 落库（空文本保留——删除节点走 Delete 键） */
  exitNodeEdit(commit: boolean): void {
    this.editor.exitNodeEdit(commit);
  }

  /** 焦点变化统一出口：广播 + 视窗跟随（逻辑在 TreeFocusController，拆出） */
  private emitFocus(): void {
    this.focusCtl.emitFocus();
  }

  override dispose(): void {
    this.exitNodeEdit(false);
    super.dispose(); // 四协作者级联释放（focusCtl 内完成 focusChanged$）
  }
}
