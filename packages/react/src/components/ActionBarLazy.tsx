import { lazy, Suspense } from 'react';

/** 选中浮动操作栏按需加载：ActionBar + Popover 控件只在有选区时出现，
 *  独立 chunk 守住首屏预算（docs/05-ui-and-platform/ui-layer.md）。 */
const Impl = lazy(() => import('./ActionBar').then((m) => ({ default: m.ActionBar })));

export function ActionBar() {
  return (
    <Suspense fallback={null}>
      <Impl />
    </Suspense>
  );
}
