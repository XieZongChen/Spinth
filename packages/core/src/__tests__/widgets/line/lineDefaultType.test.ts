import { describe, expect, it, vi } from 'vitest';
import { LineService } from '../../../widgets/line/lineService';

/** 连线工具默认线型/线宽（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节， / 线宽笔宽批） */

function makeService(): LineService {
  // 构造期未触依赖（initialize 才接线）；四件套字段/流不依赖注入件
  return new LineService(
    {
      viewport: {} as never,
      engine: {} as never,
      vmEngine: {} as never,
      selector: {} as never,
      history: {} as never,
    },
    { editing: {} as never },
  );
}

describe('LineService 默认线型（会话级工具参数）', () => {
  it('默认 ELBOWED（新线一律正交折线）', () => {
    const svc = makeService();
    expect(svc.defaultLineType).toBe('ELBOWED');
    expect(svc.defaultLineType$.value).toBe('ELBOWED');
  });

  it('setDefaultLineType：字段 + 流；同值早退不重发', () => {
    const svc = makeService();
    const next = vi.fn();
    const sub = svc.defaultLineType$.subscribe(next);
    expect(next).toHaveBeenCalledTimes(1); // BehaviorSubject 订阅即发初值
    svc.setDefaultLineType('ELBOWED'); // 同值
    expect(next).toHaveBeenCalledTimes(1);
    svc.setDefaultLineType('CURVE');
    expect(next).toHaveBeenCalledTimes(2);
    expect(next).toHaveBeenLastCalledWith('CURVE');
    expect(svc.defaultLineType).toBe('CURVE');
    sub.unsubscribe();
  });

  it('非法值：zod 校验抛错且不污染状态', () => {
    const svc = makeService();
    expect(() => svc.setDefaultLineType('zigzag' as never)).toThrow();
    expect(svc.defaultLineType).toBe('ELBOWED');
  });
});

describe('LineService 默认线宽（会话级工具参数，线宽笔宽批）', () => {
  it('默认 1.5；四档 1/1.5/2/4 档位制（sticky 色板外拒绝先例——非法值静默拒绝）', () => {
    const svc = makeService();
    expect(svc.defaultStrokeWidth).toBe(1.5);
    expect(svc.defaultStrokeWidth$.value).toBe(1.5);
    const next = vi.fn();
    const sub = svc.defaultStrokeWidth$.subscribe(next);
    svc.setDefaultStrokeWidth(4);
    expect(svc.defaultStrokeWidth).toBe(4);
    expect(next).toHaveBeenLastCalledWith(4);
    svc.setDefaultStrokeWidth(2);
    svc.setDefaultStrokeWidth(3 as never); // 非档位——静默拒绝不污染
    svc.setDefaultStrokeWidth(NaN as never);
    expect(svc.defaultStrokeWidth).toBe(2);
    sub.unsubscribe();
  });
});
