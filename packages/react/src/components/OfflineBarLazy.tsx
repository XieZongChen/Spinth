import { lazy, Suspense } from 'react';

/** 断网提示条按需加载：仅在物理断网时进入 render。 */
const Impl = lazy(() => import('./OfflineBar').then((m) => ({ default: m.OfflineBar })));

export function OfflineBar() {
  return (
    <Suspense fallback={null}>
      <Impl />
    </Suspense>
  );
}
