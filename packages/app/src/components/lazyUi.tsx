import { lazy, Suspense, type ComponentType } from 'react';

/** 懒加载工厂：loader 用静态字符串 import，Vite 才能稳定拆出独立 chunk；
 *  fallback=null 保持首屏零占位（既有五个 *Lazy 包装的共同语义）。 */
export function lazyUi(loader: () => Promise<{ default: ComponentType }>): ComponentType {
  const Impl = lazy(loader);
  return function LazyUi() {
    return (
      <Suspense fallback={null}>
        <Impl />
      </Suspense>
    );
  };
}
