/**
 * 空闲期后台预取核心交互分包：在首屏画布同步就绪后按需调用，
 * 不进入首屏主包体积预算，同时保证断网离线或版本发版后常用面板可正常展开。
 */
export function prefetchOverlays(): void {
  const loaders = [
    () => import('./actionBar/ActionBar'),
    () => import('./menus/ContextMenuPanel'),
    () => import('./radialMenu/RadialMenu'),
    () => import('./library/DiagramLibraryPanel'),
    () => import('./menus/ZoomMenu'),
    () => import('./minimap/Minimap'),
    () => import('./feedback/ShortcutHelpModal'),
    () => import('../project/ProjectMenuPanel'),
    () => import('../storage/StoragePanel'),
    () => import('../boards/BoardsDrawer'),
  ];
  for (const load of loaders) void load().catch(() => {});
}
