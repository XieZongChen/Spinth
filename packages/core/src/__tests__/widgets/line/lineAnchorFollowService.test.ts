import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IHostGeom, IRect } from '../../../common/geometry';
import type { IBaseWidgetVm, IDragCommit, IResizeCommit, IRotateCommit } from '../../../types';
import { LineAnchorFollowService } from '../../../widgets/line/anchor/lineAnchorFollowService';

interface IStubVm {
  id: string;
  type: string;
  rect: IRect;
  rotation: number;
  state$: Subject<{ diff: Record<string, unknown> }>;
  vm: IBaseWidgetVm;
}

function makeStubVm(spec: {
  id: string;
  type: string;
  rect: IRect;
  rotation?: number;
  isAxisMessage?: () => boolean;
  anchorFollowHosts?: () => string[];
}): IStubVm {
  const rotation = spec.rotation ?? 0;
  const state$ = new Subject<{ diff: Record<string, unknown> }>();
  const vm = {
    id: spec.id,
    type: spec.type,
    onStateChanged$: state$,
    getLocalRect: () => ({ ...spec.rect }),
    getRotation: () => rotation,
    getHostGeom: (): IHostGeom => ({ rect: { ...spec.rect }, rotation }),
    ...(spec.type === 'LINE'
      ? {
          isAnchored: () => false,
          isAxisMessage: spec.isAxisMessage ?? (() => false),
        }
      : {}),
    ...(spec.anchorFollowHosts ? { anchorFollowHosts: spec.anchorFollowHosts } : {}),
  } as unknown as IBaseWidgetVm;
  return { id: spec.id, type: spec.type, rect: spec.rect, rotation, state$, vm };
}

function createHarness(initialVms: IStubVm[] = []) {
  const vms = new Map<string, IBaseWidgetVm>(initialVms.map((s) => [s.id, s.vm]));
  const onModelRemoved$ = new Subject<string[]>();
  const onVmCreated$ = new Subject<IBaseWidgetVm>();
  const selected$ = new BehaviorSubject<string[]>([]);
  const dragMove$ = new Subject<void>();
  const dragCommitted$ = new Subject<IDragCommit>();
  const resizeMove$ = new Subject<void>();
  const resizeCommitted$ = new Subject<IResizeCommit>();
  const rotateCommitted$ = new Subject<IRotateCommit>();
  const rotatePreview$ = new Subject<void>();
  let rotating = false;

  const engine = {
    onModelRemoved$,
    getModelById: () => undefined,
  };
  const vmEngine = {
    onVmCreated$,
    getAllVms: () => [...vms.values()],
    getVmById: (id: string) => vms.get(id),
  };
  const selector = {
    selected$,
    dragMove$,
    dragCommitted$,
    previewIds: [] as string[],
  };
  const lineService = {
    reattach: vi.fn(),
    refreshLine: vi.fn(),
    previewFollow: vi.fn(),
    followQuickDots: vi.fn(),
  };
  const outputs = { notifyGestureMove: vi.fn() };
  const rectEditor = {
    resizeMove$,
    resizeCommitted$,
    rotateCommitted$,
    rotatePreview$,
    get isRotating() {
      return rotating;
    },
  };

  const svc = new LineAnchorFollowService(engine as never, vmEngine as never, selector as never);
  svc.initialize({ lineService, rectEditor, outputs });

  return {
    svc,
    vms,
    onModelRemoved$,
    onVmCreated$,
    selected$,
    dragMove$,
    dragCommitted$,
    resizeMove$,
    resizeCommitted$,
    rotateCommitted$,
    rotatePreview$,
    lineService,
    outputs,
    setRotating(v: boolean) {
      rotating = v;
    },
    addVm(stub: IStubVm) {
      vms.set(stub.id, stub.vm);
      onVmCreated$.next(stub.vm);
    },
  };
}

