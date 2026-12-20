import { BehaviorSubject, Subject } from 'rxjs';
import type { IRect } from './common/geometry';
import { ServiceRegistry } from './platform/registry/serviceRegistry';
import { DataEngineService } from './platform/dataEngine/dataEngineService';
import type { GroupService } from './platform/selector/groupService';
import type { HoverController } from './platform/selection/hoverController';
import { BoardCommands } from './board/api/boardCommands';
import { BoardOutputs } from './board/api/boardStreams';
import { composeBoard } from './board/assembly/boardComposition';
import { RectEditorService } from './platform/rectEditor/rectEditorService';
import { RefLineService } from './platform/refLine/refLineService';
import type { EdgeAutoScrollService } from './platform/viewport/edgeAutoScrollService';
import { GridSnapService } from './platform/viewport/gridSnapService';
import { LayerService } from './platform/layer/layerService';
import { KeyboardService } from './platform/keyboard/keyboardService';
import { ClipboardService } from './platform/clipboard/clipboardService';
import type { DuplicateService } from './platform/clipboard/duplicateService';
import { ShapeService } from './widgets/shape/shapeService';
import { SymbolService } from './widgets/symbol/symbolService';
import { FrameService } from './widgets/frame/frameService';
import { CompartmentService } from './widgets/compartment/compartmentService';
import { UmlService } from './widgets/uml/umlService';
import { BpmnService } from './widgets/bpmn/bpmnService';
import { LifelineService } from './widgets/sequence/lifelineService';
import { SequenceService } from './widgets/sequence/sequenceService';
import { TextService } from './widgets/text/textService';
import { EditingService } from './platform/textEngine/editingService';
import { SelectorDblClick } from './platform/selector/selectorDblClick';
import { LineService } from './widgets/line/lineService';
import { PenService } from './widgets/pen/penService';
import { EraserService } from './widgets/eraser/eraserService';
import { StickyService } from './widgets/sticky/stickyService';
import { ImageService } from './widgets/image/imageService';
import { AssetStore } from './platform/dataEngine/assetStore';
import { ImageTextureCache } from './widgets/image/imageTextureCache';
import { ProjectFileService } from './platform/projectFile/projectFileService';
import { StorageStatusService } from './platform/storage/storageStatusService';
import { TreeService } from './widgets/tree/service/treeService';
import { ContextMenuService } from './platform/contextMenu/contextMenuService';
import type { AwarenessService } from './platform/awareness/awarenessService';
import type { AwarenessVm } from './platform/awareness/awarenessVm';
import { NetworkService } from './platform/network/networkService';
import { TextRenderService } from './platform/textEngine/textRenderService';
import { SpatialIndex } from './platform/spatial/spatialIndex';
import { CullingService } from './platform/spatial/cullingService';
import type {
  IProjectExportOptions,
  IProjectExportResult,
  IProjectImportOptions,
  IProjectImportResult,
} from './types/projectFile';
import type {
  IMermaidExportOptions,
  IMermaidExportResult,
  IMermaidImportOptions,
  IMermaidImportResult,
  IMermaidPreviewResult,
} from './types/mermaid';
import type { IBoardCommandHost } from './board/api/boardHost';
import type { IBoardConfig } from './board/api/boardConfig';
import { buildActionBarSchema } from './board/api/boardActionBar';
import { updateSelectedStyle as updateSelectedStyleImpl } from './styleCommands';
import {
  getSelectionBounds as getSelectionBoundsImpl,
  getMindAddButtons as getMindAddButtonsImpl,
  getTreeAddButtons as getTreeAddButtonsImpl,
  toScreenPoint as toScreenPointImpl,
} from './board/api/boardQueries';
import { disposeBoard } from './board/assembly/boardTeardown';
import { BoardStyleBrush } from './board/api/boardStyleBrush';
import { collectMinimapItems } from './platform/minimap/minimapItems';
import { toggleLockSelection } from './platform/selector/lockOps';
import {
  exportProject as exportProjectImpl,
  importProject as importProjectImpl,
} from './board/api/boardProject';
import type {
  IActionBarSchema,
  IHistoryService,
  IMindAddButtonsState,
  ITreeAddButtonsState,
  ISelectorService,
  ShapeType,
  IViewportService,
  IVmEngineService,
  IFrameLookup,
} from './types';

