import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RichTextEditorLoader,
  richTextEditorLoader,
  scheduleRichEditorPrefetch,
  scheduleRichEditorPrefetchFor,
} from '../../../platform/textEngine/richTextEditorLoader';

/**
 * 富文本内核加载器（docs/03-render-and-interaction/text-and-editing.md）：单例 Promise / 失败可重试 / 预取吞错 /
 * idle 调度。加载器只搬运类引用，用空类替身即可，不需要 TipTap 与 DOM。
 */

/** 内核类的替身 */
class FakeEditor {}

type KernelModule = { RichTextEditor: unknown };

/** 手握 resolve / reject 的导入桩——慢加载与失败都由测试推进 */
function controlledImport() {
  const pending: Array<{ resolve: (m: KernelModule) => void; reject: (e: unknown) => void }> = [];
  const importModule = vi.fn(
    () =>
      new Promise<KernelModule>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  return { importModule, pending };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('RichTextEditorLoader', () => {
  it('单例：并发与重复调用共用一次 import，结果缓存后不再导入', async () => {
    const { importModule, pending } = controlledImport();
    const loader = new RichTextEditorLoader(importModule as never);

    const p1 = loader.load();
    const p2 = loader.load();
    loader.prefetch();
    expect(importModule).toHaveBeenCalledTimes(1);
    expect(loader.loaded).toBeNull();

    pending[0]!.resolve({ RichTextEditor: FakeEditor });
    await expect(p1).resolves.toBe(FakeEditor);
    await expect(p2).resolves.toBe(FakeEditor);
    expect(loader.loaded).toBe(FakeEditor);

    await expect(loader.load()).resolves.toBe(FakeEditor);
    loader.prefetch();
    expect(importModule).toHaveBeenCalledTimes(1);
  });

  it('失败清缓存：下一次 load 重新发起 import 并可成功', async () => {
    const { importModule, pending } = controlledImport();
    const loader = new RichTextEditorLoader(importModule as never);
    const err = new Error('chunk load failed');

    const first = loader.load();
    pending[0]!.reject(err);
    await expect(first).rejects.toBe(err);
    expect(loader.loaded).toBeNull();

    const second = loader.load();
    expect(importModule).toHaveBeenCalledTimes(2);
    pending[1]!.resolve({ RichTextEditor: FakeEditor });
    await expect(second).resolves.toBe(FakeEditor);
  });

  it('prefetch 吞错：记 console.error，不产生未处理拒绝', async () => {
    const { importModule, pending } = controlledImport();
    const loader = new RichTextEditorLoader(importModule as never);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('offline');

    loader.prefetch();
    pending[0]!.reject(err);
    await flush();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('[spinth:editor] 富文本内核预取失败', err);
    expect(loader.loaded).toBeNull();
  });
});

describe('scheduleRichEditorPrefetch', () => {
  it('有 requestIdleCallback：按 idle 调度（带超时），回调触发预取，取消函数撤回', () => {
    let idle: (() => void) | null = null;
    const ric = vi.fn((cb: () => void) => {
      idle = cb;
      return 7;
    });
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', ric);
    vi.stubGlobal('cancelIdleCallback', cancel);
    const prefetch = vi.spyOn(richTextEditorLoader, 'prefetch').mockImplementation(() => {});

    const cancelSchedule = scheduleRichEditorPrefetch();
    expect(ric).toHaveBeenCalledWith(expect.any(Function), { timeout: 3000 });
    expect(prefetch).not.toHaveBeenCalled();

    idle!();
    expect(prefetch).toHaveBeenCalledTimes(1);

    cancelSchedule();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('无 requestIdleCallback：setTimeout 兜底，取消后不再预取', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.useFakeTimers();
    const prefetch = vi.spyOn(richTextEditorLoader, 'prefetch').mockImplementation(() => {});

    scheduleRichEditorPrefetch();
    vi.advanceTimersByTime(2999);
    expect(prefetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(prefetch).toHaveBeenCalledTimes(1);

    const cancelSecond = scheduleRichEditorPrefetch();
    cancelSecond();
    vi.advanceTimersByTime(10_000);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });
});

describe('scheduleRichEditorPrefetchFor（启动收尾入口）', () => {
  function stubIdle() {
    const ric = vi.fn(() => 1);
    vi.stubGlobal('requestIdleCallback', ric);
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    vi.spyOn(richTextEditorLoader, 'prefetch').mockImplementation(() => {});
    return ric;
  }

  it('只读标签不预取：不调度，返回 null', () => {
    const ric = stubIdle();
    expect(scheduleRichEditorPrefetchFor({ editable: false })).toBeNull();
    expect(ric).not.toHaveBeenCalled();
  });

  it('可写标签调度；assetMaintenance 不参与判定（维护链关掉也预取）', () => {
    const ric = stubIdle();
    const config = { editable: true, assetMaintenance: false, docId: 'd' };
    expect(typeof scheduleRichEditorPrefetchFor(config)).toBe('function');
    expect(typeof scheduleRichEditorPrefetchFor({})).toBe('function');
    expect(ric).toHaveBeenCalledTimes(2);
  });
});
