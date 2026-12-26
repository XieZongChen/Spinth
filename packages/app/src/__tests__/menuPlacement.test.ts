import { describe, expect, it } from 'vitest';
import { estimateMenuSize, placeMenu } from '../components/menus/menuPlacement';

/** 右键菜单定位真值表（docs/05-ui-and-platform/typography-and-a11y.md） */
const DESKTOP = { width: 1440, height: 900 };
const STAGE_MENU = { width: 216, height: 159 }; // 画布菜单：4 项 + 1 分隔

describe('placeMenu（右键菜单翻转 + 四面夹取）', () => {
  it('右缘放不下 → 翻到锚点左侧，纵向原样', () => {
    // 1300 + 216 = 1516 > 1440 → left = 1300 - 216 = 1084（在 [8, 1216] 内）
    const p = placeMenu({
      anchor: { x: 1300, y: 100 },
      size: STAGE_MENU,
      viewport: DESKTOP,
    });
    expect(p).toEqual({ left: 1084, top: 100 });
  });

  it('下缘放不下 → 翻到锚点上方', () => {
    // 850 + 236 = 1086 > 900 → top = 850 - 236 = 614（在 [8, 656] 内）
    const p = placeMenu({
      anchor: { x: 100, y: 850 },
      size: { width: 216, height: 236 },
      viewport: DESKTOP,
    });
    expect(p).toEqual({ left: 100, top: 614 });
  });

  it('左边界夹取：贴左时 left 钳到 8', () => {
    const p = placeMenu({
      anchor: { x: 2, y: 100 },
      size: STAGE_MENU,
      viewport: DESKTOP,
    });
    expect(p.left, `应为 8（实际 ${p.left}）`).toBe(8);
  });

  it('右边界夹取：不翻转但右缘越过留白 → 钳到 viewport - 8 - 宽', () => {
    // 625 + 216 = 841 ≤ 844 不翻转；右界 844 - 8 - 216 = 620
    const p = placeMenu({
      anchor: { x: 625, y: 50 },
      size: STAGE_MENU,
      viewport: { width: 844, height: 600 },
    });
    expect(p.left, `应为 620（实际 ${p.left}）`).toBe(620);
  });

  it('面板宽/高于可视区 → 贴左/上限（不产生负坐标，超出由面板滚动承接）', () => {
    const p = placeMenu({
      anchor: { x: 150, y: 300 },
      size: { width: 216, height: 700 },
      viewport: { width: 200, height: 640 },
    });
    expect(p).toEqual({ left: 8, top: 8 });
  });
});

describe('estimateMenuSize（首帧估算）', () => {
  it('估算公式：宽 216，高 = 项×34 + 分隔×9 + 间距×2 + 14', () => {
    // 两组值同时等于根字号 16px 下的实测面板盒（画布菜单 216×167、元素菜单 216×250）
    expect(estimateMenuSize(4, 1)).toEqual({ width: 216, height: 167 });
    expect(estimateMenuSize(6, 2)).toEqual({ width: 216, height: 250 });
  });
});