/**
 * BoardSDK — 内部组合根门面（docs/04-widgets-and-diagrams/widget-system.md）：显式装配全部服务，不导出到包
 * 入口——宿主经 createBoard() 拿冻结投影（docs/01-architecture/overview.md）。
 * 对外只暴露「rxjs 输出流（读）+ 命令方法（写）」，UI 框架通过胶水层消费。
 * 输出流与命令实现在 outputs / commands，由 projectBoardPublicApi 三源投影；
 * 本文件只留字段、生命周期、查询与少量组合根入口。
 */
export class BoardSDK implements IBoardCommandHost {
  // ---------- @internal 组装/命令层（组装区）共享服务字段 ----------
  // 原逐字段重复的 @internal 注释合并为本区块头（docs/01-architecture/overview.md Step 5）。
  // 字段保持 public 可写：组合根 friend 函数（composeBoard/disposeBoard 等）
  // 以字段赋值装配、core 桩测以字段注入——禁止改成 private/#private。
  registry = new ServiceRegistry();
  /** 命令区实现（由 projectBoardPublicApi 直接投影到公开面） */
  readonly commands = new BoardCommands(this);
  /** 输出流区实现（由 projectBoardPublicApi 直接投影到公开面；
   *  构造器只存宿主引用——类字段初始化顺序 = 声明顺序，此刻服务字段尚 null） */
  readonly outputs = new BoardOutputs(this);
  viewport: IViewportService | null = null;
  /** 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md）：交互装配阶段构造，selector 上报驱动 */
  edgeScroll: EdgeAutoScrollService | null = null;
  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好服务（交互装配阶段构造） */
  gridSnap: GridSnapService | null = null;
  engine: DataEngineService | null = null;
  vmEngine: IVmEngineService | null = null;
  history: IHistoryService | null = null;
  selector: ISelectorService | null = null;
  /** SHAPE/STICKY/TEXT 双击进编辑（window capture 协作者，交互装配阶段构造） */
  selectorDblClick: SelectorDblClick | null = null;
  /** 悬停轮廓（未选中图元；交互装配阶段构造） */
  hover: HoverController | null = null;
  shapeService: ShapeService | null = null;
  symbolService: SymbolService | null = null;
  /** 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：交互装配阶段构造 */
  frame: FrameService | null = null;
  /** 分栏控件服务（docs/04-widgets-and-diagrams/uml-class-and-er.md）：逐栏编辑 + autoHeight + ActionBar 分流 */
  compartment: CompartmentService | null = null;
  /** UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：'uml' 模式唯一指针注册者 */
  uml: UmlService | null = null;
  /** BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：'bpmn' 模式唯一指针注册者 + 可选校验 */
  bpmn: BpmnService | null = null;
  /** 时序图：'sequence' 模式处理器的唯一注册者（docs/04-widgets-and-diagrams/sequence-diagram.md） */
  sequence: SequenceService | null = null;
  /** 生命线工具（不注册，由 sequence 转发） */
  lifeline: LifelineService | null = null;
  /** 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子——
   *  selector / clipboard / layer 的注入点与 alignCommands 都指向它 */
  cascade: IFrameLookup | null = null;
  rectEditor: RectEditorService | null = null;
  refLine: RefLineService | null = null;
  layer: LayerService | null = null;
  group: GroupService | null = null;
  textService: TextService | null = null;
  editingService: EditingService | null = null;
  /** 启动 idle 富文本预取取消函数（disposeBoard 收口；只读标签为 null） */
  cancelRichEditorPrefetch: (() => void) | null = null;
  lineService: LineService | null = null;
  penService: PenService | null = null;
  eraserService: EraserService | null = null;
  stickyService: StickyService | null = null;
  treeService: TreeService | null = null;
  contextMenu: ContextMenuService | null = null;
  keyboard: KeyboardService | null = null;
  clipboard: ClipboardService | null = null;
  /** Cmd+D 智能等距复写（剪贴板内核之上；工具装配阶段构造） */
  duplicate: DuplicateService | null = null;
  textRender: TextRenderService | null = null;
  spatial: SpatialIndex | null = null;
  culling: CullingService | null = null;
  awareness: AwarenessService | null = null;
  awarenessVm: AwarenessVm | null = null;
  /** 格式刷内存态（BoardStyleBrush；null = 未组装） */
  styleBrush: BoardStyleBrush | null = null;
  private readonly styleBrushFallback = new BehaviorSubject(false);
  network: NetworkService | null = null;
  /** 图片资产层（资产服务）：组合根建、vm/service 注入共享 */
  assetStore: AssetStore | null = null;
  /** 图片纹理缓存（同 assetId 共享、引用计数租约）：组合根建，IMAGE VM 注入
   *  共享；销毁顺序晚于 vmEngine、早于 assetStore.close */
  imageTextures: ImageTextureCache | null = null;
  imageService: ImageService | null = null;
  /** 启动资产维护（dataURL 迁移 + GC）统计——E2E/调试探针。
   *  docs/assets/partial/ms 为 GC 侧可选追加（中断/预算统计），未跑 GC 时缺省 */
  lastAssetMaintenance: {
    migrated: number;
    removed: number;
    when: number;
    docs?: number;
    assets?: number;
    partial?: 'none' | 'budget' | 'cancelled';
    ms?: number;
  } | null = null;
  /** 项目文件（docs/02-data-and-storage/project-file.md）：组合根构造注入，门面方法见 exportProject/importProject */
  projectFile: ProjectFileService | null = null;
  /** 存储状态（docs/02-data-and-storage/data-engine.md）：组合根构造注入，门面见 storageStatus$/refreshStorageStatus */
  storageStatus: StorageStatusService | null = null;
  initialized = false;

