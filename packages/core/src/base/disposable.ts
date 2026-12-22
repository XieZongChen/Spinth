import type { Subscription } from 'rxjs';

/** 可统一释放的资源：函数 / { dispose } / rxjs Subscription */
export type Teardown = (() => void) | { dispose(): void } | Subscription;

export interface IDisposable {
  dispose(): void;
}

/**
 * 统一收集 rxjs Subscription / 函数 / Disposable，dispose() 一次释放。
 * 全部 Service 与 Vm 的内存管理基座（规格见 docs/04-widgets-and-diagrams/widget-system.md）。
 */
export class Disposable implements IDisposable {
  protected _disposables: Teardown[] = [];

  protected addDisposable(...items: Teardown[]): void {
    this._disposables.push(...items);
  }

  dispose(): void {
    for (const d of this._disposables) {
      if (typeof d === 'function') {
        d();
      } else if ('dispose' in d) {
        d.dispose();
      } else {
        d.unsubscribe();
      }
    }
    this._disposables = [];
  }
}

/**
 * 独立可复用的 LIFO 资源释放袋（供组合根等非继承 Disposable 的宿主收集横切订阅与清理函数）：
 * 按注册逆序执行释放，保证后挂载的观察者/钩子先于上游被摘除，且多次 dispose 幂等。
 */
export class DisposableBag implements IDisposable {
  private items: Teardown[] = [];

  add(...items: Teardown[]): void {
    this.items.push(...items);
  }

  dispose(): void {
    const list = this.items;
    this.items = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i]!;
      if (typeof d === 'function') {
        d();
      } else if ('dispose' in d) {
        d.dispose();
      } else {
        d.unsubscribe();
      }
    }
  }
}
