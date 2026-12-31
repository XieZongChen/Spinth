// @vitest-environment jsdom
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RectEditorService } from '../../../platform/rectEditor/rectEditorService';

function vm(id: string, x: number) {
  let host = { x, y: 100, width: 50, height: 40 };
  return {
    id,
    type: 'SHAPE',
    getBounds: () => host,
    getLocalRect: () => ({ x, y: 100, width: 50, height: 40 }),
    getHostGeom: () => ({ rect: host, rotation: 0 }),
    setHostX: (next: number) => {
      host = { ...host, x: next };
    },
    getRotation: () => 0,
    applyResizePreview: vi.fn(),
    applyRotatePreview: vi.fn(),
    commitRotate: vi.fn(),
    commitResize: vi.fn(),
    onStateChanged$: new Subject(),
  };
}

function makeSvc() {
  const a = vm('a', 100);
  const b = vm('b', 200);
  const vms = new Map([
    ['a', a],
    ['b', b],
  ]);
  const selected$ = new BehaviorSubject<string[]>([]);
  const dragMove$ = new Subject<void>();
  let transacts = 0;
  let locked = false;
  const engine = {
    getModelById: () => ({
      capabilities: { resizable: true, rotatable: false },
      toJSON: () => ({ locked }),
    }),
    transact: (fn: () => void) => {
      transacts += 1;
      fn();
    },
  };
  const updateSelectionFrame = vi.fn();
  const svc = new RectEditorService(
    {
      viewport: {
        optionLayer: { addChild: () => {}, removeChild: () => {} },
        vpScale$: new BehaviorSubject(1),
        vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 }),
        clientToWorld: (x: number, y: number) => ({ x, y }),
      } as never,
      vmEngine: { getVmById: (id: string) => vms.get(id) } as never,
      selector: {
        selected$,
        dragMove$,
        updateSelectionFrame,
        suppressClickActivation: false,
      } as never,
      engine: engine as never,
      history: { stopCapturing: vi.fn() } as never,
    },
    { refLine: { snapForResize: (r: unknown) => ({ rect: r }), hideMatches: vi.fn() } as never },
  );
  svc.initialize();
  return {
    a,
    b,
    svc,
    selected$,
    dragMove$,
    updateSelectionFrame,
    transacts: () => transacts,
    setLocked: (v: boolean) => {
      locked = v;
    },
  };
}

describe('多选联合缩放会话', () => {
  it('拖拽预览读 host geom；点击未移动不落库；up 单事务；cancel 回弹', () => {
    const t = makeSvc();
    t.selected$.next(['a', 'b']);
    expect(t.svc.__editorFrame).toEqual({ x: 100, y: 100, width: 150, height: 40 });

    // 多选拖拽期：host geom 位移后 editorFrame 跟手，且绝不回写选区蓝框
    t.updateSelectionFrame.mockClear();
    t.a.setHostX(130);
    t.b.setHostX(230);
    t.dragMove$.next();
    expect(t.svc.__editorFrame).toEqual({ x: 130, y: 100, width: 150, height: 40 });
    expect(t.updateSelectionFrame).not.toHaveBeenCalled();

    const editor = (t.svc as unknown as { vm: { onHandleDown: (...args: never[]) => void } }).vm;
    // 仅点击角柄、不 pointermove：零事务
    editor.onHandleDown('se' as never, 280 as never, 140 as never);
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    expect(t.transacts()).toBe(0);
    expect(t.a.commitResize).not.toHaveBeenCalled();

    // 真正拖动：预览零写，up 单事务逐成员 commit
    editor.onHandleDown('se' as never, 280 as never, 140 as never);
    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 330, clientY: 180, buttons: 1 }),
    );
    expect(t.transacts()).toBe(0);
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    expect(t.transacts()).toBe(1);
    expect(t.a.commitResize).toHaveBeenCalledTimes(1);
    expect(t.b.commitResize).toHaveBeenCalledTimes(1);

    // 取消回弹：不落库且恢复蓝框到起点
    t.updateSelectionFrame.mockClear();
    t.a.commitResize.mockClear();
    editor.onHandleDown('se' as never, 280 as never, 140 as never);
    window.dispatchEvent(new PointerEvent('pointercancel'));
    expect(t.a.commitResize).not.toHaveBeenCalled();
    expect(t.a.applyResizePreview).toHaveBeenCalled();
    expect(t.updateSelectionFrame).toHaveBeenCalled();
  });

  it('锁定翻转后 refreshSelection 隐藏/恢复手柄', () => {
    const t = makeSvc();
    t.selected$.next(['a', 'b']);
    expect(t.svc.__editorFrame).not.toBeNull();
    t.setLocked(true);
    t.svc.refreshSelection();
    expect(t.svc.__editorFrame).toBeNull();
    t.setLocked(false);
    t.svc.refreshSelection();
    expect(t.svc.__editorFrame).not.toBeNull();
  });
});
