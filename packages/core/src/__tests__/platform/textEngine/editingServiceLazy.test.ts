// @vitest-environment jsdom——空文本判定走 htmlToPlainText（DOMParser）；替身编辑器不碰 DOM
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditingService } from '../../../platform/textEngine/editingService';
import { RichTextEditorLoader } from '../../../platform/textEngine/richTextEditorLoader';
import type { RichTextEditorCtor } from '../../../platform/textEngine/richTextEditorLoader';
import type { IEditSessionDescriptor } from '../../../types';

/**
 * html 内核待装载路径（docs/03-render-and-interaction/text-and-editing.md）：注入可控加载器 + 记录式编辑器替身，
 * 驱动「begin 时内核未就绪」的窗口——会话立即可见、attach 延后且按会话代次
 * 校验、期间退出 / 抢占 / dispose 安全、加载失败退出会话。替身不碰 DOM；用 jsdom
 * 只为 htmlToPlainText 的 DOMParser（node 环境它原样返回 HTML，判不出空文本）。
 * 不加载 TipTap。
 */

const calls: string[] = [];

/** 记录式编辑器替身：只记构造次数与 attach / move / detach */
class FakeEditor {
  static built = 0;
  constructor() {
    FakeEditor.built++;
  }
  attachAndRemember(..._args: unknown[]) {
    calls.push('attach');
  }
  move(..._args: unknown[]) {
    calls.push('move');
  }
  detach() {
    calls.push('detach');
  }
  /** dispose → exitActive 会读编辑器现值判空 */
  getHTML() {
    return '<p>hello</p>';
  }
  getFormatState() {
    return { bold: false, italic: false, underline: false, strike: false, bulletList: false };
  }
  /** 真 RichTextEditor 继承 Disposable——服务 dispose 时经 dispose() 回收 */
  dispose() {
    calls.push('editor-dispose');
  }
  get layoutSize() {
    return { width: 120, height: 20 };
  }
}
const FakeCtor = FakeEditor as unknown as RichTextEditorCtor;

