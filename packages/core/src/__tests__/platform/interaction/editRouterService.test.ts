// @vitest-environment jsdom
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditRouterService } from '../../../platform/interaction/editRouterService';
import { LOCKED_HINT_CODE } from '../../../platform/selector/lockOps';
import type {
  IDataEngineService,
  IEditingService,
  ISelectorActivation,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../../types';
import type { RectEditorService } from '../../../platform/rectEditor/rectEditorService';

function harness(opts: { vmType?: string; locked?: boolean } = {}) {
  const vmType = opts.vmType ?? 'SHAPE';
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const viewport = {
    editable$: new BehaviorSubject(true),
    cursorMode$: new BehaviorSubject('cursor'),
    clientToWorld: (x: number, y: number) => ({ x, y }),
  } as unknown as IViewportService;
  const engine = {
    getModelById: (id: string) =>
      id === 'w1' ? { toJSON: () => (opts.locked ? { locked: true } : {}) } : undefined,
  } as unknown as IDataEngineService;
  const vm = { id: 'w1', type: vmType };
  const vmEngine = {
    getVmByPoint: () => [vm],
    getVmById: (id: string) => (id === 'w1' ? vm : undefined),
  } as unknown as IVmEngineService;
  const setSelected = vi.fn();
  const selected$ = new BehaviorSubject<string[]>([]);
  const activated$ = new Subject<ISelectorActivation>();
  const selector = {
    isDragging: false,
    selected$,
    activated$,
    setSelected,
  } as unknown as ISelectorService;
  const editingService = { editingWidgetId: null } as unknown as IEditingService;
  const rectEditor = { isResizing: false } as unknown as RectEditorService;
  const router = new EditRouterService(
    viewport,
    engine,
    vmEngine,
    selector,
    rectEditor,
    editingService,
  );
  const hints: string[] = [];
  router.hint$.subscribe((msg) => hints.push(msg));
  const enterText = vi.fn();
  const enterActivate = vi.fn();
  router.register('SHAPE', ['dblclick', 'enter'], enterText);
  router.register('STICKY', ['dblclick', 'enter'], enterText);
  router.register('TEXT', ['dblclick', 'enter'], enterText);
  router.register('FRAME', ['activate'], enterActivate);
  const fireDblClick = (target: EventTarget = canvas): void => {
    if (target instanceof Node && !target.isConnected) document.body.appendChild(target);
    target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 10, clientY: 20 }));
  };
  return {
    canvas,
    viewport,
    selector,
    selected$,
    activated$,
    editingService,
    rectEditor,
    router,
    hints,
    enterText,
    enterActivate,
    fireDblClick,
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('EditRouterService 三通道编辑路由', () => {
  it('画布双击已注册 dblclick 的类型：单选并分派处理器，未注册类型放行', () => {
    for (const vmType of ['SHAPE', 'STICKY', 'TEXT']) {
      const h = harness({ vmType });
      h.fireDblClick();
      expect(h.selector.setSelected).toHaveBeenCalledWith(['w1']);
      expect(h.enterText).toHaveBeenCalledWith('w1', { x: 10, y: 20 });
      h.router.dispose();
    }
    for (const vmType of ['LINE', 'IMAGE']) {
      const h = harness({ vmType });
      h.fireDblClick();
      expect(h.selector.setSelected).not.toHaveBeenCalled();
      expect(h.enterText).not.toHaveBeenCalled();
      h.router.dispose();
    }
  });

  it('只读 / 非 cursor / 拖拽 / 缩放 / 编辑中 / 非 canvas 双击：全部忽略', () => {
    const cases: Array<[string, (h: ReturnType<typeof harness>) => void]> = [
      ['只读', (h) => h.viewport.editable$.next(false)],
      ['非 cursor', (h) => h.viewport.cursorMode$.next('shape')],
      ['拖拽中', (h) => ((h.selector as unknown as { isDragging: boolean }).isDragging = true)],
      ['缩放中', (h) => ((h.rectEditor as unknown as { isResizing: boolean }).isResizing = true)],
      [
        '编辑中',
        (h) =>
          ((h.editingService as unknown as { editingWidgetId: string | null }).editingWidgetId =
            'w1'),
      ],
    ];
    for (const [name, mutate] of cases) {
      const h = harness();
      mutate(h);
      h.fireDblClick();
      expect(h.enterText, name).not.toHaveBeenCalled();
      h.router.dispose();
    }
    const h = harness();
    const button = document.createElement('button');
    document.body.appendChild(button);
    h.fireDblClick(button);
    expect(h.enterText).not.toHaveBeenCalled();
    h.router.dispose();
  });

  it('selector.activated$：未锁定时分派 activate 处理器；锁定时对任意类型发 LOCKED_HINT_CODE 并阻断', () => {
    const h = harness({ vmType: 'FRAME' });
    h.activated$.next({ id: 'w1', type: 'FRAME', world: { x: 5, y: 6 } });
    expect(h.enterActivate).toHaveBeenCalledWith('w1', { x: 5, y: 6 });
    expect(h.hints).toEqual([]);
    h.router.dispose();

    const lockedUnregistered = harness({ vmType: 'IMAGE', locked: true });
    lockedUnregistered.activated$.next({ id: 'w1', type: 'IMAGE', world: { x: 5, y: 6 } });
    expect(lockedUnregistered.hints).toEqual([LOCKED_HINT_CODE]);
    lockedUnregistered.router.dispose();
  });

  it('enterSelected：单选已注册 enter 的类型返回 true，锁定时发提示并阻断，多选/未注册返回 false', () => {
    const h = harness({ vmType: 'SHAPE' });
    h.selected$.next(['w1']);
    expect(h.router.enterSelected()).toBe(true);
    expect(h.enterText).toHaveBeenCalledWith('w1');
    h.selected$.next(['w1', 'w2']);
    expect(h.router.enterSelected()).toBe(false);
    h.router.dispose();

    const locked = harness({ vmType: 'SHAPE', locked: true });
    locked.selected$.next(['w1']);
    expect(locked.router.enterSelected()).toBe(true);
    expect(locked.enterText).not.toHaveBeenCalled();
    expect(locked.hints).toEqual([LOCKED_HINT_CODE]);
    locked.router.dispose();

    const frame = harness({ vmType: 'FRAME' });
    frame.selected$.next(['w1']);
    expect(frame.router.enterSelected()).toBe(false);
    frame.router.dispose();
  });

  it('register 返回的句柄 dispose 后精确注销自身处理器', () => {
    const h = harness({ vmType: 'SYMBOL' });
    const fn = vi.fn();
    const reg = h.router.register('SYMBOL', ['activate'], fn);
    expect(h.router.has('SYMBOL', 'activate')).toBe(true);
    reg.dispose();
    expect(h.router.has('SYMBOL', 'activate')).toBe(false);
    expect(h.router.activate('w1')).toBe(false);
    expect(fn).not.toHaveBeenCalled();
    h.router.dispose();
  });
});
