import type { ReactNode } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

/** 局部浮层异常边界：复用 ErrorBoundary 隔离离线/发版分包异常，避免击穿卸载画布。 */
export function OverlayErrorBoundary({
  name,
  resetKey,
  onError,
  children,
}: {
  name?: string;
  resetKey?: unknown;
  onError?: () => void;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary variant="overlay" name={name} resetKey={resetKey} onError={onError}>
      {children}
    </ErrorBoundary>
  );
}