  /** 任意控件数据变化（低频：落库/远端/undo；拖拽中不触发）——ActionBar 等刷新触发器 */
  readonly widgetsChanged$ = new Subject<void>();

  async initialize(config: IBoardConfig, root: HTMLElement, signal?: AbortSignal): Promise<void> {
    // StrictMode 双挂载防御：被中止的实例在每个 await 后退出并自毁，
    // 避免两个实例同时写同一 IndexedDB 文档（CRDT 合并出重复控件）
    const throwIfAborted = (): void => {
      if (signal?.aborted) {
        throw new DOMException('BoardSDK.initialize aborted', 'AbortError');
      }
    };
    // 组装体在 boardComposition.ts（组装区）——async：内部含 engine/
    // viewport 的 await；时序语义注释见彼处
    await composeBoard(this, config, root, throwIfAborted);
  }

  // ---------- 会话态查询与写通道（直读服务字段，不走委托基类） ----------

  get defaultShapeType(): ShapeType {
    return this.shapeService?.defaultShapeType ?? 'round-rect';
  }

  /** 工具默认参数聚合表（各 service 会话态流合成；docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节）——
   *  react 单字段镜像 + Toolbar 按 mode/key 查表。**嵌套结构**（线宽笔宽批升级）：
   *  一工具多参数（line 存 {type,width}、pen 存 {color,width}），外层 key = CursorMode、
   *  内层 key = 参数名、value = 选项 id。写通道在本文件；.value 读取由 DEV 调试
   *  入口的适配器（boardDebug.ts）经 defaultToolOptions$ 完成
   *  （docs/01-architecture/overview.md：写通道不是纯输出，不迁 BoardOutputs） */
  private readonly defaultToolOptionsBs = new BehaviorSubject<
    Record<string, Record<string, string>>
  >({});

  /** @internal 组合根写通道（boardComposition 种子写入；仅组合根调用） */
  syncToolOption(tool: string, key: string, v: string): void {
    const cur = this.defaultToolOptionsBs.value;
    const curTool = cur[tool] ?? {};
    if (curTool[key] === v) return;
    this.defaultToolOptionsBs.next({ ...cur, [tool]: { ...curTool, [key]: v } });
  }

  get defaultToolOptions$(): BehaviorSubject<Record<string, Record<string, string>>> {
    return this.defaultToolOptionsBs;
  }

  /** 画布件数（空态引导用——react 层不得读 __debug） */
  get modelCount(): number {
    return this.engine?.modelCount ?? 0;
  }

  /** 手动重试落盘（幂等） */
  retryPersist(): void {
    this.engine?.retryPersist();
  }

  /** 刷新存储状态（面板打开/窗口可见/写失败时由宿主调用；并发合并） */
  refreshStorageStatus(): void {
    void this.storageStatus?.refresh();
  }

  /** 用户手势申请持久化（单飞；结果经 storageStatus$ 的 persistOutcome 到达） */
  requestStoragePersist(): void {
    void this.storageStatus?.requestPersist();
  }

  // ---------- 查询（实现在 boardQueries.ts；实现导入带 Impl 后缀，
  // 避免与同名门面方法混淆——防未来重构误递归） ----------

  getSelectionBounds(): IRect | null {
    return getSelectionBoundsImpl(this);
  }

  toScreenPoint(p: { x: number; y: number }): { x: number; y: number } {
    return toScreenPointImpl(this, p);
  }

