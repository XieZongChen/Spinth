import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { DuplicateService } from '../../../platform/clipboard/duplicateService';

/**
 * 复写编排（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 选区/克隆/拖拽/编辑会话的状态联动；写库委托克隆端口。
 */

function makeHarness() {
  const selected$ = new BehaviorSubject<string[]>(['s1']);
  const session$ = new Subject<void>();
  let nextIds = ['c1'];
  const cloneByOffset = vi.fn((ids: string[], dx: number, dy: number) => {
    void ids;
    void dx;
    void dy;
    selected$.next(nextIds);
    return nextIds;
  });
  const svc = new DuplicateService({ cloneByOffset }, { selected$ }, { session$ });
  svc.initialize();
  return {
    svc,
    selected$,
    session$,
    cloneByOffset,
    setNextIds(ids: string[]) {
      nextIds = ids;
    },
  };
}

describe('DuplicateService 编排', () => {
  it('空选区 no-op；默认位移 24 并返回副本 id', () => {
    const h = makeHarness();
    h.selected$.next([]);
    expect(h.svc.duplicateSelected()).toEqual([]);
    expect(h.cloneByOffset).not.toHaveBeenCalled();

    h.selected$.next(['s1']);
    expect(h.svc.duplicateSelected()).toEqual(['c1']);
    expect(h.cloneByOffset).toHaveBeenCalledWith(['s1'], 24, 24);
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });
  });

  it('拖动副本集后记忆间距；拖其它件重置', () => {
    const h = makeHarness();
    h.setNextIds(['c1']);
    h.svc.duplicateSelected();
    h.svc.onDragCommitted(['c1'], 100, 20);
    expect(h.svc.step).toEqual({ dx: 124, dy: 44 });

    h.selected$.next(['other']);
    h.svc.onDragCommitted(['other'], 50, 50);
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });
  });

  it('外部克隆记录位移；零位移不覆盖默认步长', () => {
    const h = makeHarness();
    h.selected$.next(['ext1']);
    h.svc.recordExternalClone(['ext1'], 120, 40);
    h.setNextIds(['c1']);
    expect(h.svc.duplicateSelected()).toEqual(['c1']);
    expect(h.cloneByOffset).toHaveBeenLastCalledWith(['ext1'], 120, 40);

    h.svc.reset();
    h.selected$.next(['ext1']);
    h.svc.recordExternalClone(['ext1'], 0, 0);
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });
    h.svc.recordExternalClone([], 80, 80);
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });
  });

  it('选区切走/编辑会话/显式 reset 均回默认', () => {
    const h = makeHarness();
    h.svc.duplicateSelected();
    h.svc.onDragCommitted(['c1'], 10, 0);
    expect(h.svc.step).toEqual({ dx: 34, dy: 24 });

    h.selected$.next(['s1']);
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });

    h.svc.duplicateSelected();
    h.svc.onDragCommitted(['c1'], 10, 0);
    h.session$.next();
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });

    h.svc.duplicateSelected();
    h.svc.onDragCommitted(['c1'], 10, 0);
    h.svc.reset();
    expect(h.svc.step).toEqual({ dx: 24, dy: 24 });
  });

  it('自订阅 dragCommitted$ / resizeCommitted$ / rotateCommitted$ 并在 dispose 后退订', () => {
    const selected$ = new BehaviorSubject<string[]>(['s1']);
    const dragCommitted$ = new Subject<{ ids: string[]; dx: number; dy: number }>();
    const session$ = new Subject<void>();
    const resizeCommitted$ = new Subject<void>();
    const rotateCommitted$ = new Subject<void>();
    const cloneByOffset = vi.fn(() => {
      selected$.next(['c1']);
      return ['c1'];
    });
    const svc = new DuplicateService(
      { cloneByOffset },
      { selected$, dragCommitted$ },
      { session$ },
      { resizeCommitted$, rotateCommitted$ },
    );
    svc.initialize();

    // dragCommitted$ 记忆副本间距
    svc.duplicateSelected();
    dragCommitted$.next({ ids: ['c1'], dx: 60, dy: 10 });
    expect(svc.step).toEqual({ dx: 84, dy: 34 });

    // 非副本零位移拖拽同样重置步进记忆
    dragCommitted$.next({ ids: ['other'], dx: 0, dy: 0 });
    expect(svc.step).toEqual({ dx: 24, dy: 24 });

    // resizeCommitted$ 重置
    svc.duplicateSelected();
    dragCommitted$.next({ ids: ['c1'], dx: 30, dy: 0 });
    expect(svc.step).toEqual({ dx: 54, dy: 24 });
    resizeCommitted$.next();
    expect(svc.step).toEqual({ dx: 24, dy: 24 });

    // rotateCommitted$ 重置
    svc.duplicateSelected();
    dragCommitted$.next({ ids: ['c1'], dx: 40, dy: 0 });
    expect(svc.step).toEqual({ dx: 64, dy: 24 });
    rotateCommitted$.next();
    expect(svc.step).toEqual({ dx: 24, dy: 24 });

    // dispose 后不再响应任何流
    svc.duplicateSelected();
    dragCommitted$.next({ ids: ['c1'], dx: 50, dy: 0 });
    expect(svc.step).toEqual({ dx: 74, dy: 24 });
    svc.dispose();
    dragCommitted$.next({ ids: ['other'], dx: 0, dy: 0 });
    resizeCommitted$.next();
    rotateCommitted$.next();
    expect(svc.step).toEqual({ dx: 74, dy: 24 });
  });
});
