import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { wireGestureMoveStreams } from '../../widgets/line/anchor/lineAnchorFollowService';
import { BoardOutputs } from '../../board/api/boardStreams';

describe('手势预览汇聚到 outputs.dragMove$', () => {
  it('outputs.dragMove$ 是独立 Subject，由 notifyGestureMove 发射', () => {
    const selectorDrag = new Subject<void>();
    const outputs = new BoardOutputs({
      selector: { dragMove$: selectorDrag },
    } as never);
    expect(outputs.dragMove$).not.toBe(selectorDrag);
    const seen = vi.fn();
    const sub = outputs.dragMove$.subscribe(seen);
    outputs.notifyGestureMove();
    expect(seen).toHaveBeenCalledTimes(1);
    selectorDrag.next();
    expect(seen).toHaveBeenCalledTimes(1);
    sub.unsubscribe();
  });

  it('选择器拖拽/缩放/旋转预览均触发 dragMove$，且不回灌 selector.dragMove$', () => {
    const selectorDrag = new Subject<void>();
    const resizeMove = new Subject<void>();
    const rotatePreview = new Subject<void>();
    let rotating = false;
    const notifyGestureMove = vi.fn();
    const previewFollow = vi.fn();
    const followQuickDots = vi.fn();
    const selector = {
      dragMove$: selectorDrag,
    };
    const rectEditor = {
      resizeMove$: resizeMove,
      rotatePreview$: rotatePreview.asObservable(),
      get isRotating() {
        return rotating;
      },
    };
    const dispose = wireGestureMoveStreams({
      outputs: { notifyGestureMove },
      selector,
      rectEditor,
      lineService: { previewFollow, followQuickDots },
    } as never);

    const selectorObserved = vi.fn();
    const observed = selectorDrag.subscribe(selectorObserved);
    selectorDrag.next();
    expect(notifyGestureMove).toHaveBeenCalledTimes(1);
    expect(selectorObserved).toHaveBeenCalledTimes(1);

    selectorObserved.mockClear();
    notifyGestureMove.mockClear();
    resizeMove.next();
    expect(notifyGestureMove).toHaveBeenCalledTimes(1);
    expect(selectorObserved).not.toHaveBeenCalled();

    notifyGestureMove.mockClear();
    rotating = true;
    rotatePreview.next();
    expect(previewFollow).toHaveBeenCalledTimes(1);
    expect(followQuickDots).toHaveBeenCalledTimes(1);
    expect(notifyGestureMove).toHaveBeenCalledTimes(1);
    expect(selectorObserved).not.toHaveBeenCalled();

    notifyGestureMove.mockClear();
    rotating = false;
    rotatePreview.next();
    expect(previewFollow).toHaveBeenCalledTimes(2);
    expect(followQuickDots).toHaveBeenCalledTimes(2);
    expect(notifyGestureMove).not.toHaveBeenCalled();

    dispose();
    notifyGestureMove.mockClear();
    selectorDrag.next();
    resizeMove.next();
    rotatePreview.next();
    expect(notifyGestureMove).not.toHaveBeenCalled();
    expect(previewFollow).toHaveBeenCalledTimes(2);
    observed.unsubscribe();
  });
});
