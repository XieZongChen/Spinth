// @vitest-environment jsdom
/** RectEditor 边热区的短件让位（docs/04-widgets-and-diagrams/sequence-diagram.md）：热区厚度 =
 *  min(EDGE_HOT_SIZE, max(0, 屏幕边长 − 8))——两条对边的热区各伸入件内 t/2，按固定 10 算
 *  16px 高的激活条中段只剩 6px 可拖、缩放 ≤ 0.625× 时为 0（拖条身只会拖成缩放）。
 *  屏幕边长 ≥ 18px 的件逐值不变。桩与 rectEditorAxis.test 同款。 */
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IRect } from '../../../common/geometry';
import { RectEditorService } from '../../../platform/rectEditor/rectEditorService';

function makeHarness(rect: IRect, scale = 1, vertical = false) {
  const vmStub = {
    id: 'a1',
    type: 'ACTIVATION',
    getLocalRect: () => rect,
    getHostGeom: () => ({ rect, rotation: 0 }),
    getRotation: () => 0,
    applyResizePreview: vi.fn(),
    commitResize: vi.fn(),
    onStateChanged$: new Subject(),
    ...(vertical ? { resizeAxis: () => 'v' as const } : {}),
  };
  const svc = new RectEditorService(
    {
      viewport: {
        optionLayer: { addChild: () => {}, removeChild: () => {} },
        vpScale$: new BehaviorSubject(scale),
        vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 }),
        clientToWorld: (x: number, y: number) => ({ x, y }),
      } as never,
      vmEngine: { getVmById: () => vmStub } as never,
      selector: {
        selected$: new BehaviorSubject<string[]>(['a1']),
        dragMove$: new Subject<void>(),
        updateSelectionFrame: vi.fn(),
      } as never,
      engine: {
        getModelById: () => ({ capabilities: { resizable: true, rotatable: false } }),
      } as never,
      history: { stopCapturing: vi.fn() } as never,
    },
    {
      refLine: {
        snapForResize: vi.fn((r: IRect) => ({ rect: r })),
        hideMatches: vi.fn(),
      } as never,
    },
  );
  svc.initialize();
  return svc as unknown as {
    __edgeZones: Array<{ dir: string; thickness: number }>;
  };
}

const thicknessOf = (svc: { __edgeZones: Array<{ dir: string; thickness: number }> }) =>
  Object.fromEntries(svc.__edgeZones.map((z) => [z.dir, z.thickness]));

describe('RectEditor 边热区短件让位（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
  it('正常尺寸逐值不变：200×120 的件四条边热区都是 10 屏幕 px', () => {
    expect(thicknessOf(makeHarness({ x: 0, y: 0, width: 200, height: 120 }))).toEqual({
      n: 10,
      e: 10,
      s: 10,
      w: 10,
    });
    // 屏幕边长 18px 是临界：恰好还够 8px 中段
    expect(thicknessOf(makeHarness({ x: 0, y: 0, width: 18, height: 18 })).n).toBe(10);
  });

  it('最矮激活条 10×16（只沿纵轴缩放）：1× 下 n/s 热区收到 8，中段留出 8px 可拖', () => {
    expect(thicknessOf(makeHarness({ x: 295, y: 300, width: 10, height: 16 }, 1, true))).toEqual({
      n: 8,
      s: 8,
    });
  });

  it('缩放 0.5×（屏幕上 8px 高）：热区厚度 0、方向为空——只留四角；2× 恢复 10', () => {
    expect(makeHarness({ x: 295, y: 300, width: 10, height: 16 }, 0.5, true).__edgeZones).toEqual(
      [],
    );
    expect(thicknessOf(makeHarness({ x: 295, y: 300, width: 10, height: 16 }, 2, true))).toEqual({
      n: 5,
      s: 5,
    });
  });

  it('窄边同理：10px 宽的件（四边俱全）e/w 热区收到 2；中段 8px', () => {
    expect(thicknessOf(makeHarness({ x: 0, y: 0, width: 10, height: 120 }))).toEqual({
      n: 10,
      e: 2,
      s: 10,
      w: 2,
    });
  });
});
