import { describe, expect, it, vi } from 'vitest';
import { CompartmentVm } from '../../../widgets/compartment/compartmentVm';

const state = {
  id: 'c1',
  type: 'COMPARTMENT' as const,
  zOrder: 'a0',
  variant: 'class' as const,
  header: 'User',
  sections: ['- id', '+ save()'],
  color: '#ffffff',
  borderColor: '#1f2937',
  borderWidth: 1.5,
  x: 10,
  y: 20,
  width: 200,
  height: 132,
};

describe('CompartmentVm（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('几何/命中/布局探针与缩放整形', () => {
    const vm = new CompartmentVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(vm.getBounds()).toEqual({ x: 10, y: 20, width: 200, height: 132 });
    expect(vm.getLocalRect()).toEqual({ x: 10, y: 20, width: 200, height: 132 });
    expect(vm.hitTestPoint({ x: 100, y: 80 } as never)).toBe(true);
    expect(vm.hitTestPoint({ x: 1, y: 1 } as never)).toBe(false);
    expect(vm.partAt({ x: 10, y: 10 })).toBe('header');
    expect(vm.partAt({ x: 10, y: 40 })).toEqual({ section: 0 });
    expect(vm.layoutDebug.contentHeight).toBe(84);
    expect(
      vm.constrainResize(
        { x: 10, y: 20, width: 200, height: 132 },
        { x: 10, y: 20, width: 100, height: 50 },
        'se',
      ),
    ).toEqual({ x: 10, y: 20, width: 140, height: 72 });
  });

  it('手动缩放改高 → autoHeight:false；编辑态刷新不抛', () => {
    const vm = new CompartmentVm();
    const update = vi.fn();
    const updateRect = vi.fn();
    vm.setModel({
      update,
      updateRect,
      toJSON: () => ({ ...state }),
      yData: { observeDeep: vi.fn(), unobserveDeep: vi.fn() },
    } as never);
    vm.setState({ ...state });
    vm.flushUpdate();
    vm.setEditingPart('header');
    vm.setEditingPart(null);
    vm.commitResize(
      { x: 10, y: 20, width: 200, height: 132 },
      { x: 10, y: 20, width: 200, height: 180 },
    );
    expect(update).toHaveBeenCalledWith({ autoHeight: false });
  });

  it('entity 变体渲染/命中不抛；主题切换 refresh 可用', async () => {
    const { setTextTheme } = await import('../../../platform/textEngine/theme');
    const vm = new CompartmentVm();
    vm.setState({ ...state, variant: 'entity', sections: ['PK id uuid\nFK user_id uuid'] });
    vm.flushUpdate();
    setTextTheme('dark');
    vm.refresh();
    setTextTheme('light');
    expect(vm.partAt({ x: 10, y: 40 })).toEqual({ section: 0 });
  });
});
