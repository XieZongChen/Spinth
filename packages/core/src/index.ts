/**
 * @spinth/core — 框架无关的白板 SDK（PIXI 8 + Yjs）。
 * 唯一公开构造入口 createBoard()（docs/04-widgets-and-diagrams/widget-system.md）；UI 框架经胶水层消费输出流与命令。
 */

// zod 运行时配置（jitless）必须先于任何 schema parse 执行（common/zodRuntime.ts）
import './common/zodRuntime';

// 唯一公开构造入口：返回 BOARD_PUBLIC_MEMBERS 冻结投影（docs/01-architecture/overview.md
// §3.4）；内部组合根类 BoardSDK 不导出（core 单测与 friend 装配走 src/app.ts）
export { createBoard } from './createBoard';
export type { IBoardConfig } from './board/api/boardConfig';
export type { ISyncProvider, ISyncProviderFactory } from './platform/dataEngine/syncProvider';

// 多选几何命令（docs/03-render-and-interaction/selection-and-transform.md）
export type { AlignMode, DistributeAxis, IDelta } from './platform/selector/alignOps';
// 网格吸附量化（docs/04-widgets-and-diagrams/flowchart.md——@spinth/react 点阵背景 re-export
// GRID_SPACING 消双源；quantize* 供测试与宿主复算）
export { GRID_SPACING, quantizeGrid, quantizeGridRect } from './common/grid';

// 公共契约（胶水层与测试消费）
export type {
  WsState,
  IBaseModel,
  IBaseWidgetVm,
  IOnStateChangedInfo,
  IWidgetCapabilities,
  CursorMode,
  DocState,
  IPointerEventInfo,
  IViewportService,
  IDataEngineService,
  IVmEngineService,
  ISelectorService,
  IHistoryService,
  ShapeType,
  ShapeData,
  IWidgetData,
  ImageData,
  SymbolData,
  LifelineData,
  ActivationData,
  IActionBarSchema,
  IActionBarItem,
  IActionBarOption,
  ActionBarItemKind,
  IMindAddButtonsState,
  IRichFormatState,
  RichMarkKind,
  TemplateId,
  IMinimapItem,
} from './types';

// 项目文件契约（docs/02-data-and-storage/project-file.md——app 壳消费结果/错误类型，schema/常量供测试）
export {
  PROJECT_FORMAT,
  PROJECT_FORMAT_VERSION,
  ProjectManifestSchema,
  DEFAULT_PROJECT_FILE_LIMITS,
} from './types';
export type {
  ProjectAssetEntry,
  ProjectManifest,
  ProjectWarningCode,
  IProjectWarning,
  IProjectStats,
  IProjectExportResult,
  IProjectImportResult,
  IProjectExportOptions,
  IProjectImportOptions,
  ProjectFileLimits,
} from './types';
export { ProjectFileError } from './platform/projectFile/projectFileError';
export type {
  ProjectFileErrorCode,
  IProjectFileErrorDetails,
} from './platform/projectFile/projectFileError';

// Mermaid 导入导出契约
export {
  MermaidDiagramTypeSchema,
  MermaidStylePresetSchema,
  MermaidDirectionSchema,
  MermaidWarningCodeSchema,
  MermaidImportOptionsSchema,
  MermaidExportScopeSchema,
  MermaidExportOptionsSchema,
  DEFAULT_MERMAID_LIMITS,
} from './types';
export type {
  MermaidDiagramType,
  MermaidStylePreset,
  MermaidDirection,
  MermaidWarningCode,
  IMermaidWarning,
  IMermaidImportOptions,
  IMermaidImportResult,
  IMermaidPreviewResult,
  MermaidExportScope,
  IMermaidExportOptions,
  IMermaidExportResult,
  IMermaidLimits,
} from './types';
export { MermaidError } from './mermaid/mermaidError';
export type { MermaidErrorCode, IMermaidErrorDetails } from './mermaid/mermaidError';

// 存储状态契约与纯函数（docs/02-data-and-storage/data-engine.md——app 壳经 @spinth/react 消费；格式化单源）
export { INITIAL_STORAGE_STATUS } from './types';
export type {
  StoragePersistence,
  StoragePressure,
  StoragePersistOutcome,
  IStorageStatus,
  IStorageManager,
} from './types';
export { formatBytes, formatPercent } from './platform/storage/storageMath';

// 多标签写者会话（docs/02-data-and-storage/multi-tab-and-readonly.md——app 壳消费的宿主工具，角色不是 SDK 能力，
// 不进 BoardPublicApi，也不挂 BoardSDK）
export { TabRoleSchema, INITIAL_TAB_SESSION_STATE } from './types';
export type { TabRole, ITabSessionState, ITabLockHandle, ITabLockPort } from './types';
export {
  TabSessionService,
  TAB_LOCK_PREFIX,
  PROMOTION_DELAY_MS,
  PROMOTION_FALLBACK_MS,
} from './platform/tabSession/tabSessionService';
export type { ITabSessionOptions } from './platform/tabSession/tabSessionService';
export { createBrowserLockPort } from './platform/tabSession/browserLockPort';

