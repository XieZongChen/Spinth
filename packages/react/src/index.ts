/**
 * @spinth/react — spinth SDK 的 React 胶水层（docs/05-ui-and-platform/ui-layer.md）。
 * 只读镜像（spinthStore）+ 命令（spinthCommands）+ 可访问性 Hook + DOM UI 组件。
 * 宿主级非 UI 能力（文档维护、多标签锁、存储格式化与契约/错误类型）由 `@spinth/core/host` 提供。
 */

import { lazyUi } from './components/lazyUi';

export { useSpinthStore, type SpinthUiState } from './store/spinthStore';
export { spinthCommands, bindBoard, unbindBoard } from './store/commands';
export { connectBoard } from './store/bridge';

// 可访问性公共面（docs/05-ui-and-platform/typography-and-a11y.md）
export { useRovingFocus, type IUseRovingFocusOptions } from './a11y/useRovingFocus';
export { useDismissible, type IUseDismissibleOptions } from './a11y/useDismissible';
export { useFocusTrap } from './a11y/useFocusTrap';
export { UI_MODAL_ATTR, isHostUiModalOpen } from './a11y/uiModal';

// DOM UI 组件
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
