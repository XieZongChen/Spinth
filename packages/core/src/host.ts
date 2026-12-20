/**
 * `@spinth/core/host` 子路径入口（docs/01-architecture/conventions.md）：
 * 面向应用壳的宿主级非 UI 能力（本地文档维护、多标签会话锁、存储格式化、
 * 项目文件与 Mermaid 契约/错误类型、模板 ID、铬件属性名）。
 * 不依赖渲染引擎或 BoardSDK 组合根，@spinth/app 可直接消费，避免 @spinth/react 充当非 UI 代理层。
 */

export { ProjectFileError } from './platform/projectFile/projectFileError';
export type {
  ProjectFileErrorCode,
  IProjectFileErrorDetails,
} from './platform/projectFile/projectFileError';
export type {
  IProjectExportOptions,
  IProjectExportResult,
  IProjectImportOptions,
  IProjectImportResult,
  IProjectWarning,
} from './types';

export { MermaidError } from './mermaid/mermaidError';
export type { MermaidErrorCode, IMermaidErrorDetails } from './mermaid/mermaidError';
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
} from './types';

export { formatBytes, formatPercent } from './platform/storage/storageMath';
export type { IStorageStatus, StoragePersistence, StoragePressure } from './types';

export { TabSessionService } from './platform/tabSession/tabSessionService';
export { createBrowserLockPort } from './platform/tabSession/browserLockPort';
export { INITIAL_TAB_SESSION_STATE } from './types';
export type { ITabSessionState } from './types';

export { deletePersistedDoc, listPersistedDocIds } from './platform/dataEngine/dbMaintenance';
export { UI_CHROME_ATTR } from './platform/keyboard/shortcuts';
export type { TemplateId } from './types';
