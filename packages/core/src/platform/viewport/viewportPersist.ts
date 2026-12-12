import { skip, type Subscription } from 'rxjs';
import type { IDataEngineService, IViewportService, IVmEngineService } from '../../types';
import { findLargestContentBounds, hasVisibleContent } from './viewportContentFocus';
import { MAX_SCALE, MIN_SCALE } from './viewportZoom';

export const VIEWPORT_STORAGE_PREFIX = 'spinth:vp:';
const SAVE_DEBOUNCE_MS = 120;

/** 最小 storage 面（localStorage 子集；测试注入内存实现） */
export type IViewportStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ISavedViewport {
  /** 视口中心世界坐标 X */
  cx: number;
  /** 视口中心世界坐标 Y */
  cy: number;
  /** 缩放倍率（已钳制到 MIN_SCALE..MAX_SCALE） */
  scale: number;
}

export interface IViewportPersistWindow {
  addEventListener(type: 'pagehide', listener: () => void): void;
  removeEventListener(type: 'pagehide', listener: () => void): void;
}

function keyOf(docId: string): string {
  return VIEWPORT_STORAGE_PREFIX + docId;
}

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function readSavedViewport(
  storage: IViewportStorage | null,
  docId: string,
): ISavedViewport | null {
  if (!storage || !docId) return null;
  try {
    const raw = storage.getItem(keyOf(docId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ISavedViewport> | null;
    if (
      !parsed ||
      typeof parsed.cx !== 'number' ||
      !Number.isFinite(parsed.cx) ||
      typeof parsed.cy !== 'number' ||
      !Number.isFinite(parsed.cy) ||
      typeof parsed.scale !== 'number' ||
      !Number.isFinite(parsed.scale) ||
      parsed.scale <= 0
    ) {
      return null;
    }
    return { cx: parsed.cx, cy: parsed.cy, scale: clampScale(parsed.scale) };
  } catch {
    return null;
  }
}

export function writeSavedViewport(
  storage: IViewportStorage | null,
  docId: string,
  vp: ISavedViewport,
): void {
  if (!storage || !docId) return;
  try {
    storage.setItem(
      keyOf(docId),
      JSON.stringify({
        cx: round(vp.cx, 2),
        cy: round(vp.cy, 2),
        scale: round(clampScale(vp.scale), 4),
      }),
    );
  } catch {
    // 隐私模式/配额满：降级为仅本会话有效
  }
}

export function clearSavedViewport(storage: IViewportStorage | null, docId: string): void {
  if (!storage || !docId) return;
  try {
    storage.removeItem(keyOf(docId));
  } catch {
    // 隐私模式静默忽略
  }
}

export interface IAttachViewportPersistOptions {
  docId: string;
  viewport: Pick<
    IViewportService,
    'vpBounds$' | 'vpScale$' | 'getPageBounds' | 'setView' | 'fitBounds' | 'zoomToFit'
  >;
  engine: Pick<IDataEngineService, 'onModelCreated$' | 'onModelRemoved$'>;
  vmEngine: Pick<IVmEngineService, 'getAllVms'>;
  storage: IViewportStorage | null;
  win?: IViewportPersistWindow | null;
}

/**
 * 视口位置按文档持久化 + 首次打开非空画布自动居中（docs/03-render-and-interaction/render-engine.md）：
 * - 启动期（先于 culling.initialize）：非空画布优先恢复上次中心与缩放；无记录时
 *   立即 zoomToFit 居中首帧，避免模板/存量画布刷新后落回世界原点左上角；
 * - 运行期：防抖保存当前视口中心（按中心存，换窗口尺寸仍保持居中），并在首个控件落库、
 *   pagehide 与 dispose 时刷盘，确保快速刷新不丢相机状态。
 */
export function attachViewportPersistence(opts: IAttachViewportPersistOptions): {
  dispose(): void;
} {
  const { docId, viewport, engine, vmEngine, storage } = opts;
  const win = opts.win !== undefined ? opts.win : typeof window !== 'undefined' ? window : null;

  let lastView: ISavedViewport | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const captureCurrentView = (): ISavedViewport | null => {
    const b = viewport.getPageBounds();
    const scale = viewport.vpScale$.value;
    if (
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y) ||
      !Number.isFinite(b.width) ||
      !Number.isFinite(b.height) ||
      b.width <= 0 ||
      b.height <= 0 ||
      !Number.isFinite(scale) ||
      scale <= 0
    ) {
      return null;
    }
    lastView = { cx: b.x + b.width / 2, cy: b.y + b.height / 2, scale: clampScale(scale) };
    return lastView;
  };

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const hasWidgets = (): boolean => vmEngine.getAllVms().length > 0;

  const flushNow = (): void => {
    clearTimer();
    if (!hasWidgets()) {
      clearSavedViewport(storage, docId);
      return;
    }
    const view = captureCurrentView();
    if (view) writeSavedViewport(storage, docId, view);
  };

  const scheduleSave = (): void => {
    captureCurrentView();
    if (!hasWidgets()) {
      clearTimer();
      clearSavedViewport(storage, docId);
      return;
    }
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (lastView && hasWidgets()) {
        writeSavedViewport(storage, docId, lastView);
      }
    }, SAVE_DEBOUNCE_MS);
  };

  // 1. 启动恢复：先刷完恢复件首帧渲染再算包围盒，避免读到空 bounds；
  //    若恢复后的视口内没有任何画布内容（或尚无记录），自动定位并居中最大内容簇。
  const initialVms = vmEngine.getAllVms();
  const initialCount = initialVms.length;
  if (initialCount > 0) {
    for (const vm of initialVms) vm.flushUpdate();
    const rects = initialVms.map((vm) => vm.getBounds());
    const focusLargestOrFit = (): void => {
      const target = findLargestContentBounds(rects);
      if (target) viewport.fitBounds(target, 100, true);
      else viewport.zoomToFit(100, true);
      const centered = captureCurrentView();
      if (centered) writeSavedViewport(storage, docId, centered);
    };
    const saved = readSavedViewport(storage, docId);
    if (saved) {
      viewport.setView(saved.cx, saved.cy, saved.scale);
      if (rects.length > 0 && !hasVisibleContent(rects, viewport.getPageBounds())) {
        focusLargestOrFit();
      } else {
        lastView = saved;
      }
    } else {
      focusLargestOrFit();
    }
  } else {
    clearSavedViewport(storage, docId);
    captureCurrentView();
  }

  // 2. 运行期订阅：平移/缩放防抖落盘；0→N 首次建件立即落盘防瞬时刷新丢相机；清空删键
  let hadModels = initialCount > 0;
  const subs: Subscription[] = [
    viewport.vpBounds$.pipe(skip(1)).subscribe(() => scheduleSave()),
    viewport.vpScale$.pipe(skip(1)).subscribe(() => scheduleSave()),
    engine.onModelCreated$.subscribe(() => {
      if (!hadModels) {
        hadModels = true;
        flushNow();
      }
    }),
    engine.onModelRemoved$.subscribe(() => {
      if (!hasWidgets()) {
        hadModels = false;
        clearTimer();
        clearSavedViewport(storage, docId);
      }
    }),
  ];

  const onPageHide = (): void => flushNow();
  win?.addEventListener('pagehide', onPageHide);

  return {
    dispose(): void {
      const hadPending = timer !== null;
      clearTimer();
      win?.removeEventListener('pagehide', onPageHide);
      for (const s of subs) s.unsubscribe();
      // dispose 可能晚于 viewport.dispose，只使用已缓存的 lastView 补齐未落盘尾帧
      if (hadPending && hadModels && lastView) {
        writeSavedViewport(storage, docId, lastView);
      }
    },
  };
}