  getMindAddButtons(): IMindAddButtonsState | null {
    return getMindAddButtonsImpl(this);
  }

  getTreeAddButtons(): ITreeAddButtonsState | null {
    return getTreeAddButtonsImpl(this);
  }

  /** 小地图快照（只读；不写 Yjs、不泄漏 VM/Model） */
  getMinimapItems(): readonly import('./types').IMinimapItem[] {
    return collectMinimapItems(this.vmEngine, this.engine);
  }

  /** 小地图漫游（只读允许） */
  panToWorld(x: number, y: number): void {
    this.viewport?.panToWorld(x, y);
  }

  /** 锁/解锁当前选中（全锁→解锁；否则锁全部未锁；涉组时按整组原子生效） */
  toggleLockSelected(): void {
    if (!this.viewport?.editable$.value) return;
    const raw = this.selector?.selected$.value ?? [];
    if (raw.length === 0) return;
    const ids = this.group ? this.group.expandIds(raw) : raw;
    this.editingService?.exitActive();
    toggleLockSelection(this.engine, this.history, ids);
  }

  get hasStyleBrush$(): BehaviorSubject<boolean> {
    return this.styleBrush?.hasStyleBrush$ ?? this.styleBrushFallback;
  }

  copyStyleFromSelected(): boolean {
    return this.styleBrush?.copyStyleFromSelected() ?? false;
  }

  pasteStyleToSelected(): boolean {
    return this.styleBrush?.pasteStyleToSelected() ?? false;
  }

  /** ActionBar schema v2（docs/05-ui-and-platform/ui-layer.md）——构建器在 boardActionBar.ts
   *  （构建器在 boardActionBar.ts）；多选参与数经回调注入
   *  （只在多选分支计算，与迁移前调用时机一致） */
  getActionBarSchema(): IActionBarSchema | null {
    return buildActionBarSchema(this, () => this.commands.collectCollapsedParticipants().length);
  }

  /** ActionBar 样式写入（实现在 styleCommands.ts；
   *  不走 BoardCommands——避免给命令类加一个只有门面在用的方法） */
  updateSelectedStyle(patch: Record<string, unknown>): void {
    return updateSelectedStyleImpl(this, patch);
  }

  /** 导出当前画布为 .spinth.zip（docs/02-data-and-storage/project-file.md）——门面在 boardProject.ts */
  async exportProject(opts?: IProjectExportOptions): Promise<IProjectExportResult> {
    return exportProjectImpl(this, opts);
  }

  /** 导入项目文件为新的本地画布（docs/02-data-and-storage/project-file.md：校验全通过才写库，不触碰当前画布） */
  async importProject(file: Blob, opts?: IProjectImportOptions): Promise<IProjectImportResult> {
    return importProjectImpl(this, file, opts);
  }

  /** 实时校验并预览 Mermaid 源码摘要（只读，按需懒加载） */
  async previewMermaid(source: string): Promise<IMermaidPreviewResult> {
    const mod = await import('./board/api/boardMermaid');
    return mod.previewMermaid(source);
  }

  /** 导入 Mermaid 文本到当前画布（单事务落库、自动布局与 Spinth 样式优化） */
  async importMermaid(source: string, opts?: IMermaidImportOptions): Promise<IMermaidImportResult> {
    const mod = await import('./board/api/boardMermaid');
    return mod.importMermaid(this, source, opts);
  }

  /** 导出当前选区或画布为 Mermaid 文本（纯读，只读态允许） */
  async exportMermaid(opts?: IMermaidExportOptions): Promise<IMermaidExportResult> {
    const mod = await import('./board/api/boardMermaid');
    return mod.exportMermaid(this, opts);
  }

  /** 销毁序列唯一真源在 boardTeardown.ts（docs/01-architecture/overview.md） */
  dispose(): void {
    disposeBoard(this);
  }

  /** @internal 组装/命令层（组装区）共享字段 */
  disposed = false;
  /** @internal 组装/命令层（组装区）共享字段 */
  cullingForgetSub: { unsubscribe(): void } | null = null;
  /** @internal 组装/命令层（组装区）共享字段（gridSnap 持久化订阅） */
  gridSnapPersistSub: { unsubscribe(): void } | null = null;
  /** @internal 组装/命令层（组装区）共享字段（视口按文档持久化订阅） */
  viewportPersist: { dispose(): void } | null = null;
  /** @internal 组装/命令层（组装区）共享字段（手势预览订阅清理） */
  gestureMoveDispose: (() => void) | null = null;
}