// 形状工具默认创建型（docs/04-widgets-and-diagrams/widget-system.md 形状默认型小节——工具坞二级菜单与 ActionBar 同源）
export { SHAPE_TYPE_OPTIONS } from './widgets/shape/shapeService';
// 符号种类（docs/04-widgets-and-diagrams/symbols-and-network.md——工具坞二级菜单与 ActionBar 同源；类型
// 单源在生成文件，SymbolKind 经 widgets/symbol 路径导出）
export {
  SYMBOL_OPTIONS,
  BPMN_SYMBOL_OPTIONS,
  isBpmnSymbolKind,
} from './widgets/symbol/symbolService';
export type { SymbolKind } from './widgets/symbol/symbolGlyphs.generated';
// 时序图图元种类（docs/04-widgets-and-diagrams/sequence-diagram.md——工具坞二级菜单单源；种类记忆经
// setDefaultToolOption('sequence','kind',id) 通道）
export {
  SEQUENCE_ELEMENT_OPTIONS,
  SEQUENCE_ELEMENT_KINDS,
  SEQUENCE_MESSAGE_OPTIONS,
  SEQUENCE_FRAGMENT_OPTIONS,
} from './widgets/sequence/sequenceOptions';
export type { SequenceKind } from './widgets/sequence/sequenceOptions';
// UML / ER 工具种类（docs/04-widgets-and-diagrams/uml-class-and-er.md——工具坞二级菜单单源）
export {
  UML_ELEMENT_OPTIONS,
  UML_RELATION_OPTIONS,
  ER_RELATION_OPTIONS,
  UML_KINDS,
} from './widgets/uml/umlOptions';
export type { UmlKind } from './widgets/uml/umlOptions';
// BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md——工具坞二级菜单单源 + 可选校验纯函数）
export {
  BPMN_EVENT_GATEWAY_OPTIONS,
  BPMN_ACTIVITY_POOL_OPTIONS,
  BPMN_FLOW_OPTIONS,
  BPMN_VALIDATE_OPTIONS,
  BPMN_KINDS,
} from './widgets/bpmn/bpmnOptions';
export type { BpmnKind } from './widgets/bpmn/bpmnOptions';
export { validateBpmnDiagram } from './widgets/bpmn/bpmnValidate';
export type {
  BpmnRuleId,
  IBpmnValidationIssue,
  IBpmnValidationPayload,
  IBpmnWidgetSnapshot,
} from './widgets/bpmn/bpmnValidate';
// 工具默认参数选项单源（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节——工具坞二级菜单与 ActionBar 同源）
export { LINE_TYPE_OPTIONS, LINE_WIDTH_OPTIONS } from './widgets/line/lineService';
export { PEN_COLOR_OPTIONS, PEN_WIDTH_OPTIONS } from './widgets/pen/penService';
export { STICKY_COLOR_OPTIONS } from './widgets/sticky/stickyVm';
export { FONT_SIZE_OPTIONS } from './widgets/text/textVm';
export { ERASER_SIZE_OPTIONS } from './widgets/eraser/eraserService';

export { BRANCH_COLORS, branchColorAt } from './widgets/tree/model/treeMapModel';
export { TREE_ORIENTATION_OPTIONS } from './widgets/tree/kinds/mind';
export { TREE_KIND_OPTIONS } from './widgets/tree/registry';
export type { ITreeAddButtonsState } from './types';
export type { IMindNodeSpec } from './widgets/tree/model/treeMapModel';
export { layoutMindTree } from './widgets/tree/layout/mindHorizontal';
export type { ILayoutNode, ILayoutResult } from './widgets/tree/layout/mindHorizontal';
export {
  MIND_ROOT_STYLE,
  MIND_NODE_STYLE,
  MIND_COLORS,
  NODE_MAX_WIDTH,
} from './widgets/tree/vm/treeNodeVm';

// 宿主铬件标记（docs/05-ui-and-platform/typography-and-a11y.md）：快捷键闸门按焦点作用域静默；
// 打标方（@spinth/react 消费者）与 isInteractiveUiTarget 选择器共用单源
export { DEFAULT_SHORTCUTS, UI_CHROME_ATTR, isEditableTarget } from './platform/keyboard/shortcuts';
export type { IShortcutDef } from './platform/keyboard/shortcuts';

/**
 * 宿主公共面 = 生命周期 + 输出流 + 查询 + 命令——由 boardPublicApi.ts 的
 * `BOARD_PUBLIC_MEMBERS` allowlist 显式列举（新增公开成员必须手动加表，
 * 未归类成员令 typecheck 红，分类编译锁见彼处三条 `_BoardKeys*`）。
 * 类型与运行时同源收窄：createBoard() 返回该 allowlist 的冻结投影，
 * internal 服务字段不可枚举、不可读、不可调用（docs/01-architecture/overview.md）；
 * DEV 调试入口经 @spinth/core/dev 子路径，不在此面。
 */
export type { BoardPublicApi, BoardPublicMember } from './board/api/boardPublicApi';
export { BOARD_PUBLIC_MEMBERS } from './board/api/boardPublicApi';

// 产品身份常量单一源在 version.ts（docs/02-data-and-storage/project-file.md：项目文件模块需要版本号，
// 从 index.ts import 会成环）——此处仅 re-export，公共面不变
export { SPINTH_NAME, SPINTH_VERSION, CURRENT_PHASE, type Phase } from './version';

// 本地画布管理器（origin 级工具，不进 BoardPublicApi）：枚举/删除持久化文档库
export { listPersistedDocIds, deletePersistedDoc } from './platform/dataEngine/dbMaintenance';
