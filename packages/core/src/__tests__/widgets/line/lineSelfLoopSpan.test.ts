import { describe, expect, it } from 'vitest';
import { computeSelfLoopSpans, selfLoopSpanOf } from '../../../widgets/line/route/lineSelfLoopSpan';
import type { ILineAnchorData } from '../../../widgets/line/draw/lineQuickAddService';

/** 自环嵌套分档纯函数（docs/04-widgets-and-diagrams/flowchart.md；同边多线自动错开已于  B 取消） */

const line = (id: string, extra: Partial<ILineAnchorData>): ILineAnchorData & { id: string } =>
  ({
    id,
    startNodeId: null,
    endNodeId: null,
    startJoin: null,
    endJoin: null,
    points: [],
    lineType: 'ELBOWED',
    pinned: false,
    ...extra,
  }) as ILineAnchorData & { id: string };

describe('computeSelfLoopSpans', () => {
  it('双自环同边：id 字典序赋档 1/2；单自环不进表', () => {
    const a = line('958d', { startNodeId: 'N', endNodeId: 'N', startJoin: 'top', endJoin: 'top' });
    const b = line('f00a', { startNodeId: 'N', endNodeId: 'N', startJoin: 'top', endJoin: 'top' });
    const spread = computeSelfLoopSpans([a, b]);
    expect(spread.selfLoopSpan.get('958d')).toBe(1);
    expect(spread.selfLoopSpan.get('f00a')).toBe(2);
    const single = computeSelfLoopSpans([a]);
    expect(single.selfLoopSpan.size).toBe(0); // n=1 缺省
  });

  it('普通同边线不产生任何自环档（单点引出由 routeLinePoints 的 0.5 缺省保证）', () => {
    const a = line('LA', { startNodeId: 'N', startJoin: 'right' });
    const b = line('LB', { endNodeId: 'N', endJoin: 'right' });
    expect(computeSelfLoopSpans([a, b]).selfLoopSpan.size).toBe(0);
  });
});

describe('selfLoopSpanOf（预览查询 + live 覆写）', () => {
  // f00a 的 model 里 endNodeId 尚未写（拉线首帧：applyMove 的 update 在 route
  // 之后——live 覆写当帧锚定是首帧同源的关键，实测的滞后缺陷锁）
  const models = new Map([
    [
      '958d',
      {
        toJSON: () =>
          line('958d', { startNodeId: 'N', endNodeId: 'N', startJoin: 'top', endJoin: 'top' }),
      },
    ],
    [
      'f00a',
      { toJSON: () => line('f00a', { startNodeId: 'N', endNodeId: null, startJoin: 'top' }) },
    ],
  ]);
  const engine = { getModelById: (id: string) => models.get(id) };
  const vmEngine = {
    getAllVms: () => [
      { id: '958d', type: 'LINE' },
      { id: 'f00a', type: 'LINE' },
    ],
  };
  const live = {
    startNodeId: 'N',
    startJoin: 'top' as const,
    endNodeId: 'N',
    endJoin: 'top' as const,
    startPort: undefined,
    endPort: undefined,
  };

  it('live 覆写当帧锚定：被查线（f00a 首帧未落库）得正确外环档 2', () => {
    expect(selfLoopSpanOf(engine as never, vmEngine as never, 'f00a', live)).toBe(2);
  });

  it('查另一条线（958d）时 f00a 假定已落库（后帧场景）→ 内环档 1', () => {
    const settled = new Map(models);
    settled.set('f00a', {
      toJSON: () =>
        line('f00a', { startNodeId: 'N', endNodeId: 'N', startJoin: 'top', endJoin: 'top' }),
    });
    const eng = { getModelById: (id: string) => settled.get(id) };
    expect(selfLoopSpanOf(eng as never, vmEngine as never, '958d', live)).toBe(1);
  });

  it('live 也是 null 锚定（未命中控件帧）→ 不判自环，undefined 缺省 1', () => {
    const stale = { ...live, endNodeId: null, endJoin: null };
    expect(selfLoopSpanOf(engine as never, vmEngine as never, 'f00a', stale)).toBeUndefined();
  });
});
