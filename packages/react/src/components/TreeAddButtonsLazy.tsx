import { lazy, Suspense } from 'react';

/** 树焦点 ＋ 按钮按需加载：仅树形图焦点出现，不进入首屏 chunk。 */
const Impl = lazy(() => import('./TreeAddButtons').then((m) => ({ default: m.TreeAddButtons })));

export function TreeAddButtons() {
  return (
    <Suspense fallback={null}>
      <Impl />
    </Suspense>
  );
}
