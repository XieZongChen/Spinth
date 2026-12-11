import { lazy, Suspense } from 'react';

/** 工具幽灵按需加载：仅工具激活时出现，轮廓/图标不进入首屏 chunk。 */
const Impl = lazy(() => import('./ToolGhost').then((m) => ({ default: m.ToolGhost })));

export function ToolGhost() {
  return (
    <Suspense fallback={null}>
      <Impl />
    </Suspense>
  );
}
