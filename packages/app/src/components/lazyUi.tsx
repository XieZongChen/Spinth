import { lazy, Suspense, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { getOverlayErrorEpoch } from './feedback/ErrorBoundary';
import { OverlayErrorBoundary } from './feedback/OverlayErrorBoundary';

/**
 * 可自愈懒加载工厂：动态 import 失败时记录当前浮层异常代际；
 * 仅在 OverlayErrorBoundary 捕获异常推进代际后的下一次挂载时重建 lazy 实例，
 * 避免 React 并发重试阶段死循环，同时保证断网恢复后重新打开即可重试加载。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 对齐 React.lazy<T extends ComponentType<any>>，保留业务组件 props 类型推导
export function lazyRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
): ComponentType<ComponentProps<T>> {
  let failedAtEpoch = -1;
  const createLazy = () =>
    lazy(() =>
      loader().catch((err: unknown) => {
        failedAtEpoch = getOverlayErrorEpoch();
        throw err;
      }),
    );
  let LazyImpl = createLazy();

  return function LazyRetry(props: ComponentProps<T>): ReactNode {
    if (failedAtEpoch !== -1 && getOverlayErrorEpoch() > failedAtEpoch) {
      failedAtEpoch = -1;
      LazyImpl = createLazy();
    }
    const Comp = LazyImpl;
    return <Comp {...props} />;
  };
}

/** 懒加载工厂：loader 用静态字符串 import，Vite 才能稳定拆出独立 chunk；
 *  fallback=null 保持首屏零占位，并由局部 OverlayErrorBoundary 隔离离线/发版分包异常。 */
export function lazyUi(loader: () => Promise<{ default: ComponentType }>): ComponentType {
  const Impl = lazyRetry(loader);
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
