import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';
import type { IBoardServices } from '../../board/api/boardHost';
import { nudgeSelected } from '../../board/commands/alignCommands';
import { composeCascadeLookup } from '../../widgets/sequence/sequenceCascade';

/**
 * 对齐/分布命令层守卫（docs/03-render-and-interaction/selection-and-transform.md）：
 * resolveAlignParticipant 单源（锚定线剔除 / 自由线 points 平移通道）、参与数
 * 不足 no-op、零 delta 省写、transact → 位移 → reattach → stopCapturing 时序
 * （急切重路由并入同一撤销项——undo 裂项家族）。纯函数数学由 alignOps.test
 * 覆盖，这里锁编排。桩法照 boardSdkCursorMode 先例（私有字段注入）。
 */

type Rect = { x: number; y: number; width: number; height: number };

function harness(sel: string[]) {
  const order: string[] = [];
  const vms: Record<string, unknown> = {};
  const models: Record<string, unknown> = {};
  const commitDrag = new Map<string, ReturnType<typeof vi.fn>>();
  const update = new Map<string, ReturnType<typeof vi.fn>>();

  const addShape = (id: string, b: Rect): void => {
    commitDrag.set(
      id,
      vi.fn(() => order.push(`commitDrag:${id}`)),
    );
    vms[id] = {
      id,
      type: 'SHAPE',
      getBounds: () => ({ ...b }),
      getLocalRect: () => ({ ...b }),
      getRotation: () => 0,
      commitDrag: commitDrag.get(id),
    };
  };
  /** anchored：任一端绑定 → resolver 应剔除；free：两端皆空 → points 平移通道 */
  const addLine = (
    id: string,
    opts: { anchoredTo?: string; points?: Array<[number, number]> },
  ): void => {
    const pts = opts.points ?? [
      [0, 0],
      [10, 0],
    ];
    const data = opts.anchoredTo
      ? { startNodeId: opts.anchoredTo, endNodeId: null, points: pts }
      : { startNodeId: null, endNodeId: null, points: pts };
    const xs = pts.map((p) => p[0]!);
    const ys = pts.map((p) => p[1]!);
    const bounds = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
    update.set(
      id,
      vi.fn((patch: Record<string, unknown>) =>
        order.push(`update:${id}:${JSON.stringify(patch)}`),
      ),
    );
    models[id] = { toJSON: () => ({ ...data }), update: update.get(id) };
    vms[id] = {
      id,
      type: 'LINE',
      isAnchored: () => Boolean(opts.anchoredTo),
      isAxisMessage: () => false,
      getBounds: () => ({ ...bounds }),
      getLocalRect: () => ({ ...bounds }),
      getRotation: () => 0,
    };
  };

  const transact = vi.fn((fn: () => void) => {
    order.push('transact:enter');
    fn();
    order.push('transact:exit');
  });
  const stopCapturing = vi.fn(() => order.push('stopCapturing'));
  const reattach = vi.fn((id: string) => order.push(`reattach:${id}`));

  const sdk = new BoardSDK();
  const services: Record<string, unknown> = {
    viewport: { editable$: new BehaviorSubject(true) },
    selector: { selected$: new BehaviorSubject(sel) },
    vmEngine: { getVmById: (id: string) => vms[id] },
    engine: { transact, getModelById: (id: string) => models[id] },
    history: { stopCapturing },
    lineService: { reattach, refreshLine: vi.fn() },
    cascade: {
      expandForCascade: (ids: string[]) => ids,
      reconcileParents: () => {},
    },
    group: { groupOf: () => undefined, membersOf: () => [] },
    sequence: { reconcileActivations: () => {} },
    duplicate: { reset: () => {} },
  };
  sdk.services = services as unknown as IBoardServices;

  return { sdk, services, order, transact, addShape, addLine, commitDrag, update, reattach };
}

