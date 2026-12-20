/**
 * @spinth/react — spinth SDK 的 React 胶水层（docs/05-ui-and-platform/ui-layer.md）。
 * 只读镜像（spinthStore）+ 命令（spinthCommands）+ DOM UI 组件。
 */

import { lazyUi } from './components/lazyUi';

export { useSpinthStore, type SpinthUiState } from './store/spinthStore';
export { spinthCommands, bindBoard, unbindBoard } from './store/commands';
export { connectBoard } from './store/bridge';
// 项目文件公共面（docs/02-data-and-storage/project-file.md——app 壳只消费 @spinth/react，经此转发 core 契约）
export {
  ProjectFileError,
  type ProjectFileErrorCode,
  type IProjectExportOptions,
  type IProjectExportResult,
  type IProjectImportOptions,
  type IProjectImportResult,
  type IProjectWarning,
} from '@spinth/core';
// Mermaid 导入导出公共面（app 壳只消费 @spinth/react，经此转发 core 契约）
export {
  MermaidError,
  type MermaidErrorCode,
  type MermaidDiagramType,
  type MermaidStylePreset,
  type MermaidDirection,
  type MermaidWarningCode,
  type IMermaidWarning,
  type IMermaidImportOptions,
  type IMermaidImportResult,
  type IMermaidPreviewResult,
  type MermaidExportScope,
  type IMermaidExportOptions,
  type IMermaidExportResult,
} from '@spinth/core';
// 存储状态公共面（docs/02-data-and-storage/data-engine.md——app 壳只消费 @spinth/react；格式化单源）
export {
  formatBytes,
  formatPercent,
  type IStorageStatus,
  type StoragePersistence,
  type StoragePressure,
} from '@spinth/core';
// 多标签会话公共面（docs/02-data-and-storage/multi-tab-and-readonly.md——app 壳取标签角色；角色不是 SDK 能力，经此转发）
export {
  INITIAL_TAB_SESSION_STATE,
  TabSessionService,
  createBrowserLockPort,
  type ITabSessionState,
} from '@spinth/core';
// 可访问性公共面（docs/05-ui-and-platform/typography-and-a11y.md）：
// useRovingFocus 供 app 包菜单（ProjectMenu）与仓内五消费者共用（W1）
export { useRovingFocus, type IUseRovingFocusOptions } from './a11y/useRovingFocus';
export { useDismissible, type IUseDismissibleOptions } from './a11y/useDismissible';
export { useFocusTrap } from './a11y/useFocusTrap';
// 宿主浮层标记（§13.5-1）：App 注入 config.isUiModalOpen，面板根节点打标记
export { UI_MODAL_ATTR, isHostUiModalOpen } from './a11y/uiModal';
export { deletePersistedDoc, listPersistedDocIds } from '@spinth/core';
export type { TemplateId } from '@spinth/core';
// 宿主铬件标记（§13.5-10）：焦点落在标记子树内时快捷键闸门静默（经 core 转发单源）
export { UI_CHROME_ATTR } from '@spinth/core';
export { Board } from './components/Board';
export { Toolbar } from './components/toolbar/Toolbar';
export const HistoryControl = lazyUi(() =>
  import('./components/HistoryControl').then((m) => ({ default: m.HistoryControl })),
);
export { ToolFlyout } from './components/toolbar/ToolFlyout';
export const ZoomControl = lazyUi(() =>
  import('./components/menus/ZoomControl').then((m) => ({ default: m.ZoomControl })),
);
export const ContextMenu = lazyUi(() =>
  import('./components/menus/ContextMenu').then((m) => ({ default: m.ContextMenu })),
);
export const ActionBar = lazyUi(() =>
  import('./components/actionBar/ActionBar').then((m) => ({ default: m.ActionBar })),
);
export const TreeAddButtons = lazyUi(() =>
  import('./components/TreeAddButtons').then((m) => ({ default: m.TreeAddButtons })),
);
export const ToolGhost = lazyUi(() =>
  import('./components/toolbar/ToolGhost').then((m) => ({ default: m.ToolGhost })),
);
export const OfflineBar = lazyUi(() =>
  import('./components/feedback/OfflineBar').then((m) => ({ default: m.OfflineBar })),
);
export { ErrorBoundary } from './components/feedback/ErrorBoundary';
export { ErrorState, type IErrorStateProps } from './components/feedback/ErrorState';
export { Announcer } from './components/feedback/Announcer';
export { Icon, type IconName, type IconProps } from './components/Icon';
export { Tooltip } from './components/feedback/Tooltip';
