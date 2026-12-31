import type { IPoint, IRect } from '../../common/geometry';

/** 控件族交互委托（docs/04-widgets-and-diagrams/tree-diagrams.md）：由具备子元素级交互的控件族
 *  按 WidgetFamily 注册到 SelectorService，接管按下命中、子元素拖拽、框选聚焦与焦点选区框 */
export interface IFamilyInteractionDelegate {
  startDrag(mapId: string, nodeId: string, world: IPoint): boolean;
  dragMove(world: IPoint): boolean;
  /** 'moved' 序列化搬移 / 'new-map' 拖出成新图 / 'click' 单击（焦点落节点，不搬移） / null 未构成序列 */
  dragEnd(world: IPoint): 'moved' | 'new-map' | 'click' | null;
  /** 手势取消：pointercancel/blur/切工具——复位拖拽会话与预览，
   *  不落库不建图；未实现者由 selector 兜底置 mindDragging=false */
  dragCancel?(): void;
  /** 按下根节点（4.9：整图选中 + 焦点重置根；startDrag 对根返回 false 后触发） */
  focusRoot?(mapId: string): void;
  /** 按下子节点即建立节点级选中态（先于 setSelected——选区框同步时已可判定，
   *  整树框不闪现）；4.9 视觉对齐：节点级选中不画整树选区框 */
  focusNode?(mapId: string, nodeId: string): void;
  /** 当前是否处于节点级选中态（选区框隐藏判定） */
  isNodeSelected?(): boolean;
  /** 焦点节点（根或子节点）的选区框矩形——既有设计点 MIND_NODE 都在**节点本体**上
   *  画蓝框（calculateStageBounds 取 getNodeBounds）；无焦点返回 null */
  getFocusFrame?(): IRect | null;
  /** 框选节点级命中（4.9）：框中根本体 = 整图（焦点回根）；框中子节点 bbox =
   *  节点级选中（既有设计 MIND_NODE 参与 hitTestRect）。选中集仍由 selector 管理 */
  focusFromMarquee?(rect: IRect, mapId: string): void;
  /** 节点拖拽是否已越过判拖阈值（边缘自动滚屏的启用条件；缺省视为未拖起，
   *  按下即滚屏会把世界坐标推过阈值造成「没动鼠标却开始拖拽」） */
  readonly isDragMoved?: boolean;
  readonly isDragging: boolean;
  /** 折叠徽标命中（docs/04-widgets-and-diagrams/tree-diagrams.md）：selector 按下树节点、启动拖拽
   *  会话**之前**先问——命中返回徽标节点 id，selector 走展开分支不建拖拽会话 */
  hitToggle?(mapId: string, world: IPoint): string | null;
  /** 子元素命中（selector 控件族按下分流门消费，返回命中的子元素 id 或 null） */
  hitItem?(widgetId: string, world: IPoint): string | null;
  /** 点击徽标 = 展开该节点（selector 展开分支调用；先退出编辑会话再写） */
  toggleCollapseAt?(mapId: string, nodeId: string): void;
}

/** 树节点级拖拽委托别名（保持既有契约名兼容） */
export type ITreeDragDelegate = IFamilyInteractionDelegate;

/** 1.0 公开导出别名（docs/04-widgets-and-diagrams/tree-diagrams.md：保留至主版本） */
export type IMindDragDelegate = IFamilyInteractionDelegate;