describe('BoardSDK 对齐/分布命令层（编排桩）', () => {
  it('左对齐：基准元素零 delta 省写；时序 = transact 内位移、transact 后 reattach、最后 stopCapturing', () => {
    const h = harness(['A', 'B', 'C']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 200, y: 80, width: 50, height: 50 });
    h.addShape('C', { x: 300, y: 120, width: 50, height: 50 });
    h.sdk.commands.alignSelection('left');

    expect(h.commitDrag.get('A')).not.toHaveBeenCalled(); // 已在目标位——省写
    expect(h.commitDrag.get('B')).toHaveBeenCalledWith(
      { x: 200, y: 80, width: 50, height: 50 },
      -100,
      0,
    );
    expect(h.commitDrag.get('C')).toHaveBeenCalledWith(
      { x: 300, y: 120, width: 50, height: 50 },
      -200,
      0,
    );
    expect(h.order).toEqual([
      'transact:enter',
      'commitDrag:B',
      'commitDrag:C',
      'transact:exit',
      'reattach:B',
      'reattach:C',
      'stopCapturing',
    ]);
  });

  it('reattach 收 bounds+delta 纯算术（对齐无预览、root 停旧值——不可读 getBounds）', () => {
    const h = harness(['A', 'B']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 220, y: 60, width: 30, height: 40 });
    h.sdk.commands.alignSelection('left');
    expect(h.reattach).toHaveBeenCalledWith('B', {
      rect: { x: 100, y: 60, width: 30, height: 40 },
      rotation: 0,
    });
  });

  it('横向分布：两端不动（零 delta 省写）、中间元素等距化', () => {
    const h = harness(['A', 'B', 'C']);
    // 中心 125 / 205 / 425 → 等距化后 B 中心 275 → dx = +70；两端 dx=0
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 180, y: 140, width: 50, height: 50 });
    h.addShape('C', { x: 400, y: 60, width: 50, height: 50 });
    h.sdk.commands.distributeSelection('h');

    expect(h.commitDrag.get('A')).not.toHaveBeenCalled();
    expect(h.commitDrag.get('C')).not.toHaveBeenCalled();
    expect(h.commitDrag.get('B')).toHaveBeenCalledWith(
      { x: 180, y: 140, width: 50, height: 50 },
      70,
      0,
    );
    expect(h.transact).toHaveBeenCalledTimes(1);
  });

  it('resolver 单源：锚定线剔除不移动；自由线走 points 平移通道（不 commitDrag、不 reattach）', () => {
    const h = harness(['A', 'anchoredL', 'freeL']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addLine('anchoredL', { anchoredTo: 'host' });
    h.addLine('freeL', {
      points: [
        [250, 10],
        [260, 20],
      ],
    });
    h.sdk.commands.alignSelection('left');

    // 锚定线：resolver 返 null——模型零触碰
    expect(h.update.get('anchoredL')).not.toHaveBeenCalled();
    // 自由线：dx = 100 - 250 = -150 → update({points: 平移后})
    expect(h.update.get('freeL')).toHaveBeenCalledWith({
      points: [
        [100, 10],
        [110, 20],
      ],
    });
    // A 是基准（dx=0 省写）；自由线不 reattach（位置由 points 通道自持）
    expect(h.reattach).not.toHaveBeenCalled();
  });

  it('参与数不足整体 no-op：单选对齐 / 2 选分布 / 锚定线剔除后仅剩 1 参与者', () => {
    const h1 = harness(['A']);
    h1.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h1.sdk.commands.alignSelection('left');
    expect(h1.transact).not.toHaveBeenCalled();

    const h2 = harness(['A', 'B']);
    h2.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h2.addShape('B', { x: 200, y: 80, width: 50, height: 50 });
    h2.sdk.commands.distributeSelection('h');
    expect(h2.transact).not.toHaveBeenCalled();

    const h3 = harness(['A', 'anchoredL']);
    h3.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h3.addLine('anchoredL', { anchoredTo: 'host' });
    h3.sdk.commands.alignSelection('left');
    expect(h3.transact).not.toHaveBeenCalled();
  });

  it('组折叠（docs/03-render-and-interaction/selection-and-transform.md）：整组在集并为单参与体——delta 同值摊回每成员，相对位置不变', () => {
    const h = harness(['A', 'B', 'C']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 200, y: 80, width: 50, height: 50 });
    h.addShape('C', { x: 300, y: 120, width: 50, height: 50 });
    const w = h.services;
    w.group = {
      groupOf: (id: string) => (id === 'B' || id === 'C' ? 'G1' : undefined),
      membersOf: (g: string) => (g === 'G1' ? ['B', 'C'] : []),
    };
    h.sdk.commands.alignSelection('left');

    // 参与体 = A 与 G1(union x=200..350)：G1 整体 dx = 100 - 200 = -100，
    // 摊回 B/C 同值——组内相对位置（B→C 间距 100）不变
    expect(h.commitDrag.get('B')).toHaveBeenCalledWith(
      { x: 200, y: 80, width: 50, height: 50 },
      -100,
      0,
    );
    expect(h.commitDrag.get('C')).toHaveBeenCalledWith(
      { x: 300, y: 120, width: 50, height: 50 },
      -100,
      0,
    );
    expect(h.reattach).toHaveBeenCalledWith('B', expect.anything());
    expect(h.reattach).toHaveBeenCalledWith('C', expect.anything());
  });

  it('Alt 部分在集：组员按单体参与（不折叠），delta 只动选中者', () => {
    const h = harness(['A', 'B']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 200, y: 80, width: 50, height: 50 });
    h.addShape('C', { x: 300, y: 120, width: 50, height: 50 }); // G1 未选中的另一成员
    const w = h.services;
    w.group = {
      groupOf: (id: string) => (id === 'B' || id === 'C' ? 'G1' : undefined),
      membersOf: (g: string) => (g === 'G1' ? ['B', 'C'] : []),
    };
    h.sdk.commands.alignSelection('left');

    expect(h.commitDrag.get('B')).toHaveBeenCalledWith(
      { x: 200, y: 80, width: 50, height: 50 },
      -100,
      0,
    );
    expect(h.commitDrag.get('C')).not.toHaveBeenCalled(); // 不在集不被带动
  });

  it('容器剔除参与集（docs/04-widgets-and-diagrams/containers-and-frames.md）：FRAME 返 null，剩 1 参与者整体 no-op', () => {
    const h = harness(['F', 'A']);
    const ACommit = vi.fn();
    // 覆写 vm 表：F = 容器（resolver 剔除）、A = 唯一普通参与者 → 参与数 <2 no-op
    h.services.vmEngine = {
      getVmById: (id: string) =>
        ({
          F: {
            id: 'F',
            type: 'FRAME',
            getBounds: () => ({ x: 0, y: 0, width: 400, height: 300 }),
            getLocalRect: () => ({ x: 0, y: 0, width: 400, height: 300 }),
            getRotation: () => 0,
          },
          A: {
            id: 'A',
            type: 'SHAPE',
            getBounds: () => ({ x: 100, y: 100, width: 50, height: 50 }),
            getLocalRect: () => ({ x: 100, y: 100, width: 50, height: 50 }),
            getRotation: () => 0,
            commitDrag: ACommit,
          },
        })[id],
    };
    h.sdk.commands.alignSelection('left');
    expect(h.transact).not.toHaveBeenCalled(); // 剔除后仅剩 A——no-op
    expect(ACommit).not.toHaveBeenCalled();
  });
});

