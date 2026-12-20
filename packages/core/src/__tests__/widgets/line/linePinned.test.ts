import { describe, expect, it, vi } from 'vitest';
import { pinKeepMiddle } from '../../../widgets/line/route/lineMath';
import { lineActionBarItems } from '../../../widgets/line/lineActionBar';
import { LINE_TYPE_OPTIONS } from '../../../widgets/line/lineOptions';
import { updateSelectedStyle } from '../../../board/commands/styleCommands';
import type { IBoardCommandHost } from '../../../board/api/boardHost';

/** pinned 路由（docs/03-render-and-interaction/connectors-and-routing.md）：两端锚点重贴、中间拐点保持，U 形不丢 */
describe('pinKeepMiddle pinned 路由（docs/03-render-and-interaction/connectors-and-routing.md）', () => {
  const pts = [
    { x: 10, y: 20 },
    { x: 10, y: 50 },
    { x: 100, y: 50 },
    { x: 200, y: 50 },
    { x: 200, y: 80 },
  ];

  it('两端锚点重贴、中间拐点保持（U 形不丢）', () => {
    const next = pinKeepMiddle(pts, { x: 15, y: 25 }, { x: 195, y: 75 });
    expect(next[0]).toEqual({ x: 15, y: 25 });
    expect(next[next.length - 1]).toEqual({ x: 195, y: 75 });
    expect(next.slice(1, -1)).toEqual(pts.slice(1, -1));
  });

  it('null 端不重贴', () => {
    const next = pinKeepMiddle(pts, null, { x: 195, y: 75 });
    expect(next[0]).toEqual({ x: 10, y: 20 });
    expect(next[next.length - 1]).toEqual({ x: 195, y: 75 });
  });
});

describe('pinned 折线的「恢复自动路由」入口（ActionBar 选项 + styleCommands 分流）', () => {
  it('仅 ELBOWED ∧ pinned ∧ 有锚定端时线型面板追加 reroute-auto；共享线型选项不变', () => {
    const pinned = lineActionBarItems({ lineType: 'ELBOWED', pinned: true, startNodeId: 'N1' });
    const typeItem = pinned.find((i) => i.id === 'lineType')!;
    expect(typeItem.options?.map((o) => o.id)).toEqual([
      'STRAIGHT',
      'ELBOWED',
      'CURVE',
      'reroute-auto',
    ]);
    const reroute = typeItem.options!.find((o) => o.id === 'reroute-auto')!;
    expect(reroute.action).toBe(true); // 面板收起不回焦（与标签编辑入口同款）
    expect(reroute.label).toBe('恢复自动路由');
    // 工具坞/flyout 共享的线型选项零污染
    expect(LINE_TYPE_OPTIONS.map((o) => o.id)).toEqual(['STRAIGHT', 'ELBOWED', 'CURVE']);
    for (const data of [
      { lineType: 'STRAIGHT', pinned: true, startNodeId: 'N1' },
      { lineType: 'ELBOWED', pinned: false, startNodeId: 'N1' },
      { lineType: 'ELBOWED', pinned: true },
    ]) {
      const item = lineActionBarItems(data).find((i) => i.id === 'lineType')!;
      expect(item.options?.map((o) => o.id)).toEqual(['STRAIGHT', 'ELBOWED', 'CURVE']);
    }
  });

  it('updateSelectedStyle 拦截：单事务调 rerouteLine、不写样式字段、收口一次', () => {
    const calls: string[] = [];
    let depth = 0;
    const model = { toJSON: () => ({}), update: vi.fn(() => calls.push('update')) };
    const host = {
      selector: { selected$: { value: ['L1'] } },
      viewport: { editable$: { value: true } },
      engine: {
        transact: (fn: () => void) => {
          depth++;
          try {
            fn();
          } finally {
            depth--;
          }
        },
        getModelById: () => model,
      },
      history: { stopCapturing: vi.fn() },
      lineService: {
        rerouteLine: vi.fn(() => {
          calls.push(`reroute@${depth}`);
        }),
      },
    } as unknown as IBoardCommandHost;
    updateSelectedStyle(host, { lineType: 'reroute-auto' });
    expect(calls).toEqual(['reroute@1']);
    expect(host.history?.stopCapturing).toHaveBeenCalledTimes(1);
    expect(model.update).not.toHaveBeenCalled();
  });
});
