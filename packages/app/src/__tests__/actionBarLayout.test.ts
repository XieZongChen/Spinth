import { describe, expect, it } from 'vitest';
import {
  BAR_HEIGHT_EST,
  BAR_WIDTH_FALLBACK,
  computeBarLayout,
} from '../components/actionBar/actionBarLayout';

/** 操作栏定位几何真值表（docs/05-ui-and-platform/typography-and-a11y.md） */
const B = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe('computeBarLayout（操作栏定位几何）', () => {
  it('左边界夹取：选区靠左时 left 钳到 8', () => {
    const { left } = computeBarLayout({
      bounds: B(0, 200, 120, 80),
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(left, `左钳制应为 8（实际 ${left}）`).toBe(8);
  });

  it('右边界夹取：右边界不超过 areaW - barW - 8', () => {
    const { left } = computeBarLayout({
      bounds: B(700, 200, 120, 80), // 选区中心 760 → 居中落点远超右界
      barW: 300,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(left, `右钳制应为 844-300-8=536（实际 ${left}）`).toBe(536);
  });

  it('栏宽超过可视区 → 贴左（钳制下限兜底，不产生负坐标）', () => {
    const { left } = computeBarLayout({
      bounds: B(400, 200, 120, 80),
      barW: BAR_WIDTH_FALLBACK,
      areaW: 200, // 容器窄于栏宽
      type: 'SHAPE',
    });
    expect(left, `窄容器应贴左 8（实际 ${left}）`).toBe(8);
  });

  it('上方放不下 → 翻到选区下方（bounds.y + height + 12 + 底部让位 34）', () => {
    const { top } = computeBarLayout({
      bounds: B(100, 60, 120, 80), // aboveY = 60-12-40-34 = -26 < 4
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(top, `应翻到下方 60+80+12+34=186（实际 ${top}）`).toBe(186);
  });

  it('QUICK 类型让位 34：同几何下 LINE 能放上方、SHAPE 翻下', () => {
    // aboveY = 80-12-40-quickClear：quickClear=0 → 28 ≥ 4 放上方；
    // quickClear=34 → -6 < 4 翻下方
    const line = computeBarLayout({
      bounds: B(100, 80, 120, 60),
      barW: 320,
      areaW: 844,
      type: 'LINE',
    });
    const shape = computeBarLayout({
      bounds: B(100, 80, 120, 60),
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(line.top, 'LINE 无让位应悬上方（aboveY=28）').toBe(28);
    expect(shape.top, 'SHAPE 让位 34 放不下应翻下方（80+60+12+34=186）').toBe(186);
  });

  it('常规居中定位逐像素一致（回归锚点）', () => {
    // padL=padR=8，居中 250+60-160=150，右界 844-320-8=516
    const { left, top } = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(left, `居中应为 150（实际 ${left}）`).toBe(150);
    expect(top, `上方应为 300-12-40-34=214（实际 ${top}）`).toBe(214);
    expect(
      computeBarLayout({ bounds: B(250, 300, 120, 90), barW: 320, areaW: 844, type: 'SHAPE' })
        .placement,
    ).toBe('above');
  });

  // 栏高入参（docs/05-ui-and-platform/typography-and-a11y.md）：根字号放大时栏随 rem 变高，翻转判定改用实测
  it('barH 缺省等于 BAR_HEIGHT_EST（1x 真值不变）', () => {
    const input = {
      bounds: B(250, 300, 120, 90),
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    };
    expect(computeBarLayout(input)).toEqual(computeBarLayout({ ...input, barH: BAR_HEIGHT_EST }));
    expect(computeBarLayout(input).top).toBe(214);
  });

  it('barH=80：估算放得下、实测放不下 → 翻到选区下方', () => {
    // 估算 aboveY = 120-12-40-34 = 34 ≥ 4 悬上方；barH=80 → 120-12-80-34 = -6 < 4 → 120+60+12+34
    const input = {
      bounds: B(100, 120, 120, 60),
      barW: 320,
      areaW: 844,
      type: 'SHAPE',
    };
    expect(computeBarLayout(input).top, '估算高应悬上方').toBe(34);
    expect(computeBarLayout({ ...input, barH: 80 }).top, '实测 80 应翻到下方').toBe(226);
  });

  it('barH 参与上方落点：top = y - 12 - barH - 让位', () => {
    // 根字号 32px 时栏高约 74：300-12-74-34 = 180；仍用估算 40 会落在 214，
    // 74 高的栏底到 288，侵入快捷按钮的 34px 让位区
    const { top } = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 320,
      barH: 74,
      areaW: 844,
      type: 'SHAPE',
    });
    expect(top, `应为 300-12-74-34=180（实际 ${top}）`).toBe(180);
  });

  it('placement：上方可放为 above，顶部不足翻下为 below', () => {
    expect(
      computeBarLayout({ bounds: B(250, 300, 120, 90), barW: 320, areaW: 844, type: 'SHAPE' })
        .placement,
    ).toBe('above');
    expect(
      computeBarLayout({ bounds: B(100, 60, 120, 80), barW: 320, areaW: 844, type: 'SHAPE' })
        .placement,
    ).toBe('below');
  });

  it('SYMBOL / COMPARTMENT 上方同样让位 34', () => {
    for (const type of ['SYMBOL', 'COMPARTMENT']) {
      const { top } = computeBarLayout({
        bounds: B(250, 300, 120, 90),
        barW: 320,
        areaW: 844,
        type,
      });
      expect(top, `${type} 上方应让位 34`).toBe(214);
    }
  });

  it('FRAME 上方不让位，下翻让位 34', () => {
    const above = computeBarLayout({
      bounds: B(100, 100, 120, 80),
      barW: 320,
      areaW: 844,
      type: 'FRAME',
    });
    expect(above.top, 'FRAME 上方不应扣连接点让位').toBe(48);
    const flipped = computeBarLayout({
      bounds: B(100, 40, 120, 80),
      barW: 320,
      areaW: 844,
      type: 'FRAME',
    });
    expect(flipped.top, 'FRAME 下翻应让出底部泳道按钮 34').toBe(166);
  });

  it('topObstacles 横向相交触发提前下翻，中央空白保持悬上方', () => {
    const base = {
      bounds: B(100, 100, 120, 60),
      barW: 320,
      areaW: 844,
      type: 'LINE',
    };
    const blocked = computeBarLayout({
      ...base,
      topObstacles: [{ left: 0, right: 300, bottom: 60 }],
    });
    expect(blocked.top, '障碍相交且上方不够时翻下').toBe(172);
    const clear = computeBarLayout({
      ...base,
      topObstacles: [{ left: 400, right: 700, bottom: 60 }],
    });
    expect(clear.top, '障碍不相交时保持悬于上方').toBe(48);
  });

  it('areaH 夹取：下翻超出画布底边时夹回可视区', () => {
    const { top } = computeBarLayout({
      bounds: B(100, 60, 120, 80),
      barW: 320,
      barH: 40,
      areaW: 844,
      areaH: 180,
      topObstacles: [{ left: 0, right: 400, bottom: 50 }],
      type: 'LINE',
    });
    expect(top).toBe(132);
    expect(top + 40 + 8).toBeLessThanOrEqual(180);
  });

  it('lockedOnly：取消 QUICK/底部让位，解锁胶囊紧贴选区', () => {
    const above = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 120,
      areaW: 844,
      type: 'SHAPE',
      lockedOnly: true,
    });
    expect(above.top, '全锁 SHAPE 上方不让位 34：300-12-40=248').toBe(248);
    const flipped = computeBarLayout({
      bounds: B(100, 40, 120, 80),
      barW: 120,
      areaW: 844,
      type: 'FRAME',
      lockedOnly: true,
    });
    expect(flipped.top, '全锁 FRAME 下翻不让位 34：40+80+12=132').toBe(132);
  });

  it('leftObstacle 纵向相交：操作栏右移至抽屉右缘外 8px', () => {
    const { left, top } = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 320,
      areaW: 844,
      leftObstacle: { right: 260, top: 200, bottom: 300 },
      type: 'SHAPE',
    });
    expect(left, '抽屉右缘 260 + 8 = 268').toBe(268);
    expect(top, '纵向位置不变：300-12-40-34=214').toBe(214);
  });

  it('leftObstacle 纵向不相交：保持居中不右推', () => {
    const { left } = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 320,
      areaW: 844,
      leftObstacle: { right: 260, top: 300, bottom: 500 },
      type: 'SHAPE',
    });
    expect(left, '纵向区间 [214,254] 不相交 [300,500] → 保持居中 150').toBe(150);
  });

  it('leftObstacle 窄屏：右移后不越过右界', () => {
    const { left } = computeBarLayout({
      bounds: B(250, 300, 120, 90),
      barW: 320,
      areaW: 500,
      leftObstacle: { right: 300, top: 200, bottom: 400 },
      type: 'SHAPE',
    });
    expect(left, 'maxLeft = 500-320-8 = 172').toBe(172);
    expect(left + 320 + 8).toBeLessThanOrEqual(500);
  });
});
