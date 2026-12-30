import { describe, expect, it } from 'vitest';
import { GestureArbiterService } from '../../../platform/interaction/gestureArbiterService';

describe('GestureArbiterService 指针按下优先级仲裁', () => {
  it('按优先级降序调用并在首个命中处短路', () => {
    const arbiter = new GestureArbiterService();
    const calls: string[] = [];
    arbiter.register(10, () => {
      calls.push('low');
      return false;
    });
    arbiter.register(30, () => {
      calls.push('high');
      return false;
    });
    arbiter.register(20, () => {
      calls.push('mid');
      return true;
    });

    expect(arbiter.handlePointerDown({ x: 1, y: 2 })).toBe(true);
    expect(calls).toEqual(['high', 'mid']);
  });

  it('同优先级按注册先后稳定排序，全部未消费返回 false', () => {
    const arbiter = new GestureArbiterService();
    const calls: string[] = [];
    arbiter.register(20, () => {
      calls.push('first');
      return false;
    });
    arbiter.register(20, () => {
      calls.push('second');
      return false;
    });

    expect(arbiter.handlePointerDown({ x: 0, y: 0 })).toBe(false);
    expect(calls).toEqual(['first', 'second']);
  });

  it('注册句柄 dispose 精确移除自身；arbiter.dispose 清空全部处理器', () => {
    const arbiter = new GestureArbiterService();
    const calls: string[] = [];
    const h1 = arbiter.register(20, () => {
      calls.push('a');
      return true;
    });
    arbiter.register(10, () => {
      calls.push('b');
      return true;
    });

    h1.dispose();
    expect(arbiter.handlePointerDown({ x: 0, y: 0 })).toBe(true);
    expect(calls).toEqual(['b']);

    calls.length = 0;
    arbiter.dispose();
    expect(arbiter.handlePointerDown({ x: 0, y: 0 })).toBe(false);
    expect(calls).toEqual([]);
  });
});
