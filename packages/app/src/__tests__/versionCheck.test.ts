// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkForUpdate,
  INITIAL_CHECK_DELAY_MS,
  MIN_CHECK_INTERVAL_MS,
  parseVersionManifest,
  POLL_INTERVAL_MS,
  startVersionWatcher,
} from '../notices/versionCheck';

const response = (body: unknown, ok = true): Response =>
  ({ ok, json: async () => body }) as unknown as Response;

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('parseVersionManifest', () => {
  it('合法对象返回 trim 后的 buildId，非法输入静默 null', () => {
    expect(parseVersionManifest({ buildId: ' abc ' })).toBe('abc');
    expect(parseVersionManifest({ buildId: '   ' })).toBeNull();
    expect(parseVersionManifest({})).toBeNull();
    expect(parseVersionManifest({ buildId: 42 })).toBeNull();
    expect(parseVersionManifest(null)).toBeNull();
    expect(parseVersionManifest('abc')).toBeNull();
  });
});

describe('checkForUpdate', () => {
  afterEach(() => vi.restoreAllMocks());

  it('同版本 / 空当前 buildId 返回 null；新版本返回 remoteBuildId', async () => {
    const fetchImpl = vi.fn(async () => response({ buildId: 'same' }));
    expect(
      await checkForUpdate({ currentBuildId: 'same', url: '/version.json', fetchImpl }),
    ).toBeNull();
    expect(fetchImpl).toHaveBeenCalledWith('/version.json', { cache: 'no-store' });
    expect(
      await checkForUpdate({ currentBuildId: '', url: '/version.json', fetchImpl }),
    ).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const fresh = vi.fn(async () => response({ buildId: 'new' }));
    expect(
      await checkForUpdate({ currentBuildId: 'old', url: '/version.json', fetchImpl: fresh }),
    ).toBe('new');
  });

  it('离线、网络异常、500、坏 JSON 全部静默返回 null 且不打 console.error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const offline = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const fetchImpl = vi.fn(async () => response({ buildId: 'new' }));
    expect(await checkForUpdate({ currentBuildId: 'old', url: '/v', fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    offline.mockRestore();

    const failing = [
      vi.fn(async () => {
        throw new Error('offline');
      }),
      vi.fn(async () => response({ buildId: 'new' }, false)),
      vi.fn(async () => response('bad')),
      vi.fn(async () => {
        throw new SyntaxError('bad json');
      }),
    ];
    for (const fetch of failing) {
      expect(
        await checkForUpdate({ currentBuildId: 'old', url: '/v', fetchImpl: fetch }),
      ).toBeNull();
    }
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe('startVersionWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('首次延迟 30s 检查一次，stop 后移除监听和全部定时器', async () => {
    const fetchImpl = vi.fn(async () => response({ buildId: 'new' }));
    const onUpdate = vi.fn();
    const stop = startVersionWatcher({
      currentBuildId: 'old',
      url: '/version.json',
      onUpdate,
      fetchImpl,
    });
    await vi.advanceTimersByTimeAsync(INITIAL_CHECK_DELAY_MS - 1);
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith('new');

    stop();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('visibilitychange 恢复可见受 MIN_CHECK_INTERVAL_MS 节流；到期后才再请求', async () => {
    const fetchImpl = vi.fn(async () => response({ buildId: 'new' }));
    const stop = startVersionWatcher({
      currentBuildId: 'old',
      url: '/version.json',
      onUpdate: vi.fn(),
      fetchImpl,
    });
    await vi.advanceTimersByTimeAsync(INITIAL_CHECK_DELAY_MS);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MIN_CHECK_INTERVAL_MS - 1);
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });

  it('页面隐藏时轮询跳过；恢复可见后补检', async () => {
    const fetchImpl = vi.fn(async () => response({ buildId: 'new' }));
    const stop = startVersionWatcher({
      currentBuildId: 'old',
      url: '/version.json',
      onUpdate: vi.fn(),
      fetchImpl,
    });
    await vi.advanceTimersByTimeAsync(INITIAL_CHECK_DELAY_MS);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });
});
