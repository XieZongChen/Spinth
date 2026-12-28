import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LifetimeScope, type IDisposable } from '../../base/disposable';

/**
 * LifetimeScope 生命周期容器契约：
 * own() 透传原实例；dispose() 按 LIFO 逆序统一释放 own() 资源、清理函数与 rxjs Subscription，
 * 且二次调用完全幂等。
 */
describe('LifetimeScope', () => {
  it('own() 透传原实例并按 LIFO 逆序释放服务、函数与 Subscription', () => {
    const scope = new LifetimeScope();
    const order: string[] = [];

    const svcA: IDisposable & { tag: string } = {
      tag: 'A',
      dispose: () => order.push('svcA'),
    };
    const svcB: IDisposable & { tag: string } = {
      tag: 'B',
      dispose: () => order.push('svcB'),
    };
    const subject = new Subject<number>();
    const onNext = vi.fn();

    expect(scope.own(svcA)).toBe(svcA);
    scope.add(() => order.push('fn1'));
    scope.add(subject.subscribe(onNext));
    expect(scope.own(svcB)).toBe(svcB);
    scope.add(() => order.push('fn2'));

    subject.next(1);
    expect(onNext).toHaveBeenCalledTimes(1);

    scope.dispose();
    expect(order).toEqual(['fn2', 'svcB', 'fn1', 'svcA']);

    // 退订生效
    subject.next(2);
    expect(onNext).toHaveBeenCalledTimes(1);

    // 二次 dispose 幂等
    scope.dispose();
    expect(order).toEqual(['fn2', 'svcB', 'fn1', 'svcA']);
  });
});
