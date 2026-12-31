import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { StickyService } from '../../../widgets/sticky/stickyService';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../../types';

function harness() {
  const setCursorMode = vi.fn();
  const setSelected = vi.fn();
  const stopCapturing = vi.fn();
  const viewport = {
    vpScale$: new BehaviorSubject(1),
    setCursorMode,
  } as unknown as IViewportService;
  const engine = {
    add: vi.fn(() => ({ id: 's1' })),
    genInitialOrder: () => 'a0',
    getModelById: () => ({ updateRect: vi.fn() }),
  } as unknown as IDataEngineService;
  const history = { stopCapturing } as unknown as IHistoryService;
  const selector = { setSelected } as unknown as ISelectorService;
  const onEdit = vi.fn();
  const svc = new StickyService(
    { viewport, engine, history, selector },
    { onClickCreatedEdit: onEdit },
  );
  return { svc, setCursorMode, setSelected, stopCapturing, onEdit };
}

const down = (x: number, y: number): never =>
  ({ world: { x, y, clone: () => ({ x, y }) } }) as never;

describe('StickyService 单击放置直入编辑', () => {
  it('click：cursor → selected → enterEdit；stopCapturing 先于回调', () => {
    const h = harness();
    h.svc.handlers.onPointerDown!(down(500, 300));
    h.svc.handlers.onPointerUp!({} as never);
    expect(h.setCursorMode).toHaveBeenCalledWith('cursor');
    expect(h.setSelected).toHaveBeenCalledWith(['s1']);
    expect(h.onEdit).toHaveBeenCalledWith('s1');
    expect(h.stopCapturing.mock.invocationCallOrder[0]!).toBeLessThan(
      h.onEdit.mock.invocationCallOrder[0]!,
    );
  });

  it('拖拽创建：选中回 cursor，但不自动进编辑', () => {
    const h = harness();
    h.svc.handlers.onPointerDown!(down(100, 100));
    h.svc.handlers.onPointerMove!({ world: { x: 160, y: 160 } } as never);
    h.svc.handlers.onPointerUp!({} as never);
    expect(h.onEdit).not.toHaveBeenCalled();
    expect(h.setSelected).toHaveBeenCalledWith(['s1']);
    expect(h.setCursorMode).toHaveBeenCalledWith('cursor');
  });
});
