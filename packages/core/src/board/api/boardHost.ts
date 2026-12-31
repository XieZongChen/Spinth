/**
 * BoardSDK 宿主窄契约（docs/01-architecture/overview.md）：门面各协作模块（命令/流/
 * 查询/销毁/调试/项目门面）对宿主的依赖面。四阶段装配汇聚到
 * `sdk.services`：未组装时容器为 null，容器内单机服务字段一律非空，仅协同
 * 懒加载字段 `awareness` / `awarenessVm` 可为 null。**本文件只允许 import type**：不得 import app.ts /
 * boardCommands.ts 的值，否则 app ↔ 模块出现值环（rollup 与单测共同兜底）。
 *
 * 宿主契约分两类：嵌套服务容器（命令 / 输出流 / 项目门面 / 销毁宿主）与由
 * 服务容器投影出的非空窄契约（查询 / ActionBar / 样式 / 对齐 / Mermaid）。
 * 测试桩只覆盖用到的字段时必须显式类型断言——桩的不完整性可见，不伪装成合法契约；
 * 命令宿主桩可用 `__tests__/helpers/boardHostStub.ts` 的 createBoardCommandHost。
 */
import type { IRect } from '../../common/geometry';
import type {
  IViewportService,
  IVmEngineService,
  IHistoryService,
  ISelectorService,
  IFrameLookup,
} from '../../types';
import type { DataEngineService } from '../../platform/dataEngine/dataEngineService';
import type { ShapeService } from '../../widgets/shape/shapeService';
import type { SymbolService } from '../../widgets/symbol/symbolService';
import type { FrameService } from '../../widgets/frame/frameService';
import type { CompartmentService } from '../../widgets/compartment/compartmentService';
import type { UmlService } from '../../tools/uml/umlService';
import type { BpmnService } from '../../tools/bpmn/bpmnService';
import type { LifelineService } from '../../widgets/sequence/lifelineService';
import type { SequenceService } from '../../widgets/sequence/sequenceService';
import type { RectEditorService } from '../../platform/rectEditor/rectEditorService';
import type { LayerService } from '../../platform/layer/layerService';
import type { RefLineService } from '../../platform/refLine/refLineService';
import type { KeyboardService } from '../../platform/keyboard/keyboardService';
import type { GroupService } from '../../platform/selector/groupService';
import type { TextService } from '../../widgets/text/textService';
import type { EditingService } from '../../platform/textEngine/editingService';
import type { EditRouterService } from '../../platform/interaction/editRouterService';
import type { GestureArbiterService } from '../../platform/interaction/gestureArbiterService';
import type { InteractionStateService } from '../../platform/interaction/interactionStateService';
import type { LineService } from '../../widgets/line/lineService';
import type { LineAnchorFollowService } from '../../widgets/line/anchor/lineAnchorFollowService';
import type { PenService } from '../../widgets/pen/penService';
import type { EraserService } from '../../tools/eraser/eraserService';
import type { StickyService } from '../../widgets/sticky/stickyService';
import type { TreeService } from '../../widgets/tree/treeService';
import type { ContextMenuService } from '../../platform/contextMenu/contextMenuService';
import type { ClipboardService } from '../../platform/clipboard/clipboardService';
import type { DuplicateService } from '../../platform/clipboard/duplicateService';
import type { CullingService } from '../../platform/spatial/cullingService';
import type { NetworkService } from '../../platform/collab/networkService';
import type { StorageStatusService } from '../../platform/storage/storageStatusService';
import type { ProjectFileService } from '../../platform/projectFile/projectFileService';
import type { TextRenderService } from '../../platform/textEngine/textRenderService';
import type { SpatialIndexService } from '../../platform/spatial/spatialIndexService';
import type { AwarenessService } from '../../platform/collab/awarenessService';
import type { AwarenessVm } from '../../platform/collab/awarenessVm';
import type { ImageService } from '../../widgets/image/imageService';
import type { AssetStoreService } from '../../platform/asset/assetStoreService';
import type { ImageTextureService } from '../../platform/asset/imageTextureService';
import type { EdgeAutoScrollService } from '../../platform/viewport/edgeAutoScrollService';
import type { GridSnapService } from '../../platform/viewport/gridSnapService';
import type { HoverService } from '../../platform/hover/hoverService';
import type { BoardStyleBrush } from './boardStyleBrush';