type KernelModule = { RichTextEditor: RichTextEditorCtor };
type Deferred = { resolve: (m: KernelModule) => void; reject: (e: unknown) => void };

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function makeHarness() {
  calls.length = 0;
  FakeEditor.built = 0;
  const deferred: Deferred[] = [];
  const importModule = vi.fn(
    () =>
      new Promise<KernelModule>((resolve, reject) => {
        deferred.push({ resolve, reject });
      }),
  );
  const loader = new RichTextEditorLoader(importModule as never);
  const selected$ = new BehaviorSubject<string[]>([]);
  const cursorMode$ = new BehaviorSubject<string>('cursor');
  const engine = {
    removeByIds: vi.fn(),
    // 目标存在性校验（R1）：默认所有 widget id 都存在；缺模型用例单独覆盖
    getModelById: vi.fn((id: string) => ({ id })),
  };
  const selector = { setSelected: vi.fn(), selected$ };
  const history = { undo: vi.fn(), redo: vi.fn(), stopCapturing: vi.fn() };
  const svc = new EditingService(
    { cursorMode$ } as never,
    engine as never,
    selector as never,
    history as never,
    loader,
  );
  const desc = (over: Partial<IEditSessionDescriptor> = {}): IEditSessionDescriptor => ({
    widgetId: 'w1',
    kernel: 'html',
    getRect: () => ({ x: 0, y: 0, width: 100, height: 40 }),
    getContent: () => '<p>hello</p>',
    style: { fontSize: 16, color: '#333333', lineHeight: 1.5 },
    onCommit: vi.fn(),
    emptyTextPolicy: 'keep',
    ...over,
  });
  return {
    svc,
    loader,
    importModule,
    engine,
    selector,
    selected$,
    cursorMode$,
    desc,
    settle: () => deferred.shift()!.resolve({ RichTextEditor: FakeCtor }),
    fail: (e: unknown) => deferred.shift()!.reject(e),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EditingService html 内核待装载（docs/03-render-and-interaction/text-and-editing.md）', () => {
  it('未加载：begin 立即登记会话（身份 / onEnter / session$），加载完成后才 attach', async () => {
    const h = makeHarness();
    const events: string[] = [];
    const onEnter = vi.fn();
    const onFrameChange = vi.fn();
    const onExit = vi.fn();
    h.svc.session$.subscribe(() => events.push('session'));

    h.svc.begin(h.desc({ onEnter, onFrameChange, onExit }));
    expect(h.importModule).toHaveBeenCalledTimes(1);
    expect(h.svc.editingWidgetId).toBe('w1');
    expect(h.svc.activeKernel).toBe('html');
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['session']);
    expect(FakeEditor.built).toBe(0);
    expect(calls).toEqual([]);

    h.settle();
    await flush();
    expect(FakeEditor.built).toBe(1);
    expect(calls).toEqual(['attach', 'move']);
    expect(onFrameChange).toHaveBeenCalledWith({ width: 120, height: 20 });
    expect(onExit).not.toHaveBeenCalled();
    h.svc.dispose();
  });

  it('已加载：begin 同步 attach，不待任何微任务（快路径回归锁）', async () => {
    const h = makeHarness();
    const loading = h.loader.load();
    h.settle();
    await loading;
    expect(h.loader.loaded).toBe(FakeCtor);

    h.svc.begin(h.desc());
    expect(calls).toEqual(['attach', 'move']);
    h.svc.exitActive();
    expect(calls).toEqual(['attach', 'move', 'detach']);
    h.svc.dispose();
  });

  it('待装载期 exitActive：不 attach、不抛错，空文本判定读 getContent 现值', async () => {
    const h = makeHarness();
    const onExit = vi.fn();
    h.svc.begin(h.desc({ onExit }));
    h.svc.exitActive();
    expect(h.svc.editingWidgetId).toBeNull();
    expect(h.svc.activeKernel).toBeNull();
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(false, { discarded: false });

    h.settle();
    await flush();
    expect(calls).toEqual([]);
    expect(FakeEditor.built).toBe(0);
    h.svc.dispose();
  });

  it('待装载期空文本 + delete-widget：退出照常删件并清选区；keep 不删', async () => {
    const h = makeHarness();
    h.svc.begin(h.desc({ getContent: () => '<p></p>', emptyTextPolicy: 'delete-widget' }));
    h.svc.exitActive();
    expect(h.engine.removeByIds).toHaveBeenCalledWith(['w1']);
    expect(h.selector.setSelected).toHaveBeenCalledWith([]);

    h.svc.begin(h.desc({ getContent: () => '<p></p>', emptyTextPolicy: 'keep' }));
    h.svc.exitActive();
    expect(h.engine.removeByIds).toHaveBeenCalledTimes(1);

    h.settle();
    await flush();
    expect(calls).toEqual([]);
    h.svc.dispose();
  });

  it('待装载期抢占到另一控件：旧会话走完整退出，加载后只有新会话 attach', async () => {
    const h = makeHarness();
    const exitA = vi.fn();
    const frameB = vi.fn();
    h.svc.begin(h.desc({ widgetId: 'a', onExit: exitA }));
    h.svc.begin(h.desc({ widgetId: 'b', onFrameChange: frameB }));
    expect(exitA).toHaveBeenCalledTimes(1);
    expect(h.svc.editingWidgetId).toBe('b');
    expect(h.importModule).toHaveBeenCalledTimes(1); // 同一次在途加载

    h.settle();
    await flush();
    expect(calls).toEqual(['attach', 'move']);
    expect(frameB).toHaveBeenCalledTimes(1);
    h.svc.dispose();
  });

  it('同目标重入（待装载）：旧续体作废，只以新描述符 attach 一次', async () => {
    const h = makeHarness();
    const frameA = vi.fn();
    const frameB = vi.fn();
    h.svc.begin(h.desc({ onFrameChange: frameA }));
    h.svc.begin(h.desc({ onFrameChange: frameB }));

    h.settle();
    await flush();
    expect(calls).toEqual(['attach', 'move']);
    expect(frameA).not.toHaveBeenCalled();
    expect(frameB).toHaveBeenCalledTimes(1);
    h.svc.dispose();
  });

  it('同一描述符对象退出后重进：旧续体作废，只 attach 一次（会话代次判据）', async () => {
    const h = makeHarness();
    const shared = h.desc();
    h.svc.begin(shared);
    h.svc.exitActive();
    h.svc.begin(shared); // 对象身份与旧续体相同——只有代次能区分

    h.settle();
    await flush();
    expect(calls).toEqual(['attach', 'move']);
    expect(h.svc.editingWidgetId).toBe('w1');
    h.svc.dispose();
  });

  it('待装载期 dispose：走统一退出序列（onExit 一次），加载后不 attach', async () => {
    const h = makeHarness();
    const onExit = vi.fn();
    h.svc.begin(h.desc({ onExit }));
    h.svc.dispose();
    expect(onExit).toHaveBeenCalledTimes(1);

    h.settle();
    await flush();
    expect(calls).toEqual([]);
    expect(FakeEditor.built).toBe(0);
  });

  it('加载失败：记错并退出会话；下一次 begin 重新发起加载', async () => {
    const h = makeHarness();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onExit = vi.fn();
    const err = new Error('chunk 404');
    h.svc.begin(h.desc({ onExit }));

    h.fail(err);
    await flush();
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('[spinth:editor] 富文本内核加载失败，退出编辑会话', err);
    expect(h.svc.editingWidgetId).toBeNull();
    expect(onExit).toHaveBeenCalledTimes(1);

    h.svc.begin(h.desc());
    expect(h.importModule).toHaveBeenCalledTimes(2);
    h.settle();
    await flush();
    expect(calls).toEqual(['attach', 'move']);
    h.svc.dispose();
  });

  it('会话已退出后加载才失败：只记错，不重复退出', async () => {
    const h = makeHarness();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onExit = vi.fn();
    h.svc.begin(h.desc({ onExit }));
    h.svc.exitActive();

    h.fail(new Error('late failure'));
    await flush();
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    h.svc.dispose();
  });
});

