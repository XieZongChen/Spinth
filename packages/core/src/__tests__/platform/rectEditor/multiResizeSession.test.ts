// @vitest-environment jsdom
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RectEditorService } from '../../../platform/rectEditor/rectEditorService';

function vm(id: string, x: number) {
  return {
    id,
    type: 'SHAPE',
    getBounds: () => ({ x, y: 100, width: 50, height: 40 }),
    getLocalRect: () => ({ x, y: 100, width: 50, height: 40 }),
    getHostGeom: () => ({ rect: { x, y: 100, width: 50, height: 40 }, rotation: 0 }),
    getRotation: () => 0,
    applyResizePreview: vi.fn(),
    applyRotatePreview: vi.fn(),
    commitRotate: vi.fn(),
    commitResize: vi.fn(),
    onStateChanged$: new Subject(),
  };
}

describe('多选联合缩放会话', () => {
  it('预览零 transact；up 单事务逐成员 commit；cancel 回弹零写', () => {
    const a = vm('a', 100);
    const b = vm('b', 200);
    const vms = new Map([
      ['a', a],
      ['b', b],
    ]);
    const selected$ = new BehaviorSubject<string[]>([]);
    let transacts = 0;
    const engine = {
      getModelById: () => ({
        capabilities: { resizable: true, rotatable: false },
        toJSON: () => ({}),
      }),
      transact: (fn: () => void) => {
        transacts += 1;
        fn();
      },
    };
    const svc = new RectEditorService(
      {
        optionLayer: { addChild: () => {}, removeChild: () => {} },
        vpScale$: new BehaviorSubject(1),
        vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 }),
        clientToWorld: (x: number, y: number) => ({ x, y }),
      } as never,
      { getVmById: (id: string) => vms.get(id) } as never,
      {
        selected$,
        dragMove$: new Subject(),
        updateSelectionFrame: vi.fn(),
        suppressClickActivation: false,
      } as never,
      engine as never,
      { stopCapturing: vi.fn() } as never,
      { snapForResize: (r: unknown) => ({ rect: r }), hideMatches: vi.fn() } as never,
    );
    svc.initialize();
    selected$.next(['a', 'b']);
    expect(svc.__editorFrame).toEqual({ x: 100, y: 100, width: 150, height: 40 });
    const editor = (svc as unknown as { vm: { onHandleDown: (...args: never[]) => void } }).vm;
    editor.onHandleDown('se' as never, 250 as never, 140 as never);
    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 300, clientY: 180, buttons: 1 }),
    );
    expect(a.commitResize).not.toHaveBeenCalled();
    expect(transacts).toBe(0);
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    expect(transacts).toBe(1);
    expect(a.commitResize).toHaveBeenCalledTimes(1);
    expect(b.commitResize).toHaveBeenCalledTimes(1);

    // 取消：重新开始后 pointercancel 回弹，不落库
    a.commitResize.mockClear();
    b.commitResize.mockClear();
    editor.onHandleDown('se' as never, 250 as never, 140 as never);
    window.dispatchEvent(new PointerEvent('pointercancel'));
    expect(a.commitResize).not.toHaveBeenCalled();
    expect(a.applyResizePreview).toHaveBeenCalled();
  });
});
