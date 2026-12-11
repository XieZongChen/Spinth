import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { createEngineForTest } from '../../helpers/createEngineForTest';
import { BoardStyleBrush } from '../../../board/api/boardStyleBrush';
import { extractStyleBrush, filterStylePatchForType } from '../../../platform/clipboard/styleBrush';
import type { IWidgetData } from '../../../types';

const shape = (id: string, extra: Record<string, unknown> = {}): IWidgetData =>
  ({
    id,
    type: 'SHAPE',
    zOrder: 'a' + id,
    shapeType: 'rect',
    x: 0,
    y: 0,
    width: 80,
    height: 50,
    text: '',
    ...extra,
  }) as unknown as IWidgetData;

const sticky = (id: string): IWidgetData =>
  ({
    id,
    type: 'STICKY',
    zOrder: 'a' + id,
    x: 100,
    y: 0,
    width: 80,
    height: 50,
    text: '',
    color: '#fff3b0',
  }) as unknown as IWidgetData;

describe('格式刷', () => {
  it('白名单不含几何/内容/结构；跨类型只落目标合法键', () => {
    const brush = extractStyleBrush(
      shape('s', { color: '#d1fae5', borderColor: '#123456', text: 'secret', rotation: 1 }),
    )!;
    expect(brush).not.toHaveProperty('text');
    expect(brush).not.toHaveProperty('rotation');
    expect(filterStylePatchForType(brush, 'STICKY')).toEqual({ color: '#d1fae5' });
    expect(filterStylePatchForType(brush, 'TEXT')).toEqual({});
  });

  it('批量粘贴单事务、类型过滤、跳过锁定', async () => {
    const e = await createEngineForTest('brush-' + Math.random().toString(36).slice(2, 8));
    e.engine.add(shape('src', { color: '#d1fae5', borderColor: '#123456', fontSize: 22 }));
    e.engine.add(sticky('st'));
    e.engine.add(shape('tg'));
    e.engine.getModelById('tg')!.update({ locked: true } as never);
    const selected$ = new BehaviorSubject(['src']);
    const brush = new BoardStyleBrush(
      e.engine,
      { selected$ } as never,
      { editable$: new BehaviorSubject(true) } as never,
      e.history,
    );
    try {
      expect(brush.copyStyleFromSelected()).toBe(true);
      selected$.next(['st', 'tg']);
      expect(brush.pasteStyleToSelected()).toBe(true);
      const st = e.engine.getModelById('st')!.toJSON() as unknown as Record<string, unknown>;
      const tg = e.engine.getModelById('tg')!.toJSON() as unknown as Record<string, unknown>;
      expect(st.color).toBe('#d1fae5');
      expect(st.fontSize).toBe(22);
      expect(tg.borderColor).toBeUndefined(); // 锁定目标零写
      expect(e.engine.getModelById('st')).toBeDefined();
    } finally {
      e.dispose();
    }
  });
});
