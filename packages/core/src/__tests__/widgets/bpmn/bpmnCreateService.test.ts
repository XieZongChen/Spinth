import { describe, expect, it, vi } from 'vitest';
import { BpmnCreateService } from '../../../widgets/bpmn/bpmnCreateService';
import { BPMN_TASK_MIN_SIZE } from '../../../widgets/bpmn/bpmnOptions';

/** BPMN 事件/任务手势创建（docs/04-widgets-and-diagrams/bpmn.md）：符号 preset、SHAPE 字段与最小尺寸 */

function makeService() {
  const createSymbol = vi.fn(() => 'sym-id');
  const add = vi.fn((_w: Record<string, unknown>) => ({ id: 'shape-id' }));
  const engine = { add, genInitialOrder: () => 'a0' };
  const service = new BpmnCreateService(
    {} as never,
    engine as never,
    {} as never,
    {} as never,
    { createSymbol } as never,
  );
  return { service, createSymbol, add };
}

type CreateWidget = (x: number, y: number, w: number, h: number) => string;
const create = (service: BpmnCreateService, w = 100, h = 60): string =>
  (service as unknown as { createWidget: CreateWidget }).createWidget(10, 20, w, h);

describe('BpmnCreateService', () => {
  it('事件/网关：createSymbol 带 symbol 与默认色，宽高按 SYMBOL_MIN 钳制', () => {
    const { service, createSymbol } = makeService();
    service.setKind('gw-parallel');
    create(service, 10, 10);
    expect(createSymbol).toHaveBeenCalledWith(
      { x: 10, y: 20, width: 48, height: 56 },
      'bpmn-gateway-parallel',
      { color: '#b45309' },
    );
  });

  it('任务：round-rect 白底黑框 + badge，最小 80×48', () => {
    const { service, add } = makeService();
    service.setKind('user-task');
    create(service, 10, 10);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'SHAPE',
        shapeType: 'round-rect',
        color: '#ffffff',
        borderColor: '#1f2937',
        borderWidth: 1.5,
        borderStyle: 'solid',
        autoHeight: true,
        badge: 'bpmn-user',
        x: 10,
        y: 20,
        width: BPMN_TASK_MIN_SIZE.width,
        height: BPMN_TASK_MIN_SIZE.height,
      }),
    );
  });

  it('task 无 badge；默认尺寸事件 100×126 / 任务 140×72', () => {
    const { service, add } = makeService();
    service.setKind('task');
    create(service, 140, 72);
    const data = add.mock.calls[0]![0] as Record<string, unknown>;
    expect('badge' in data).toBe(false);
    const size = (svc: BpmnCreateService) =>
      (svc as unknown as { defaultSize: { width: number; height: number } }).defaultSize;
    service.setKind('start-event');
    expect(size(service)).toEqual({ width: 100, height: 126 });
    service.setKind('task');
    expect(size(service)).toEqual({ width: 140, height: 72 });
  });

  it('setKind 只收事件/任务；池/流忽略', () => {
    const { service } = makeService();
    service.setKind('pool');
    service.setKind('msg-flow');
    expect((service as unknown as { kind: string }).kind).toBe('start-event');
    service.setKind('subprocess');
    expect((service as unknown as { kind: string }).kind).toBe('subprocess');
  });
});