/** BoardSDK.services 的强类型非空服务包；仅协同懒加载字段可为 null */
export interface IBoardServices {
  viewport: IViewportService;
  /** 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md）：交互装配阶段构造，selector 上报驱动 */
  edgeScroll: EdgeAutoScrollService;
  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好，不写文档 */
  gridSnap: GridSnapService;
  engine: DataEngineService;
  vmEngine: IVmEngineService;
  rectEditor: RectEditorService;
  history: IHistoryService;
  selector: ISelectorService;
  /** 未选中图元悬停轮廓（docs/03-render-and-interaction/selection-and-transform.md） */
  hover: HoverService;
  shapeService: ShapeService;
  symbolService: SymbolService;
  /** 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：几何归属层，组是选择层 */
  frame: FrameService;
  /** 分栏控件服务（docs/04-widgets-and-diagrams/uml-class-and-er.md） */
  compartment: CompartmentService;
  /** UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md） */
  uml: UmlService;
  /** BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：'bpmn' 模式唯一指针注册者 + 可选校验 */
  bpmn: BpmnService;
  sequence: SequenceService;
  lifeline: LifelineService;
  /** 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子。
   *  selector / clipboard / layer 的注入点与 alignCommands 都指向它；工具装配
   *  阶段始终构造并绑定到 frameLookup */
  cascade: IFrameLookup;
  refLine: RefLineService;
  layer: LayerService;
  group: GroupService;
  textService: TextService;
  editingService: EditingService;
  /** 统一编辑入口路由（双击 / 选中态激活 / Enter 三通道） */
  editRouter: EditRouterService;
  /** 画布指针按下手势优先级仲裁器 */
  gestureArbiter: GestureArbiterService;
  /** 交互忙态只读聚合服务 */
  interactionState: InteractionStateService;
  lineService: LineService;
  lineAnchorFollow: LineAnchorFollowService;
  penService: PenService;
  eraserService: EraserService;
  stickyService: StickyService;
  treeService: TreeService;
  contextMenu: ContextMenuService;
  keyboard: KeyboardService;
  clipboard: ClipboardService;
  /** Cmd+D 智能等距复写（组合根构造；剪贴板内核之上） */
  duplicate: DuplicateService;
  culling: CullingService;
  network: NetworkService;
  storageStatus: StorageStatusService;
  projectFile: ProjectFileService;
  assetStore: AssetStoreService;
  imageTextures: ImageTextureService;
  imageService: ImageService;
  textRender: TextRenderService;
  spatial: SpatialIndexService;
  awareness: AwarenessService | null;
  awarenessVm: AwarenessVm | null;
  /** 格式刷内存态（不是文档服务） */
  styleBrush: BoardStyleBrush;
}

/** 命令层宿主：服务容器 + 门面查询（导出 PNG 要复用选区包围盒语义） */
export interface IBoardCommandHost {
  readonly services: IBoardServices | null;
  getSelectionBounds(): IRect | null;
}

/** 输出流宿主：17 条流 getter 实际读取的服务面（defaultShapeType$ 读
 *  shapeService——会话级形状默认型流不在 viewport 上） */
export type IBoardStreamHost = {
  readonly services: Pick<
    IBoardServices,
    | 'viewport'
    | 'engine'
    | 'selector'
    | 'history'
    | 'contextMenu'
    | 'treeService'
    | 'network'
    | 'storageStatus'
    | 'shapeService'
    | 'gridSnap'
    | 'editingService'
  > | null;
};

/** 拉取式查询宿主（getSelectionBounds/toScreenPoint/getMindAddButtons） */
export type IBoardQueryHost = Pick<
  IBoardServices,
  'viewport' | 'vmEngine' | 'selector' | 'treeService'
>;

/** ActionBar schema 宿主（多选分支读 group，单选分支读 vmEngine/engine） */
export type IActionBarHost = Pick<
  IBoardServices,
  'selector' | 'vmEngine' | 'engine' | 'group' | 'treeService' | 'styleBrush'
>;

/** ActionBar 样式写入宿主：通用样式事务 + 各控件域动作分流 */
export type IBoardStyleHost = Pick<
  IBoardServices,
  | 'viewport'
  | 'selector'
  | 'engine'
  | 'history'
  | 'duplicate'
  | 'lineService'
  | 'sequence'
  | 'textService'
  | 'treeService'
  | 'frame'
  | 'compartment'
>;

/** 对齐 / 分布 / 微移命令宿主：参与集解析 + 随行件展开 + 锚定线重路由 */
export type IBoardAlignHost = Pick<
  IBoardServices,
  | 'viewport'
  | 'selector'
  | 'vmEngine'
  | 'engine'
  | 'history'
  | 'lineService'
  | 'cascade'
  | 'group'
  | 'sequence'
>;

/** 销毁宿主窄契约：只声明 disposeBoard 实际访问的生命周期与前置收口槽位 */
export interface IBoardTeardownHost {
  disposed: boolean;
  initialized: boolean;
  services: Pick<IBoardServices, 'editingService'> | null;
  cancelRichEditorPrefetch: (() => void) | null;
  scope: { dispose(): void };
  viewportPersist: { dispose(): void } | null;
}

/** 项目文件门面宿主（NOT_READY 守卫读 services） */
export type IBoardProjectHost = {
  readonly services: Pick<IBoardServices, 'projectFile'> | null;
};

/** Mermaid 导入导出门面宿主（懒加载执行，不污染主路径） */
export type IBoardMermaidHost = Pick<
  IBoardServices,
  | 'engine'
  | 'vmEngine'
  | 'viewport'
  | 'selector'
  | 'history'
  | 'editingService'
  | 'lineService'
  | 'duplicate'
>;
