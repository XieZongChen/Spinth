import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IRect } from '../../../common/geometry';
import type { IBaseModel, IBaseWidgetVm, IWidgetData } from '../../../types';
import {
  attachViewportPersistence,
  readSavedViewport,
  VIEWPORT_STORAGE_PREFIX,
  writeSavedViewport,
  type IViewportPersistWindow,
  type IViewportStorage,
} from '../../../platform/viewport/viewportPersist';

function makeStorage(): IViewportStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeHarness(initialModels: number | IRect[]) {
  const vpBounds$ = new BehaviorSubject<IRect>({ x: 0, y: 0, width: 1440, height: 900 });
  const vpScale$ = new BehaviorSubject<number>(1);
  const onModelCreated$ = new Subject<IBaseModel<IWidgetData>>();
  const onModelRemoved$ = new Subject<string[]>();
  const flushUpdate = vi.fn();
  const defaultRect: IRect = { x: 400, y: 200, width: 180, height: 140 };
  let rects: IRect[] = Array.isArray(initialModels)
    ? [...initialModels]
    : Array.from({ length: initialModels }, () => ({ ...defaultRect }));

  const setView = vi.fn((cx: number, cy: number, scale: number) => {
    const w = 1440 / scale;
    const h = 900 / scale;
    vpScale$.next(scale);
    vpBounds$.next({ x: cx - w / 2, y: cy - h / 2, width: w, height: h });
  });

  const fitBounds = vi.fn((b: IRect, _padding = 100, _immediate = false) => {
    setView(b.x + b.width / 2, b.y + b.height / 2, 1);
  });

  const zoomToFit = vi.fn((_padding = 100, _immediate = false) => {
    setView(490, 270, 1);
  });

  const viewport = {
    vpBounds$,
    vpScale$,
    getPageBounds: () => vpBounds$.value,
    setView,
    fitBounds,
    zoomToFit,
  };
  const engine = {
    onModelCreated$,
    onModelRemoved$,
  };
  const vmEngine = {
    getAllVms: () =>
      rects.map(
        (r) =>
          ({
            flushUpdate,
            getBounds: () => r,
          }) as unknown as IBaseWidgetVm,
      ),
  };

  let pageHideListener: (() => void) | null = null;
  const win: IViewportPersistWindow = {
    addEventListener: (_t, fn) => {
      pageHideListener = fn;
    },
    removeEventListener: (_t, fn) => {
      if (pageHideListener === fn) pageHideListener = null;
    },
  };

  return {
    viewport,
    engine,
    vmEngine,
    win,
    flushUpdate,
    setView,
    fitBounds,
    zoomToFit,
    setModelCount(n: number) {
      rects = Array.from({ length: n }, () => ({ ...defaultRect }));
    },
    triggerPageHide() {
      pageHideListener?.();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('viewportPersist 启动恢复与运行期持久化', () => {
  it('非空画布无保存记录时立即居中最大内容簇并落盘，先刷 VM 首帧', () => {
    const storage = makeStorage();
    const h = makeHarness(3);
    const sub = attachViewportPersistence({
      docId: 'doc-center',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });

    expect(h.flushUpdate).toHaveBeenCalledTimes(3);
    expect(h.fitBounds).toHaveBeenCalledWith(
      { x: 400, y: 200, width: 180, height: 140 },
      100,
      true,
    );
    expect(readSavedViewport(storage, 'doc-center')).toEqual({ cx: 490, cy: 270, scale: 1 });
    sub.dispose();
  });

  it('非空画布存在合法记录且视口内有内容时直接恢复中心与缩放，不触发自动居中', () => {
    const storage = makeStorage();
    writeSavedViewport(storage, 'doc-saved', { cx: 610, cy: 320, scale: 1.5 });
    const h = makeHarness(2);
    const sub = attachViewportPersistence({
      docId: 'doc-saved',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });

    expect(h.fitBounds).not.toHaveBeenCalled();
    expect(h.zoomToFit).not.toHaveBeenCalled();
    expect(h.setView).toHaveBeenCalledWith(610, 320, 1.5);
    sub.dispose();
  });

  it('刷新恢复后视口里没有任何内容时，自动定位并居中面积最大的画布内容', () => {
    const storage = makeStorage();
    // 上次停在空旷区 (9000, 9000)
    writeSavedViewport(storage, 'doc-void', { cx: 9000, cy: 9000, scale: 1 });
    const small = { x: 100, y: 100, width: 120, height: 80 };
    const large = { x: 2000, y: 1500, width: 600, height: 400 };
    const h = makeHarness([small, large]);
    const sub = attachViewportPersistence({
      docId: 'doc-void',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });

    expect(h.setView).toHaveBeenCalledWith(9000, 9000, 1);
    expect(h.fitBounds).toHaveBeenCalledWith(large, 100, true);
    expect(readSavedViewport(storage, 'doc-void')).toEqual({ cx: 2300, cy: 1700, scale: 1 });
    sub.dispose();
  });

  it('空画布保持默认原点并清理陈旧记录；首次创建件立即落盘；清空后删除记录', () => {
    const storage = makeStorage();
    storage.setItem(VIEWPORT_STORAGE_PREFIX + 'doc-empty', '{"cx":100,"cy":200,"scale":1}');
    const h = makeHarness(0);
    const sub = attachViewportPersistence({
      docId: 'doc-empty',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });

    expect(h.zoomToFit).not.toHaveBeenCalled();
    expect(h.setView).not.toHaveBeenCalled();
    expect(readSavedViewport(storage, 'doc-empty')).toBeNull();

    // 0→1 创建首个控件（如测试不平移直接 reload）：立即落盘当前视口中心 (720, 450)
    h.setModelCount(1);
    h.engine.onModelCreated$.next({} as never);
    expect(readSavedViewport(storage, 'doc-empty')).toEqual({ cx: 720, cy: 450, scale: 1 });

    // 删除全部控件后清键
    h.setModelCount(0);
    h.engine.onModelRemoved$.next(['id-1']);
    expect(readSavedViewport(storage, 'doc-empty')).toBeNull();
    sub.dispose();
  });

  it('平移后防抖落盘；pagehide 与 dispose 均会刷盘尾帧', () => {
    vi.useFakeTimers();
    const storage = makeStorage();
    const h = makeHarness(1);
    const sub = attachViewportPersistence({
      docId: 'doc-pan',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });

    // 平移但未到防抖时间即触发 pagehide → 立刻落盘
    h.viewport.vpBounds$.next({ x: 100, y: 50, width: 1440, height: 900 });
    h.triggerPageHide();
    expect(readSavedViewport(storage, 'doc-pan')).toEqual({ cx: 820, cy: 500, scale: 1 });

    // 再次平移后直接 dispose → 补刷缓存的 lastView
    h.viewport.vpBounds$.next({ x: -200, y: -100, width: 1440, height: 900 });
    sub.dispose();
    expect(readSavedViewport(storage, 'doc-pan')).toEqual({ cx: 520, cy: 350, scale: 1 });
  });

  it('损坏的 JSON 或非法数值安全回退 null 并触发居中', () => {
    const storage = makeStorage();
    storage.setItem(VIEWPORT_STORAGE_PREFIX + 'doc-bad', '{bad-json');
    expect(readSavedViewport(storage, 'doc-bad')).toBeNull();

    const h = makeHarness(1);
    const sub = attachViewportPersistence({
      docId: 'doc-bad',
      viewport: h.viewport,
      engine: h.engine,
      vmEngine: h.vmEngine,
      storage,
      win: h.win,
    });
    expect(h.fitBounds).toHaveBeenCalledWith(
      { x: 400, y: 200, width: 180, height: 140 },
      100,
      true,
    );
    sub.dispose();
  });
});
