import { describe, expect, it } from 'vitest';
import { stubPixiCanvasDocument } from '../helpers/pixiNodeEnv';

stubPixiCanvasDocument();

import { createDeferredSequenceLookup, createVmFactory } from '../../board/assembly/widgetRuntime';
import { WIDGET_REGISTRY } from '../../types';
import {
  delegatedAnchorHostsOf,
  isAnchorDelegate,
  resolveAnchorFollowHosts,
} from '../../traits/anchorDelegateTrait';
import { getAxisAnchor, isAxisHost } from '../../traits/axisHostTrait';
import {
  canQuickAddTarget,
  isConnectionPolicy,
  isConnectionTarget,
  isRouteObstacle,
} from '../../traits/connectionPolicyTrait';
import {
  isAnchoredConnectorData,
  isAxisMessage,
  isConnector,
  isConnectorType,
  isConnectorVm,
} from '../../traits/connectorTrait';
import { getResizeAxis, getResizeConstraint, isResizeShaped } from '../../traits/resizeShapedTrait';
import { getSelectionOutline, isSelectionOutline } from '../../traits/selectionOutlineTrait';
import { isInlineEditable } from '../../traits/inlineEditableTrait';

/**
 * 13 类真实 Vm × 运行时契约 Trait 守卫矩阵：
 * 锁定每类 Vm 实现的 Trait 集合与未实现时的默认回退行为，防止探针拆分后回归。
 */
