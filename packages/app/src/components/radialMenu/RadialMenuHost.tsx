import { lazy, Suspense, useCallback, useRef } from 'react';
import type { RadialCategoryId } from './radialMenuData';
import { useRadialMenuTrigger } from './useRadialMenuTrigger';

const LazyRadialMenu = lazy(() => import('./RadialMenu').then((m) => ({ default: m.RadialMenu })));

/**
 * 轻量常驻触发壳：首屏只挂载按键/左键捕获门控，首次唤起时按需懒加载轮盘本体与分环数据，
 * 守住首屏 JS gzip 预算。
 */
export function RadialMenuHost() {
  const { session, close } = useRadialMenuTrigger();
  const lastCategoryRef = useRef<RadialCategoryId | null>(null);

  const rememberCategory = useCallback((id: RadialCategoryId) => {
    lastCategoryRef.current = id;
  }, []);

  if (!session) return null;
  return (
    <Suspense fallback={null}>
      <LazyRadialMenu
        openX={session.x}
        openY={session.y}
        lastCategoryId={lastCategoryRef.current}
        onRememberCategory={rememberCategory}
        onClose={close}
      />
    </Suspense>
  );
}