describe('LineAnchorFollowService 协调编排', () => {
  it('覆盖 initialize 前存量 VM 与后续 onVmCreated$ 增量 VM 的几何 diff 重路由，跳过非几何与连接线自身', () => {
    const restored = makeStubVm({
      id: 'shape-restored',
      type: 'SHAPE',
      rect: { x: 10, y: 20, width: 80, height: 40 },
    });
    const restoredLine = makeStubVm({
      id: 'line-restored',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 100, height: 10 },
    });
    const h = createHarness([restored, restoredLine]);

    // 存量 VM 几何变更触发 reattach；非几何变更不触发
    restored.state$.next({ diff: { color: '#ff0000' } });
    expect(h.lineService.reattach).not.toHaveBeenCalled();
    restored.state$.next({ diff: { shapeType: 'diamond' } });
    expect(h.lineService.reattach).toHaveBeenCalledTimes(1);
    expect(h.lineService.reattach).toHaveBeenCalledWith('shape-restored', {
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 0,
    });

    // 连接线自身几何变更不触发 reattach（防自环）
    restoredLine.state$.next({ diff: { x: 5 } });
    expect(h.lineService.reattach).toHaveBeenCalledTimes(1);

    // 增量创建的 VM 同样响应几何 diff（含宿主展开）
    const host = makeStubVm({
      id: 'lifeline-1',
      type: 'LIFELINE',
      rect: { x: 200, y: 0, width: 80, height: 240 },
    });
    const bar = makeStubVm({
      id: 'act-1',
      type: 'ACTIVATION',
      rect: { x: 234, y: 80, width: 12, height: 60 },
      anchorFollowHosts: () => ['lifeline-1'],
    });
    h.addVm(host);
    h.addVm(bar);
    bar.state$.next({ diff: { y: 90 } });
    expect(h.lineService.reattach).toHaveBeenCalledTimes(2);
    expect(h.lineService.reattach).toHaveBeenLastCalledWith('lifeline-1', {
      rect: { x: 200, y: 0, width: 80, height: 240 },
      rotation: 0,
    });

    h.svc.dispose();
  });

  it('onModelRemoved$ 与 dispose() 彻底退订内层 vm.onStateChanged$，删除后零调用', () => {
    const a = makeStubVm({ id: 's-a', type: 'SHAPE', rect: { x: 0, y: 0, width: 50, height: 50 } });
    const b = makeStubVm({
      id: 's-b',
      type: 'SHAPE',
      rect: { x: 100, y: 0, width: 50, height: 50 },
    });
    const h = createHarness([a, b]);

    // 删除 s-a 后，s-a 再发几何变更不再触发，s-b 仍正常触发
    h.onModelRemoved$.next(['s-a']);
    a.state$.next({ diff: { x: 20 } });
    expect(h.lineService.reattach).not.toHaveBeenCalled();

    b.state$.next({ diff: { width: 80 } });
    expect(h.lineService.reattach).toHaveBeenCalledTimes(1);

    // dispose 后全部内层订阅退订
    h.svc.dispose();
    b.state$.next({ diff: { height: 90 } });
    expect(h.lineService.reattach).toHaveBeenCalledTimes(1);
  });

  it('完整编排 drag/resize/rotate 提交重路由与 dragMove/resizeMove/rotatePreview 预览跟随', () => {
    const shape = makeStubVm({
      id: 's1',
      type: 'SHAPE',
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 0.2,
    });
    const axisLine = makeStubVm({
      id: 'l-axis',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 100, height: 2 },
      isAxisMessage: () => true,
    });
    const plainLine = makeStubVm({
      id: 'l-plain',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 100, height: 2 },
      isAxisMessage: () => false,
    });
    const h = createHarness([shape, axisLine, plainLine]);
    const selfPreviewSpy = vi.spyOn(h.svc, 'previewFollow').mockImplementation(() => {});

    // 1. 预览移动三路汇聚
    h.dragMove$.next();
    expect(h.outputs.notifyGestureMove).toHaveBeenCalledTimes(1);
    expect(selfPreviewSpy).toHaveBeenCalledTimes(1);

    h.selected$.next([]);
    h.resizeMove$.next();
    expect(h.outputs.notifyGestureMove).toHaveBeenCalledTimes(2);
    expect(h.lineService.followQuickDots).toHaveBeenCalledTimes(1);
    expect(h.lineService.previewFollow).not.toHaveBeenCalled();

    h.selected$.next(['s1']);
    h.resizeMove$.next();
    expect(h.lineService.followQuickDots).toHaveBeenCalledTimes(2);
    expect(h.lineService.previewFollow).toHaveBeenCalledTimes(1);

    h.setRotating(true);
    h.rotatePreview$.next();
    expect(h.lineService.previewFollow).toHaveBeenCalledTimes(2);
    expect(h.lineService.followQuickDots).toHaveBeenCalledTimes(3);
    expect(h.outputs.notifyGestureMove).toHaveBeenCalledTimes(4);

    // 2. dragCommitted$：零位移早退；非零位移轴消息 refreshLine、普通线跳过、形状 reattach
    h.dragCommitted$.next({ ids: ['s1'], dx: 0, dy: 0 });
    expect(h.lineService.reattach).not.toHaveBeenCalled();
    h.dragCommitted$.next({ ids: ['s1', 'l-axis', 'l-plain'], dx: 5, dy: 10 });
    expect(h.lineService.refreshLine).toHaveBeenCalledTimes(1);
    expect(h.lineService.refreshLine).toHaveBeenCalledWith('l-axis');
    expect(h.lineService.reattach).toHaveBeenCalledWith('s1', {
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 0.2,
    });

    // 3. resizeCommitted$ 与 rotateCommitted$
    const nextRect: IRect = { x: 10, y: 20, width: 120, height: 60 };
    h.resizeCommitted$.next({
      id: 's1',
      start: { x: 10, y: 20, width: 80, height: 40 },
      next: nextRect,
    });
    expect(h.lineService.reattach).toHaveBeenLastCalledWith('s1', {
      rect: nextRect,
      rotation: 0.2,
    });

    h.rotateCommitted$.next({ id: 's1', theta: 1.5 });
    expect(h.lineService.reattach).toHaveBeenLastCalledWith('s1', {
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 1.5,
    });

    h.svc.dispose();
  });
});
