import { describe, expect, it, vi } from 'vitest';
import { SymbolService } from '../../../widgets/symbol/symbolService';

/** 符号创建服务（docs/04-widgets-and-diagrams/bpmn.md）：createSymbol 供 BPMN 工具复用 */

function makeService() {
  const add = vi.fn();
  const engine = { add, genInitialOrder: () => 'a0' };
  const service = new SymbolService({
    viewport: {} as never,
    engine: engine as never,
    history: {} as never,
    selector: {} as never,
  });
  return { service, add };
}

describe('SymbolService.createSymbol', () => {
  it('显式种类 + preset 落库：symbol/label/color 与 rect 四边', () => {
    const { service, add } = makeService();
    const id = service.createSymbol({ x: 10, y: 20, width: 100, height: 126 }, 'bpmn-start-event', {
      label: '提交',
      color: '#16a34a',
    });
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0]![0]).toMatchObject({
      id,
      type: 'SYMBOL',
      zOrder: 'a0',
      symbol: 'bpmn-start-event',
      label: '提交',
      color: '#16a34a',
      x: 10,
      y: 20,
      width: 100,
      height: 126,
    });
  });

  it('省缺 preset：label 空串、color 不写键（Yjs 不留 undefined）', () => {
    const { service, add } = makeService();
    service.createSymbol({ x: 0, y: 0, width: 100, height: 126 }, 'net-router');
    const data = add.mock.calls[0]![0] as Record<string, unknown>;
    expect(data.label).toBe('');
    expect('color' in data).toBe(false);
  });
});

describe('SymbolService.setDefaultSymbol', () => {
  it('BPMN 种类可设默认（SymbolKind 扩到 19 后工具仍合法）', () => {
    const { service } = makeService();
    service.setDefaultSymbol('bpmn-end-event');
    expect(service.defaultSymbol).toBe('bpmn-end-event');
    expect(service.defaultSymbol$.getValue()).toBe('bpmn-end-event');
  });

  it('未知种类忽略（记忆通道不被非法 id 污染）', () => {
    const { service } = makeService();
    service.setDefaultSymbol('bpmn-not-exist');
    expect(service.defaultSymbol).toBe('net-server');
    expect(service.defaultSymbol$.getValue()).toBe('net-server');
  });
});
