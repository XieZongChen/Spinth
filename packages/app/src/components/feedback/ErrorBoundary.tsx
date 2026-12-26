import { Component, type ErrorInfo, type ReactNode } from 'react';
import { announce } from '../../a11y/announcement';
import { ErrorState } from './ErrorState';

let overlayErrorEpoch = 0;

/** 供 lazyRetry 读取当前浮层异常代际，仅在异常已被边界捕获后允许下一次挂载重建 lazy 实例。 */
export function getOverlayErrorEpoch(): number {
  return overlayErrorEpoch;
}

/**
 * 渲染期异常兜底，避免运行期异常导致白屏无提示。
 * class 组件是 React 唯一的 error boundary 形态（官方口径）。
 * variant='overlay' 用于外围懒加载浮层局部隔离，仅安全收起故障浮层并播报提示，不卸载画布。
 */
interface IErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<
  {
    children: ReactNode;
    variant?: 'page' | 'overlay';
    name?: string;
    resetKey?: unknown;
    onError?: () => void;
  },
  IErrorBoundaryState
> {
  override state: IErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): IErrorBoundaryState {
    return { error };
  }

  override componentDidUpdate(prevProps: { resetKey?: unknown }): void {
    if (
      this.props.variant === 'overlay' &&
      this.state.error !== null &&
      Boolean(this.props.resetKey) &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ error: null });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (this.props.variant === 'overlay') {
      overlayErrorEpoch += 1;
      console.warn('[spinth] overlay error', this.props.name ?? '', error);
      announce(this.props.name ? `${this.props.name}加载失败` : '浮层加载失败');
      this.props.onError?.();
      return;
    }
    console.error('[spinth] 渲染异常（ErrorBoundary 捕获）', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      if (this.props.variant === 'overlay') return null;
      return (
        <div className="h-dvh w-full bg-canvas">
          <ErrorState
            kind="render"
            title="页面出现异常"
            detail={String(this.state.error.message ?? this.state.error)}
            actionLabel="重新加载"
            onAction={() => window.location.reload()}
          />
        </div>
      );
    }
    return this.props.children;
  }
}
