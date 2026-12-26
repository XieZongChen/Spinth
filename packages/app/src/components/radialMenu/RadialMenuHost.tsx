import { Suspense, useCallback, useEffect, useRef } from 'react';
import { useSpinthStore } from '../../store/spinthStore';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { lazyRetry } from '../lazyUi';
import type { RadialCategoryId } from './radialMenuData';
import { useRadialMenuTrigger } from './useRadialMenuTrigger';

const LazyRadialMenu = lazyRetry(() =>
  import('./RadialMenu').then((m) => ({ default: m.RadialMenu })),
);

/**
 * 轻量触发壳：随 lazyComponents 按需挂载单键 W 门控，首次唤起时再懒加载轮盘本体与分环数据，
 * 并在画布同步后空闲预取核心交互浮层分包，守住首屏 JS gzip 预算。
 */
export function RadialMenuHost() {
  const { session, close } = useRadialMenuTrigger();
  const docState = useSpinthStore((s) => s.docState);
  const lastCategoryRef = useRef<RadialCategoryId | null>(null);

  useEffect(() => {
    if (docState !== 'synced') return;
    const timer = window.setTimeout(() => {
      void import('../prefetchOverlays').then((m) => m.prefetchOverlays()).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [docState]);

  const rememberCategory = useCallback((id: RadialCategoryId) => {
    lastCategoryRef.current = id;
  }, []);

  if (!session) return null;
  return (
    <OverlayErrorBoundary name="组件轮盘" onError={close}>
      <Suspense fallback={null}>
        <LazyRadialMenu
          openX={session.x}
          openY={session.y}
          lastCategoryId={lastCategoryRef.current}
          onRememberCategory={rememberCategory}
          onClose={close}
        />
      </Suspense>
    </OverlayErrorBoundary>
  );
}
