import { lazy, Suspense, type ComponentType } from 'react';
import { OverlayErrorBoundary } from './feedback/OverlayErrorBoundary';

/** 懒加载工厂：loader 用静态字符串 import，Vite 才能稳定拆出独立 chunk；
 *  fallback=null 保持首屏零占位，并由局部 OverlayErrorBoundary 隔离离线/发版分包异常。 */
export function lazyUi(loader: () => Promise<{ default: ComponentType }>): ComponentType {
  const Impl = lazy(loader);
  return function LazyUi() {
    return (
      <OverlayErrorBoundary>
        <Suspense fallback={null}>
          <Impl />
        </Suspense>
      </OverlayErrorBoundary>
    );
  };
}
