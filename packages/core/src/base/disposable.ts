import { Subject, type Subscription } from 'rxjs';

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

  /** 创建并托管只读输出流背后的 Subject，dispose() 时自动 complete */
  protected ownSubject<T>(): Subject<T> {
    const subject = new Subject<T>();
    this.addDisposable(() => subject.complete());
    return subject;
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

/**
 * 生命周期托管容器（组合根按创建逆序自动释放服务与横切订阅）：
 * 基于 LIFO + 幂等的 DisposableBag 扩展 own()，在构造点即刻登记所有权并透传原实例，
 * 避免创建顺序与销毁清单双份维护。
 */
export class LifetimeScope extends DisposableBag {
  own<T extends IDisposable>(resource: T): T {
    this.add(resource);
    return resource;
  }
}