describe('13 类真实 Vm 运行时契约 Trait 矩阵', () => {
  const ALL_TYPES = Object.keys(WIDGET_REGISTRY).sort();
  const factory = createVmFactory({
    textRender: null,
    imageTextures: { acquire: async () => ({ kind: 'missing' }) },
    vpScale: () => 1,
    sequence: createDeferredSequenceLookup(),
  });

  function withAllVms<T>(fn: (vms: Map<string, ReturnType<typeof factory.createVm>>) => T): T {
    const vms = new Map(ALL_TYPES.map((t) => [t, factory.createVm(t)]));
    try {
      return fn(vms);
    } finally {
      for (const vm of vms.values()) vm.dispose();
    }
  }

  it('IResizeShapedTrait：COMPARTMENT / LIFELINE / ACTIVATION 实现，仅 ACTIVATION 为纵轴单向缩放', () => {
    withAllVms((vms) => {
      const shaped = ALL_TYPES.filter((t) => isResizeShaped(vms.get(t)));
      expect(shaped).toEqual(['ACTIVATION', 'COMPARTMENT', 'LIFELINE']);
      for (const t of ALL_TYPES) {
        const vm = vms.get(t)!;
        expect(getResizeAxis(vm)).toBe(t === 'ACTIVATION' ? 'v' : null);
        expect(typeof getResizeConstraint(vm)).toBe(shaped.includes(t) ? 'function' : 'undefined');
      }
    });
    expect(isResizeShaped(null)).toBe(false);
    expect(getResizeAxis(undefined)).toBeNull();
    expect(getResizeConstraint(null)).toBeUndefined();
  });

  it('IConnectionPolicyTrait：7 类显式实现，其余按缺省策略（目标/快捷加号/障碍均为 true）回退', () => {
    withAllVms((vms) => {
      expect(ALL_TYPES.filter((t) => isConnectionPolicy(vms.get(t)))).toEqual([
        'ACTIVATION',
        'FRAME',
        'LIFELINE',
        'LINE',
        'PEN',
        'SHAPE',
        'SYMBOL',
      ]);
      expect(ALL_TYPES.filter((t) => !isConnectionTarget(vms.get(t)))).toEqual([
        'ACTIVATION',
        'LINE',
        'PEN',
      ]);
      expect(ALL_TYPES.filter((t) => !canQuickAddTarget(vms.get(t)))).toEqual([
        'ACTIVATION',
        'FRAME',
        'LIFELINE',
        'LINE',
        'PEN',
      ]);
      expect(ALL_TYPES.filter((t) => !isRouteObstacle(vms.get(t)))).toEqual([
        'ACTIVATION',
        'LIFELINE',
        'LINE',
        'PEN',
      ]);
    });
    expect(isConnectionTarget(null)).toBe(false);
    expect(canQuickAddTarget(null)).toBe(false);
    expect(isRouteObstacle(null)).toBe(false);
  });

  it('IAxisHostTrait / ISelectionOutlineTrait：仅 LIFELINE 实现', () => {
    withAllVms((vms) => {
      expect(ALL_TYPES.filter((t) => isAxisHost(vms.get(t)))).toEqual(['LIFELINE']);
      expect(ALL_TYPES.filter((t) => isSelectionOutline(vms.get(t)))).toEqual(['LIFELINE']);
      expect(getAxisAnchor(vms.get('SHAPE'))).toBeNull();
      expect(getSelectionOutline(vms.get('SHAPE'))).toBeNull();
    });
  });

  it('IAnchorDelegateTrait：仅 ACTIVATION 实现，未绑定时 resolveAnchorFollowHosts 返回 [] 而非 [id]', () => {
    withAllVms((vms) => {
      expect(ALL_TYPES.filter((t) => isAnchorDelegate(vms.get(t)))).toEqual(['ACTIVATION']);
      const act = vms.get('ACTIVATION')!;
      expect(resolveAnchorFollowHosts(act)).toEqual([]);
      expect(delegatedAnchorHostsOf(act)).toEqual([]);
      const shape = vms.get('SHAPE')!;
      expect(resolveAnchorFollowHosts(shape)).toEqual([shape.id]);
      expect(delegatedAnchorHostsOf(shape)).toEqual([]);
    });
  });

  it('IConnectorTrait：仅 LINE 实现，纯 Trait 守卫并统一锚定连线数据判定', () => {
    withAllVms((vms) => {
      expect(ALL_TYPES.filter((t) => isConnectorVm(vms.get(t)))).toEqual(['LINE']);
      expect(ALL_TYPES.filter((t) => isConnector(vms.get(t)))).toEqual(['LINE']);
      expect(ALL_TYPES.filter((t) => isConnectorType(t))).toEqual(['LINE']);
      expect(isAxisMessage(vms.get('LINE'))).toBe(false);
      expect(isAxisMessage(vms.get('SHAPE'))).toBe(false);
    });
    // 纯 Trait 守卫：无 Trait 方法的轻量对象不再按静态类型兜底
    expect(isConnector({ type: 'LINE' })).toBe(false);
    expect(isConnector({ type: 'SHAPE' })).toBe(false);
    expect(isConnector({ isAnchored: () => false, isAxisMessage: () => false })).toBe(true);
    expect(isAnchoredConnectorData({ type: 'LINE', startNodeId: 's1' })).toBe(true);
    expect(isAnchoredConnectorData({ type: 'LINE', startNodeId: null, endNodeId: null })).toBe(
      false,
    );
    expect(isAnchoredConnectorData({ type: 'SHAPE', startNodeId: 's1' })).toBe(false);
  });

  it('IInlineEditableTrait：仅 SHAPE / STICKY / SYMBOL / TEXT 实现并可产出有效编辑会话', () => {
    withAllVms((vms) => {
      const editable = ALL_TYPES.filter((t) => isInlineEditable(vms.get(t)));
      expect(editable).toEqual(['SHAPE', 'STICKY', 'SYMBOL', 'TEXT']);
      for (const t of editable) {
        const vm = vms.get(t)!;
        if (!isInlineEditable(vm)) continue;
        const session = vm.getEditSession({});
        expect(typeof session.style.fontSize).toBe('number');
        expect(typeof session.getRect).toBe('function');
        expect(typeof session.getContent).toBe('function');
        expect(typeof session.commit).toBe('function');
      }
    });
    expect(isInlineEditable(null)).toBe(false);
    expect(isInlineEditable(undefined)).toBe(false);
  });
});
