/** 轻量版本检测（docs/05-ui-and-platform/ui-layer.md）：不写 Service Worker，仅比对构建指纹。 */

export const INITIAL_CHECK_DELAY_MS = 30_000;
export const MIN_CHECK_INTERVAL_MS = 5 * 60_000;
export const POLL_INTERVAL_MS = 15 * 60_000;

/** 校验远端 version.json：只接受对象里的非空 buildId 字符串（返回 trim 后的值）。 */
export function parseVersionManifest(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const buildId = (raw as { buildId?: unknown }).buildId;
  if (typeof buildId !== 'string') return null;
  const trimmed = buildId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 请求并比较构建指纹：离线、网络失败、非 200、坏数据结构全部静默返回 null。 */
export async function checkForUpdate(opts: {
  currentBuildId: string;
  url: string;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (!opts.currentBuildId) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const res = await (opts.fetchImpl ?? fetch)(opts.url, { cache: 'no-store' });
    if (!res.ok) return null;
    const remoteBuildId = parseVersionManifest(await res.json());
    return remoteBuildId && remoteBuildId !== opts.currentBuildId ? remoteBuildId : null;
  } catch {
    return null;
  }
}

export interface IVersionWatcherOptions {
  currentBuildId: string;
  url: string;
  onUpdate: (remoteBuildId: string) => void;
  fetchImpl?: typeof fetch;
  /** 可注入时钟（节流判定单测用）；缺省 Date.now。 */
  now?: () => number;
}

/** 启动版本 watcher：首次 30s 后、可见性恢复/联网时（5min 节流）及每 15min 可见轮询。 */
export function startVersionWatcher(opts: IVersionWatcherOptions): () => void {
  if (!opts.currentBuildId) return () => {};
  const now = opts.now ?? Date.now;
  let lastCheckedAt = now();
  let inFlight = false;
  let stopped = false;
  let initialTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const check = (): void => {
    if (stopped || inFlight) return;
    inFlight = true;
    lastCheckedAt = now();
    void checkForUpdate({
      currentBuildId: opts.currentBuildId,
      url: opts.url,
      fetchImpl: opts.fetchImpl,
    })
      .then((remoteBuildId) => {
        if (!stopped && remoteBuildId) opts.onUpdate(remoteBuildId);
      })
      .catch(() => {})
      .finally(() => {
        inFlight = false;
      });
  };

  const visible = (): boolean =>
    typeof document === 'undefined' || document.visibilityState !== 'hidden';
  const throttledCheck = (): void => {
    if (stopped || inFlight || !visible()) return;
    if (now() - lastCheckedAt < MIN_CHECK_INTERVAL_MS) return;
    check();
  };
  const onVisibilityChange = (): void => {
    if (visible()) throttledCheck();
  };
  const onOnline = (): void => throttledCheck();

  initialTimer = setTimeout(() => {
    initialTimer = null;
    check();
  }, INITIAL_CHECK_DELAY_MS);
  pollTimer = setInterval(throttledCheck, POLL_INTERVAL_MS);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (typeof window !== 'undefined') window.addEventListener('online', onOnline);
  return () => {
    stopped = true;
    if (initialTimer !== null) clearTimeout(initialTimer);
    if (pollTimer !== null) clearInterval(pollTimer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') window.removeEventListener('online', onOnline);
  };
}