describe('nudgeSelected 容器级联与事务内归属（docs/04-widgets-and-diagrams/containers-and-frames.md）', () => {
  it('微移展开带子：容器与子各自位移，同事务内对展开前选区判父', () => {
    const order: string[] = [];
    const commitDrag = new Map<string, ReturnType<typeof vi.fn>>();
    const mk = (id: string, type: string, r: Rect) => {
      commitDrag.set(
        id,
        vi.fn(() => order.push(`commitDrag:${id}`)),
      );
      return {
        id,
        type,
        getBounds: () => ({ ...r }),
        getLocalRect: () => ({ ...r }),
        getRotation: () => 0,
        commitDrag: commitDrag.get(id),
      };
    };
    const frameR = { x: 0, y: 0, width: 400, height: 300 };
    const childR = { x: 10, y: 40, width: 50, height: 50 };
    const vms: Record<string, unknown> = {
      F: mk('F', 'FRAME', frameR),
      C: mk('C', 'SHAPE', childR),
    };
    const models: Record<string, unknown> = {
      F: { toJSON: () => ({ id: 'F', type: 'FRAME', ...frameR }) },
      C: { toJSON: () => ({ id: 'C', type: 'SHAPE', ...childR, parentId: 'F' }) },
    };
    const transact = vi.fn((fn: () => void) => {
      order.push('transact:enter');
      fn();
      order.push('transact:exit');
    });
    const reconcileParents = vi.fn((ids: string[], rectOf: (id: string) => Rect) => {
      order.push(`reconcile:${ids.join(',')}`);
      order.push(`rectOfF:${JSON.stringify(rectOf('F'))}`);
    });
    const sdk = new BoardSDK();
    const services: Record<string, unknown> = {
      viewport: { editable$: new BehaviorSubject(true) },
      selector: { selected$: new BehaviorSubject(['F']) },
      vmEngine: { getVmById: (id: string) => vms[id] },
      engine: { transact, getModelById: (id: string) => models[id] },
      history: { stopCapturing: vi.fn() },
      cascade: {
        expandForCascade: (ids: string[]) => ids.flatMap((i) => (i === 'F' ? ['F', 'C'] : [i])),
        reconcileParents,
      },
      group: { groupOf: () => undefined, membersOf: () => [] },
      sequence: { reconcileActivations: () => {} },
      lineService: { reattach: () => {}, refreshLine: () => {} },
      duplicate: { reset: () => {} },
    };
    sdk.services = services as unknown as IBoardServices;

    nudgeSelected(sdk.services!, 10, 0, false);
    // 展开：容器与子各 commitDrag（dx=10）；归属判定对展开前 ['F']
    expect(commitDrag.get('F')).toHaveBeenCalledWith(frameR, 10, 0);
    expect(commitDrag.get('C')).toHaveBeenCalledWith(childR, 10, 0);
    expect(reconcileParents).toHaveBeenCalledTimes(1);
    expect(order[0]).toBe('transact:enter');
    expect(order.at(-1)).toBe('transact:exit'); // 归属在事务内（stopCapturing 之前）
    // rectOf('F') = localRect(0,0,400,300) + (10,0)——事务内 state 是位移前值
    expect(order).toContain('rectOfF:{"x":10,"y":0,"width":400,"height":300}');
  });

  it('级联查找无容器归属：只移选中件、不判父', () => {
    const commitDrag = vi.fn();
    const vms = {
      A: {
        id: 'A',
        type: 'SHAPE',
        getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
        getLocalRect: () => ({ x: 0, y: 0, width: 10, height: 10 }),
        getRotation: () => 0,
        commitDrag,
      },
    };
    const sdk = new BoardSDK();
    sdk.services = {
      viewport: { editable$: new BehaviorSubject(true) },
      selector: { selected$: new BehaviorSubject(['A']) },
      vmEngine: { getVmById: (id: string) => vms[id as keyof typeof vms] },
      engine: { transact: (fn: () => void) => fn(), getModelById: () => undefined },
      history: { stopCapturing: vi.fn() },
      cascade: {
        expandForCascade: (ids: string[]) => ids,
        reconcileParents: () => {},
      },
      group: { groupOf: () => undefined, membersOf: () => [] },
      sequence: { reconcileActivations: () => {} },
      lineService: { reattach: () => {}, refreshLine: () => {} },
      duplicate: { reset: () => {} },
    } as unknown as IBoardServices;
    nudgeSelected(sdk.services!, 1, 0, false);
    expect(commitDrag).toHaveBeenCalledTimes(1);
  });
});

