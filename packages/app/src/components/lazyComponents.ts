import { lazyUi } from './lazyUi';

/** 按需懒加载的画布外围 UI 组件（保持首屏 JS 预算，渲染门控后各自独立分包） */
export const Toolbar = lazyUi(() =>
  import('./toolbar/Toolbar').then((m) => ({ default: m.Toolbar })),
);
export const HistoryControl = lazyUi(() =>
  import('./HistoryControl').then((m) => ({ default: m.HistoryControl })),
);
export const ZoomControl = lazyUi(() =>
  import('./menus/ZoomControl').then((m) => ({ default: m.ZoomControl })),
);
export const ContextMenu = lazyUi(() =>
  import('./menus/ContextMenu').then((m) => ({ default: m.ContextMenu })),
);
export const ActionBar = lazyUi(() =>
  import('./actionBar/ActionBar').then((m) => ({ default: m.ActionBar })),
);
export const TreeAddButtons = lazyUi(() =>
  import('./TreeAddButtons').then((m) => ({ default: m.TreeAddButtons })),
);
export const ToolGhost = lazyUi(() =>
  import('./toolbar/ToolGhost').then((m) => ({ default: m.ToolGhost })),
);
export const RadialMenuHost = lazyUi(() =>
  import('./radialMenu/RadialMenuHost').then((m) => ({ default: m.RadialMenuHost })),
);
export const OfflineBar = lazyUi(() =>
  import('./feedback/OfflineBar').then((m) => ({ default: m.OfflineBar })),
);
