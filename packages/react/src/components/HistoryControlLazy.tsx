import { lazy, Suspense } from 'react';

/** 撤销/重做岛按需加载：壳层首帧不必等待历史控制逻辑。 */
const Impl = lazy(() => import('./HistoryControl').then((m) => ({ default: m.HistoryControl })));

export function HistoryControl() {
  return (
    <Suspense fallback={null}>
      <Impl />
    </Suspense>
  );
}