describe('随行件与条边让位（docs/04-widgets-and-diagrams/sequence-diagram.md G-11 / §9.6 陷阱 9）', () => {
  type H = ReturnType<typeof harness>;
  const inject = (h: H): Record<string, unknown> => h.services;
  const vmOf = (h: H, id: string): Record<string, unknown> =>
    (inject(h).vmEngine as { getVmById(id: string): Record<string, unknown> }).getVmById(id);

  it('对齐：生命线参与时，随行激活条按宿主 delta 同事务位移；绑定判定对参与体重跑，rectOf 全算术', () => {
    const h = harness(['L1', 'S']);
    const lifeline = { x: 300, y: 100, width: 120, height: 600 };
    const bar = { x: 355, y: 300, width: 10, height: 80 };
    const base = { x: 100, y: 100, width: 50, height: 50 };
    h.addShape('L1', lifeline);
    h.addShape('S', base); // 对齐基准（左沿最小，零 delta）
    h.addShape('B1', bar); // 未选中的随行条
    const w = inject(h);
    w.cascade = {
      expandForCascade: (ids: string[]) => ids.flatMap((i) => [i, ...(i === 'L1' ? ['B1'] : [])]),
      reconcileParents: () => {},
    };
    const reconcileActivations = vi.fn(() => h.order.push('reconcileSeq'));
    w.sequence = { reconcileActivations };

    h.sdk.commands.alignSelection('left'); // L1 左沿 300 → 100

    expect(h.commitDrag.get('L1')).toHaveBeenCalledWith(lifeline, -200, 0);
    expect(h.commitDrag.get('B1')).toHaveBeenCalledWith(bar, -200, 0); // 随宿主同 delta
    expect(reconcileActivations).toHaveBeenCalledTimes(1);
    const [ids, rectOf] = reconcileActivations.mock.calls[0]! as unknown as [
      string[],
      (id: string) => Rect,
    ];
    expect(ids).toEqual(['L1']); // 只判有位移的参与体（展开前选区；随行件不判）
    expect(rectOf('L1')).toEqual({ x: 100, y: 100, width: 120, height: 600 }); // 初值 + delta
    expect(rectOf('B1')).toEqual({ x: 155, y: 300, width: 10, height: 80 }); // 随行件同款算术
    expect(rectOf('S')).toEqual(base); // 零 delta 参与体 = 当前矩形
    // 随行位移与绑定判定都在事务内；重路由与关窗在外
    expect(h.order).toEqual([
      'transact:enter',
      'commitDrag:L1',
      'commitDrag:B1',
      'reconcileSeq',
      'transact:exit',
      'reattach:L1',
      'stopCapturing',
    ]);
  });

  /** 与组合根同款的级联查找（composeCascadeLookup）：reconcileParents 内部依次调
   *  容器归属与激活条绑定重判——微移的绑定重判经它生效，命令层不另开入口 */
  function composedCascade(h: H) {
    const frame = {
      isFrame: () => false,
      childIds: () => [] as string[],
      expandForCascade: (ids: string[]) => ids,
      reconcileParents: vi.fn(() => h.order.push('reconcileFrame')),
      adoptByLanding: () => {},
      computeLayerClamps: () => [] as Array<{ id: string; zOrder: string }>,
      createMarqueeFrameFilter: () => null,
    };
    const seq = {
      expandActivations: (ids: string[]) =>
        ids.flatMap((i) => [...(i === 'L1' ? ['B1'] : []), ...(i === 'L2' ? ['B2'] : [])]),
      barsOf: () => [] as string[],
      reconcileActivations: vi.fn(() => h.order.push('reconcileSeq')),
      adoptActivationsByLanding: () => {},
      onHostGeomChanged: () => {},
    };
    return { lookup: composeCascadeLookup(frame as never, seq as never), seq };
  }

  it('微移（线身上下键）：生命线参与时随行激活条按宿主 delta 同事务位移；绑定重判经级联查找、在关窗之前（§7.2 线身上下键行）', () => {
    const h = harness(['L1']);
    const lifeline = { x: 300, y: 100, width: 120, height: 600 };
    const bar = { x: 355, y: 300, width: 10, height: 80 };
    const base = { x: 100, y: 100, width: 50, height: 50 };
    h.addShape('L1', lifeline);
    h.addShape('S', base); // 未选中的旁观件
    h.addShape('B1', bar); // 未选中的随行条
    const w = inject(h);
    const { lookup, seq } = composedCascade(h);
    w.cascade = lookup;

    nudgeSelected(h.sdk.services!, 3, 10, false);

    expect(h.commitDrag.get('L1')).toHaveBeenCalledWith(lifeline, 3, 10);
    expect(h.commitDrag.get('B1')).toHaveBeenCalledWith(bar, 3, 10); // 随宿主同 delta
    expect(seq.reconcileActivations).toHaveBeenCalledTimes(1);
    const [ids, rectOf] = seq.reconcileActivations.mock.calls[0]! as unknown as [
      string[],
      (id: string) => Rect,
    ];
    expect(ids).toEqual(['L1']); // 只判展开前选区（随行条不判）
    expect(rectOf('L1')).toEqual({ x: 303, y: 110, width: 120, height: 600 }); // 初值 + delta
    expect(rectOf('B1')).toEqual({ x: 358, y: 310, width: 10, height: 80 }); // 随行件同款算术
    expect(rectOf('S')).toEqual(base); // 未位移的件 = 当前矩形
    // 随行位移与绑定判定都在事务内、关窗之前
    expect(h.order).toEqual([
      'transact:enter',
      'commitDrag:L1',
      'commitDrag:B1',
      'reconcileFrame',
      'reconcileSeq',
      'transact:exit',
      'stopCapturing',
    ]);
  });

  it('微移：选区里是激活条自己（绑定到未选中的生命线）——归中判定对它重跑，rectOf = 初值 + delta', () => {
    const h = harness(['B1']);
    const bar = { x: 355, y: 300, width: 10, height: 80 };
    h.addShape('B1', bar);
    h.addShape('L1', { x: 300, y: 100, width: 120, height: 600 }); // 未选中的宿主
    const w = inject(h);
    const { lookup, seq } = composedCascade(h);
    w.cascade = lookup;

    nudgeSelected(h.sdk.services!, 3, 0, false);

    expect(h.commitDrag.get('B1')).toHaveBeenCalledWith(bar, 3, 0);
    const [ids, rectOf] = seq.reconcileActivations.mock.calls[0]! as unknown as [
      string[],
      (id: string) => Rect,
    ];
    expect(ids).toEqual(['B1']);
    expect(rectOf('B1')).toEqual({ x: 358, y: 300, width: 10, height: 80 });
    expect(h.order.indexOf('reconcileSeq')).toBeGreaterThan(h.order.indexOf('commitDrag:B1'));
    expect(h.order.indexOf('reconcileSeq')).toBeLessThan(h.order.indexOf('stopCapturing'));
  });

  it('激活条自身参与对齐：急刻重路由打到它绑定的生命线（宿主未动，几何取宿主自己的）', () => {
    const h = harness(['B1', 'S']);
    const bar = { x: 155, y: 300, width: 10, height: 80 };
    h.addShape('B1', bar);
    h.addShape('S', { x: 300, y: 100, width: 50, height: 50 });
    h.addShape('L1', { x: 100, y: 100, width: 120, height: 600 }); // 未选中的宿主
    const hostGeom = { rect: { x: 100, y: 100, width: 120, height: 600 }, rotation: 0 };
    vmOf(h, 'L1').getHostGeom = () => hostGeom;
    vmOf(h, 'B1').anchorFollowHosts = () => ['L1'];
    const w = inject(h);
    w.cascade = { expandForCascade: (ids: string[]) => ids, reconcileParents: () => {} };
    w.sequence = { reconcileActivations: vi.fn() };
    const reattach = (w.lineService as { reattach: ReturnType<typeof vi.fn> }).reattach;

    h.sdk.commands.alignSelection('top'); // B1 顶 300 → 100
    expect(h.commitDrag.get('B1')).toHaveBeenCalledWith(bar, 0, -200);
    expect(reattach).toHaveBeenCalledWith('L1', hostGeom);
  });

  it('级联与时序空实现：对齐只动参与体', () => {
    const h = harness(['A', 'B']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    h.addShape('B', { x: 200, y: 80, width: 50, height: 50 });
    h.sdk.commands.alignSelection('left');
    expect(h.commitDrag.get('B')).toHaveBeenCalledTimes(1);
    expect(h.order).toEqual([
      'transact:enter',
      'commitDrag:B',
      'transact:exit',
      'reattach:B',
      'stopCapturing',
    ]);
  });

  it('微移：带宿主探针的件重路由其宿主、轴消息按锚点重算——都在 stopCapturing 之前', () => {
    const h = harness(['B1', 'M']);
    const bar = { x: 155, y: 300, width: 10, height: 80 };
    h.addShape('B1', bar);
    h.addLine('M', {
      anchoredTo: 'L1',
      points: [
        [130, 340],
        [400, 340],
      ],
    });
    h.addShape('L1', { x: 100, y: 100, width: 120, height: 600 });
    const hostGeom = { rect: { x: 100, y: 100, width: 120, height: 600 }, rotation: 0 };
    vmOf(h, 'L1').getHostGeom = () => hostGeom;
    vmOf(h, 'B1').anchorFollowHosts = () => ['L1'];
    vmOf(h, 'M').isAxisMessage = () => true;
    vmOf(h, 'M').commitDrag = vi.fn(); // 真实 LineVm 有 commitDrag（dy = 0 时零写）
    const w = inject(h);
    const refreshLine = vi.fn((id: string) => h.order.push(`refresh:${id}`));
    (w.lineService as Record<string, unknown>).refreshLine = refreshLine;

    nudgeSelected(h.sdk.services!, 0, 10, false);

    expect(h.commitDrag.get('B1')).toHaveBeenCalledWith(bar, 0, 10);
    expect(h.order).toEqual([
      'transact:enter',
      'commitDrag:B1',
      'transact:exit',
      'reattach:L1',
      'refresh:M',
      'stopCapturing',
    ]);
  });

  it('微移：不带探针的普通件不触发急切重路由（既有行为不变）', () => {
    const h = harness(['A']);
    h.addShape('A', { x: 100, y: 100, width: 50, height: 50 });
    nudgeSelected(h.sdk.services!, 1, 0, false);
    expect(h.reattach).not.toHaveBeenCalled();
  });
});
