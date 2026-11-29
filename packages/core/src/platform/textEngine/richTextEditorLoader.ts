import type { RichTextEditor } from './richTextEditor';

/** 内核类构造器——模块加载完成后才存在 */
export type RichTextEditorCtor = typeof RichTextEditor;

/**
 * 富文本内核加载器（docs/17 §3.1）：`richTextEditor` 模块不在启动图里，运行时
 * 按需加载。TipTap 及其依赖因此拆成独立 chunk，`index.html` 不预加载它。
 */
export interface IRichTextEditorLoader {
  /** 已加载的内核类；未就绪为 null（同步读——`begin` 快路径的判据） */
  readonly loaded: RichTextEditorCtor | null;
  /** 单例 Promise：并发 / 重复调用共用同一次加载；失败清缓存，下次调用重新发起 */
  load(): Promise<RichTextEditorCtor>;
  /** 幂等预取：吞错并记错（预取没有调用方可承接失败） */
  prefetch(): void;
}

type RichTextEditorModule = { RichTextEditor: RichTextEditorCtor };

export class RichTextEditorLoader implements IRichTextEditorLoader {
  private ctor: RichTextEditorCtor | null = null;
  private pending: Promise<RichTextEditorCtor> | null = null;

  // 缺省 = 真实动态 import；单测注入可控 Promise 模拟慢加载 / 失败
  constructor(
    private readonly importModule: () => Promise<RichTextEditorModule> = () =>
      import('./richTextEditor'),
  ) {}

  get loaded(): RichTextEditorCtor | null {
    return this.ctor;
  }

  load(): Promise<RichTextEditorCtor> {
    if (this.ctor) return Promise.resolve(this.ctor);
    if (!this.pending) {
      // 失败即清缓存：下一次 load 重新发起 import。浏览器可能缓存失败的动态
      // import，重试不保证成功——调用方（begin）必须自带失败退出路径
      this.pending = this.importModule().then(
        (mod) => {
          this.ctor = mod.RichTextEditor;
          return this.ctor;
        },
        (err: unknown) => {
          this.pending = null;
          throw err;
        },
      );
    }
    return this.pending;
  }

  prefetch(): void {
    if (this.ctor) return;
    this.load().catch((err: unknown) => {
      console.error('[spinth:editor] 富文本内核预取失败', err);
    });
  }
}

/** 默认加载器：模块级单例——内核类随模块缓存，跨 board 实例复用 */
export const richTextEditorLoader = new RichTextEditorLoader();

export function loadRichTextEditor(): Promise<RichTextEditorCtor> {
  return richTextEditorLoader.load();
}

export function getLoadedRichTextEditor(): RichTextEditorCtor | null {
  return richTextEditorLoader.loaded;
}

export function prefetchRichTextEditor(): void {
  richTextEditorLoader.prefetch();
}

/** idle 调度的超时兜底：主线程持续繁忙时最迟此时执行（与资产维护链同量级） */
const IDLE_TIMEOUT_MS = 3000;

type IdleHost = {
  requestIdleCallback?: (cb: () => void, opts: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * 启动收尾的 idle 预取，返回取消函数。与资产维护链分开调度：维护链受
 * `assetMaintenance` / `editable` 闸门控制（E2E 会关掉它），预取只由宿主按
 * `editable` 决定是否调度。
 */
export function scheduleRichEditorPrefetch(): () => void {
  const host = globalThis as IdleHost;
  const ric = host.requestIdleCallback;
  if (typeof ric === 'function') {
    const id = ric.call(globalThis, () => prefetchRichTextEditor(), {
      timeout: IDLE_TIMEOUT_MS,
    });
    return () => host.cancelIdleCallback?.(id);
  }
  const timer = setTimeout(prefetchRichTextEditor, IDLE_TIMEOUT_MS);
  return () => clearTimeout(timer);
}

/**
 * 启动收尾的调度入口：只读标签不预取（`editable` 缺省 = 可写），返回取消函数。
 * 判定里没有 `assetMaintenance`——预取不是维护链，E2E / 配置关掉维护链不影响它。
 */
export function scheduleRichEditorPrefetchFor(config: { editable?: boolean }): (() => void) | null {
  if (config.editable === false) return null;
  return scheduleRichEditorPrefetch();
}
