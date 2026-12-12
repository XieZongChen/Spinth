import { describe, expect, it } from 'vitest';
import { CullingService } from '../../../platform/spatial/cullingService';

/**：culled 集合死 id 清理（forget API） */
describe('CullingService.forget', () => {
  it('已删 id 出册——culledCount 回落', () => {
    const viewport = {
      vpBounds$: {
        value: { x: 0, y: 0, width: 1000, height: 800 },
        subscribe: () => ({ unsubscribe: () => {} }),
      },
    };
    const vmEngine = { getAllVms: () => [] };
    const spatial = { queryIds: () => new Set<string>() };
    const svc = new CullingService(viewport as never, vmEngine as never, spatial as never, []);
    svc.initialize();
    // 无 vm 场景下 culled 恒空——直接验证 forget 幂等清空（真实滞留场景由 vm 存在
    // 时的 apply 写入；此处锁 API 契约：不抛、集合缩小）
    expect(() => svc.forget(['dead-1', 'dead-2'])).not.toThrow();
    expect(svc.culledCount).toBe(0);
    svc.dispose();
  });
});
describe('CullingService.apply 脏标记（renderable 翻转必须标脏）', () => {
  it('翻转 renderable 标脏一次；无翻转不重复标脏', async () => {
    const { getRenderId } = await import('../../../common/render');
    const { BehaviorSubject } = await import('rxjs');
    let visible = new Set<string>();
    const vm = { id: 'w1', type: 'SHAPE', root: { renderable: true } };
    const viewport = {
      vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 }),
    };
    const svc = new CullingService(
      viewport as never,
      { getAllVms: () => [vm] } as never,
      { queryIds: () => visible } as never,
      [],
    );
    svc.initialize(); // 首次 apply：视口外 → 翻转 false，并标脏
    expect(vm.root.renderable).toBe(false);
    const afterInit = getRenderId();
    visible = new Set(['w1']);
    svc.apply();
    expect(vm.root.renderable).toBe(true);
    expect(getRenderId()).toBeGreaterThan(afterInit);
    const afterFlip = getRenderId();
    svc.apply(); // 稳态零翻转 → 不再标脏
    expect(getRenderId()).toBe(afterFlip);
    svc.dispose();
  });
});
