/**
 * BoardSDK 宿主窄契约（docs/01-architecture/overview.md）：门面各协作模块（命令/流/
 * 查询/销毁/调试/项目门面）对宿主的依赖面——字段名即契约，组装前为 null、
 * 键始终存在。**本文件只允许 import type**：不得 import app.ts /
 * boardCommands.ts 的值，否则 app ↔ 模块出现值环（rollup 与单测共同兜底）。
 *
 * 字段必填但可空（`T | null`）而非 optional：组装前字段存在只是值为 null。
 * 测试桩只覆盖用到的字段时必须显式 `as unknown as IBoardCommandHost`——
 * 桩的不完整性可见，不伪装成合法契约。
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
import type { UmlService } from '../../widgets/uml/umlService';
import type { BpmnService } from '../../widgets/bpmn/bpmnService';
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
import type { EraserService } from '../../widgets/eraser/eraserService';
import type { StickyService } from '../../widgets/sticky/stickyService';
import type { TreeService } from '../../widgets/tree/service/treeService';
import type { ContextMenuService } from '../../platform/contextMenu/contextMenuService';
import type { ClipboardService } from '../../platform/clipboard/clipboardService';
import type { DuplicateService } from '../../platform/clipboard/duplicateService';
import type { CullingService } from '../../platform/spatial/cullingService';
import type { NetworkService } from '../../platform/network/networkService';
import type { StorageStatusService } from '../../platform/storage/storageStatusService';
import type { ProjectFileService } from '../../platform/projectFile/projectFileService';
import type { TextRenderService } from '../../platform/textEngine/textRenderService';
import type { SpatialIndex } from '../../platform/spatial/spatialIndex';
import type { AwarenessService } from '../../platform/awareness/awarenessService';
import type { AwarenessVm } from '../../platform/awareness/awarenessVm';
import type { ImageService } from '../../widgets/image/imageService';
import type { AssetStoreService } from '../../platform/asset/assetStoreService';
import type { ImageTextureService } from '../../platform/asset/imageTextureService';
import type { EdgeAutoScrollService } from '../../platform/viewport/edgeAutoScrollService';
import type { GridSnapService } from '../../platform/viewport/gridSnapService';
import type { HoverController } from '../../platform/hover/hoverController';
import type { BoardStyleBrush } from './boardStyleBrush';

/** BoardSDK 的全部服务字段（组装前为 null；键始终存在） */
export interface IBoardServices {
  viewport: IViewportService | null;
  /** 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md）：交互装配阶段构造，selector 上报驱动 */
  edgeScroll: EdgeAutoScrollService | null;
  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好，不写文档 */
  gridSnap: GridSnapService | null;
  engine: DataEngineService | null;
  vmEngine: IVmEngineService | null;
  rectEditor: RectEditorService | null;
  history: IHistoryService | null;
  selector: ISelectorService | null;
  /** 未选中图元悬停轮廓（docs/03-render-and-interaction/selection-and-transform.md） */
  hover: HoverController | null;
  shapeService: ShapeService | null;
  symbolService: SymbolService | null;
  /** 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：几何归属层，组是选择层 */
  frame: FrameService | null;
  /** 分栏控件服务（docs/04-widgets-and-diagrams/uml-class-and-er.md） */
  compartment: CompartmentService | null;
  /** UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md） */
  uml: UmlService | null;
  /** BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：'bpmn' 模式唯一指针注册者 + 可选校验 */
  bpmn: BpmnService | null;
  sequence: SequenceService | null;
  lifeline: LifelineService | null;
  /** 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子。
   *  selector / clipboard / layer 的注入点与 alignCommands 都指向它；未组装
   *  （无时序图的组合）为 null，调用方回落到 frame */
  cascade: IFrameLookup | null;
  refLine: RefLineService | null;
  layer: LayerService | null;
  group: GroupService | null;
  textService: TextService | null;
  editingService: EditingService | null;
  /** 统一编辑入口路由（双击 / 选中态激活 / Enter 三通道） */
  editRouter: EditRouterService | null;
  /** 画布指针按下手势优先级仲裁器 */
  gestureArbiter: GestureArbiterService | null;
  /** 交互忙态只读聚合服务 */
  interactionState: InteractionStateService | null;
  lineService: LineService | null;
  lineAnchorFollow: LineAnchorFollowService | null;
  penService: PenService | null;
  eraserService: EraserService | null;
  stickyService: StickyService | null;
  treeService: TreeService | null;
  contextMenu: ContextMenuService | null;
  keyboard: KeyboardService | null;
  clipboard: ClipboardService | null;
  /** Cmd+D 智能等距复写（组合根构造；剪贴板内核之上） */
  duplicate: DuplicateService | null;
  culling: CullingService | null;
  network: NetworkService | null;
  storageStatus: StorageStatusService | null;
  projectFile: ProjectFileService | null;
  assetStore: AssetStoreService | null;
  imageTextures: ImageTextureService | null;
  imageService: ImageService | null;
  textRender: TextRenderService | null;
  spatial: SpatialIndex | null;
  awareness: AwarenessService | null;
  awarenessVm: AwarenessVm | null;
  /** 格式刷内存态（不是文档服务） */
  styleBrush: BoardStyleBrush | null;
}

/** 命令层宿主：服务字段 + 门面查询（导出 PNG 要复用选区包围盒语义） */
export interface IBoardCommandHost extends IBoardServices {
  getSelectionBounds(): IRect | null;
}

/** 输出流宿主：17 条流 getter 实际读取的服务面（defaultShapeType$ 读
 *  shapeService——会话级形状默认型流不在 viewport 上） */
export type IBoardStreamHost = Pick<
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
>;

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

/** 销毁宿主窄契约：只声明 disposeBoard 实际访问的生命周期与前置收口槽位 */
export interface IBoardTeardownHost {
  disposed: boolean;
  initialized: boolean;
  editingService: Pick<EditingService, 'exitActive'> | null;
  cancelRichEditorPrefetch: (() => void) | null;
  scope: { dispose(): void };
  viewportPersist: { dispose(): void } | null;
}

/** 项目文件门面宿主（NOT_READY 守卫读 projectFile） */
export type IBoardProjectHost = Pick<IBoardServices, 'projectFile'>;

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

/** DEV 调试入口适配器（@spinth/core/dev）：只读服务 + 会话工具默认值（defaultToolOptions$ 的 .value） */
export interface IBoardDebugHost extends Pick<
  IBoardServices,
  | 'engine'
  | 'vmEngine'
  | 'selector'
  | 'rectEditor'
  | 'viewport'
  | 'textRender'
  | 'culling'
  | 'shapeService'
  | 'eraserService'
  | 'lineService'
  | 'refLine'
  | 'treeService'
  | 'awareness'
  | 'imageTextures'
  | 'assetStore'
  | 'hover'
  | 'editingService'
> {
  defaultToolOptions$: { value: Record<string, Record<string, string>> };
}