describe('EditingService 加载窗口输入闸门与 attach 校验（R1）', () => {
  it('richAttachPending 从 begin 到 attach / 失效翻转', async () => {
    const h = makeHarness();
    h.svc.begin(h.desc());
    expect(h.svc.richAttachPending).toBe(true);
    h.settle();
    await flush();
    expect(h.svc.richAttachPending).toBe(false);
    h.svc.exitActive();
    expect(h.svc.richAttachPending).toBe(false);
    h.svc.dispose();
  });

  it('目标模型已不存在：不 attach，discard 退出', async () => {
    const h = makeHarness();
    const onExit = vi.fn();
    h.engine.getModelById.mockImplementation((() => undefined) as never);
    h.svc.begin(h.desc({ onExit }));
    h.settle();
    await flush();
    expect(calls).toEqual([]);
    expect(FakeEditor.built).toBe(0);
    expect(onExit).toHaveBeenCalledWith(false, { discarded: true });
    expect(h.svc.editingWidgetId).toBeNull();
    h.svc.dispose();
  });

  it('焦点已移到输入控件：正常退出、不 attach、不抢焦点', async () => {
    const h = makeHarness();
    const onExit = vi.fn();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    try {
      h.svc.begin(h.desc({ onExit }));
      h.settle();
      await flush();
      expect(calls).toEqual([]);
      expect(FakeEditor.built).toBe(0);
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(input);
    } finally {
      input.remove();
      h.svc.dispose();
    }
  });

  it('待装载期点外 pointerdown：立即退出，加载后不 attach', async () => {
    const h = makeHarness();
    const onExit = vi.fn();
    h.svc.begin(h.desc({ onExit }));
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(h.svc.editingWidgetId).toBeNull();
    expect(onExit).toHaveBeenCalledTimes(1);
    h.settle();
    await flush();
    expect(calls).toEqual([]);
    expect(FakeEditor.built).toBe(0);
    h.svc.dispose();
  });
});

describe('EditingService 内核预取订阅（选区 / 工具切换）', () => {
  /** 每次都失败的导入：失败会清缓存，调用次数即可观察每次预取 */
  function rejectingHarness() {
    const h = makeHarness();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.importModule.mockImplementation(() => Promise.reject(new Error('boom')));
    return h;
  }

  it('非空选中、工具切换各触发一次预取；初始发射与清空选区不触发', async () => {
    const h = rejectingHarness();
    h.svc.initialize();
    expect(h.importModule).toHaveBeenCalledTimes(0);

    h.selected$.next(['w1']);
    expect(h.importModule).toHaveBeenCalledTimes(1);
    await flush(); // 失败清缓存是异步的——下一次预取才会重新发起导入
    h.selected$.next([]);
    h.cursorMode$.next('cursor'); // BehaviorSubject 初值 'cursor'——换工具才算
    h.cursorMode$.next('text');
    expect(h.importModule).toHaveBeenCalledTimes(2);
    await flush();
    h.selected$.next(['w1', 'w2']);
    expect(h.importModule).toHaveBeenCalledTimes(3);
    h.svc.dispose();
  });

  it('dispose 后订阅释放：选区再变化不再预取', () => {
    const h = rejectingHarness();
    h.svc.initialize();
    h.svc.dispose();
    h.selected$.next(['w1']);
    h.cursorMode$.next('text');
    expect(h.importModule).toHaveBeenCalledTimes(0);
  });

  it('只读 initialize：不订阅，选区/工具变化零预取', () => {
    const h = rejectingHarness();
    h.svc.initialize({ editable: false });
    h.selected$.next(['w1']);
    h.cursorMode$.next('text');
    expect(h.importModule).toHaveBeenCalledTimes(0);
    h.svc.dispose();
  });
});
