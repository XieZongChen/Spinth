import { useEffect, useRef, useState } from 'react';

/** App watcher 与提示共用同一个惰性 chunk（首屏预算）。 */
export { startVersionWatcher } from './versionCheck';

export interface IUpdateNoticeProps {
  remoteBuildId: string;
  persistState: 'saved' | 'saving' | 'failed';
  onDismiss: (buildId: string) => void;
  onReload?: () => void;
}

/** 新版本轻提示（docs/05-ui-and-platform/ui-layer.md）：保存中先等落盘，超时兜底刷新。 */
export function UpdateNotice({
  remoteBuildId,
  persistState,
  onDismiss,
  onReload,
}: IUpdateNoticeProps) {
  const [waiting, setWaiting] = useState(false);
  const reloadRef = useRef(onReload);
  reloadRef.current = onReload;
  const doReload = (): void => {
    if (reloadRef.current) reloadRef.current();
    else window.location.reload();
  };

  useEffect(() => {
    if (!waiting) return;
    if (persistState !== 'saving') {
      setWaiting(false);
      doReload();
      return;
    }
    const timer = window.setTimeout(() => {
      setWaiting(false);
      doReload();
    }, 2000);
    return () => window.clearTimeout(timer);
    // doReload 经 ref 读取最新 onReload；只在等待态或保存态变化时重排 timer
  }, [waiting, persistState]);

  const clickReload = (): void => {
    if (persistState === 'saving') setWaiting(true);
    else doReload();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-spinth-update-notice=""
      className="fixed left-1/2 top-[4.375rem] z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-full border border-edge bg-surface px-3.5 py-1.5 text-xs text-ink shadow-pop pop-fade-in max-[760px]:top-[4.125rem]"
    >
      <span>发现新版本</span>
      <button
        type="button"
        disabled={waiting}
        onClick={clickReload}
        className="rounded-full bg-accent-fill px-2.5 py-1 text-xs font-semibold text-on-accent transition duration-100 hover:bg-accent-fill-hover active:scale-95 disabled:opacity-60"
      >
        {waiting ? '正在保存…' : '立即刷新'}
      </button>
      <button
        type="button"
        onClick={() => onDismiss(remoteBuildId)}
        className="rounded-full px-2 py-1 text-xs font-semibold text-ink-2 transition-colors hover:bg-surface-glass-hover hover:text-ink"
      >
        稍后
      </button>
    </div>
  );
}

export default UpdateNotice;
