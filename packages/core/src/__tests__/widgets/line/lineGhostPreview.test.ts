import { Container } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { setTextTheme } from '../../../platform/textEngine/theme';
import { LineGhostPreview } from '../../../widgets/line/hover/lineGhostPreview';
import { resolveQuickAddSpec } from '../../../widgets/line/draw/quickAddProviders';

afterEach(() => setTextTheme('light'));

const rect = { x: 240, y: 120, width: 140, height: 72 };
const route = [
  { x: 160, y: 156 },
  { x: 240, y: 156 },
];

describe('LineGhostPreview（真实样式单源 + 半透明幽灵）', () => {
  it('SHAPE 续建：沿用源样式 spec、定位到落位 rect、整体半透明', () => {
    const parent = new Container();
    const preview = new LineGhostPreview(parent);
    const spec = resolveQuickAddSpec(
      {
        type: 'SHAPE',
        shapeType: 'round-rect',
        color: '#f5f3ff',
        borderColor: '#c4b5fd',
        borderWidth: 1.5,
      },
      'round-rect',
    );
    preview.showAt(rect, route, spec);
    expect(preview.visible).toBe(true);
    expect(preview.mode).toBe('rect');
    expect(preview.alpha).toBeGreaterThan(0.3);
    expect(preview.alpha).toBeLessThan(0.8);
    // 第 0 个子节点是连线 Graphics，第 1 个是平移到 rect 左上角的节点 Graphics
    const nodeG = preview.children[1]!;
    expect(nodeG.x).toBe(rect.x);
    expect(nodeG.y).toBe(rect.y);
    expect(nodeG.visible).toBe(true);
  });

  it('COMPARTMENT / STICKY / SYMBOL 及暗色模式均可按 spec 正常绘制', () => {
    const parent = new Container();
    const preview = new LineGhostPreview(parent);
    setTextTheme('dark');
    const compSpec = resolveQuickAddSpec(
      {
        type: 'COMPARTMENT',
        variant: 'entity',
        headerBg: '#eff6ff',
        borderColor: '#93c5fd',
        width: 220,
        height: 144,
      },
      'round-rect',
    );
    expect(() =>
      preview.showAt({ x: 300, y: 100, width: 220, height: 144 }, route, compSpec),
    ).not.toThrow();
    const stickySpec = resolveQuickAddSpec({ type: 'STICKY', color: '#fff3b0' }, 'round-rect');
    expect(() => preview.showAt(rect, route, stickySpec)).not.toThrow();
    const symSpec = resolveQuickAddSpec({ type: 'SYMBOL', symbol: 'net-server' }, 'round-rect');
    expect(() => preview.showAt(rect, route, symSpec)).not.toThrow();
  });

  it('showRoute 仅显示连线并隐藏节点层；hide 复位状态', () => {
    const parent = new Container();
    const preview = new LineGhostPreview(parent);
    preview.showAt(rect, route);
    preview.showRoute(route);
    expect(preview.mode).toBe('line');
    expect(preview.children[1]!.visible).toBe(false);
    preview.hide();
    expect(preview.visible).toBe(false);
    expect(preview.mode).toBeNull();
  });
});
