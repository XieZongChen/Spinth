import { describe, expect, it } from 'vitest';
import { insetRectOf, shapeHeightFromTextHeight } from '../../../widgets/shape/shapeVm';

/** 图形内文字（docs/03-render-and-interaction/text-and-editing.md）：内接矩形数学（形状变体全覆盖） */

describe('insetRectOf 文字内接矩形（四型数学，既有设计 shapeTextCompute 行为）', () => {
  it('rect/round-rect：水平 14 / 垂直 10 内边距', () => {
    expect(insetRectOf('rect', 120, 80)).toEqual({ x: 14, y: 10, width: 92, height: 60 });
    expect(insetRectOf('round-rect', 120, 80)).toEqual(insetRectOf('rect', 120, 80));
  });

  it('ellipse：内接矩形 w/√2 × h/√2 居中', () => {
    const r = insetRectOf('ellipse', 100, 100);
    expect(r.width).toBeCloseTo(100 / Math.SQRT2, 6);
    expect(r.height).toBeCloseTo(100 / Math.SQRT2, 6);
    // 居中：x = (w - iw)/2
    expect(r.x).toBeCloseTo((100 - 100 / Math.SQRT2) / 2, 6);
  });

  it('diamond：半宽高中心箱', () => {
    expect(insetRectOf('diamond', 120, 80)).toEqual({ x: 30, y: 20, width: 60, height: 40 });
  });

  it('窄形状下限保护：maxWidth 至少 1（不产生非正宽）', () => {
    expect(insetRectOf('rect', 20, 80).width).toBeGreaterThanOrEqual(1);
  });
});

describe('triangle-up（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：下半中心箱 {w/4, h/2, w/2, h/2}', () => {
    expect(insetRectOf('triangle-up', 120, 80)).toEqual({ x: 30, y: 40, width: 60, height: 40 });
  });

  it('撑高公式 = textH×2（下半箱 h/2 ≥ textH 反解）', () => {
    expect(shapeHeightFromTextHeight('triangle-up', 60)).toBe(120);
  });
});

describe('triangle-down（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：上半中心箱 {w/4, 0, w/2, h/2}；撑高 textH×2', () => {
    expect(insetRectOf('triangle-down', 120, 80)).toEqual({ x: 30, y: 0, width: 60, height: 40 });
    expect(shapeHeightFromTextHeight('triangle-down', 60)).toBe(120);
  });
});

describe('parallelogram-right（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：{0.21w, 0.1h, 0.6w, 0.8h}；撑高 textH×1.25', () => {
    const r = insetRectOf('parallelogram-right', 200, 100);
    expect(r.x).toBeCloseTo(42, 6);
    expect(r.y).toBeCloseTo(10, 6);
    expect(r.width).toBeCloseTo(120, 6);
    expect(r.height).toBeCloseTo(80, 6);
    expect(shapeHeightFromTextHeight('parallelogram-right', 80)).toBe(100);
  });
});

describe('parallelogram-left（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('内接与公式与 right 同款（镜像只影响绘制，内接箱对称）', () => {
    expect(insetRectOf('parallelogram-left', 200, 100)).toEqual(
      insetRectOf('parallelogram-right', 200, 100),
    );
    expect(shapeHeightFromTextHeight('parallelogram-left', 80)).toBe(100);
  });
});

describe('eng-database 圆柱（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：两椭圆头之间（大形状 e=54 饱和；小形状 h×0.3 钳制）', () => {
    const big = insetRectOf('eng-database', 200, 300); // 300×0.3=90 > 54 → e=54
    expect(big).toEqual({ x: 14, y: 64, width: 172, height: 172 });
    const small = insetRectOf('eng-database', 120, 80); // 80×0.3=24 → e=24
    expect(small).toEqual({ x: 14, y: 34, width: 92, height: 12 });
  });

  it('撑高公式 = textH+108+20（两头 54 + 上下 padY）', () => {
    expect(shapeHeightFromTextHeight('eng-database', 60)).toBe(188);
  });
});

describe('eng-queue 滚筒（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：两端之间矩形身（端宽钳制同步；y=20 视觉边距）', () => {
    const r = insetRectOf('eng-queue', 200, 100); // 200×0.3=60 > 54 → e=54
    expect(r).toEqual({ x: 68, y: 20, width: 64, height: 60 });
    const small = insetRectOf('eng-queue', 120, 80); // 120×0.3=36 → e=36
    expect(small).toEqual({ x: 50, y: 20, width: 20, height: 40 });
  });

  it('撑高公式 = textH+40（纵向只有视觉边距）', () => {
    expect(shapeHeightFromTextHeight('eng-queue', 60)).toBe(100);
  });
});

describe('stadium 起止胶囊（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：左右各让半端帽；撑高 textH+20', () => {
    expect(insetRectOf('stadium', 120, 80)).toEqual({ x: 20, y: 10, width: 80, height: 60 });
    expect(shapeHeightFromTextHeight('stadium', 60)).toBe(80);
  });
});

describe('document 文档（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：底部让波浪 c；撑高 textH+38（波 18 + padY 20）', () => {
    expect(insetRectOf('document', 120, 80)).toEqual({ x: 14, y: 10, width: 92, height: 48 }); // c=min(18,12)=12 → 80-20-12
    expect(shapeHeightFromTextHeight('document', 60)).toBe(98);
  });
});

describe('hexagon 六边形（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：左右各让斜宽 c；撑高 textH+20', () => {
    expect(insetRectOf('hexagon', 120, 80)).toEqual({ x: 30, y: 10, width: 60, height: 60 }); // c=min(30,40)=30
    expect(shapeHeightFromTextHeight('hexagon', 60)).toBe(80);
  });
});

describe('predefined-process 子过程（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：左右各让双竖线带 d；撑高 textH+20', () => {
    expect(insetRectOf('predefined-process', 120, 80)).toEqual({
      x: 26,
      y: 10,
      width: 68,
      height: 60,
    }); // d=min(12,12)=12
    expect(shapeHeightFromTextHeight('predefined-process', 60)).toBe(80);
  });
});

describe('trapezoid-down 下梯形（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('内接与公式与上梯形同款（镜像只影响绘制）；撑高 textH+20', () => {
    expect(insetRectOf('trapezoid-down', 120, 80)).toEqual(insetRectOf('trapezoid-up', 120, 80));
    expect(shapeHeightFromTextHeight('trapezoid-down', 60)).toBe(80);
  });
});

describe('delay 延迟 D 形（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：右侧让弧侵食 h/4；撑高 textH+20', () => {
    expect(insetRectOf('delay', 120, 80)).toEqual({ x: 14, y: 10, width: 72, height: 60 }); // 120-28-80/4
    expect(shapeHeightFromTextHeight('delay', 60)).toBe(80);
  });

  it('侵蚀钳半宽：极端扁高下 inset 收敛不再无界收窄', () => {
    const half = (120 - 28) / 2; // 46
    expect(insetRectOf('delay', 120, 500).width).toBeCloseTo(half, 6);
    expect(insetRectOf('delay', 120, 1000).width).toBeCloseTo(half, 6); // 两轮 reflow 后稳定
    expect(insetRectOf('delay', 60, 240).width).toBeCloseTo(16, 6); // 小形状：min(60,16)=16
  });
});

describe('off-page 页连接（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：底部让尖区 c；撑高 textH+55（35+20）', () => {
    expect(insetRectOf('off-page', 120, 80)).toEqual({ x: 14, y: 10, width: 92, height: 32 }); // c=min(28,35)=28 → 80-20-28
    expect(shapeHeightFromTextHeight('off-page', 60)).toBe(115);
  });
});

describe('trapezoid-up 上梯形（流程图八型 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：左右各让半腰 c/2；撑高 textH+20', () => {
    expect(insetRectOf('trapezoid-up', 120, 80)).toEqual({ x: 26, y: 10, width: 68, height: 60 }); // c=min(24,40)=24 → x=14+12
    expect(shapeHeightFromTextHeight('trapezoid-up', 60)).toBe(80);
  });
});

describe('eng-file 缺角页（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：折角下方矩形（f 钳制同步）；撑高 textH+50+20', () => {
    const r = insetRectOf('eng-file', 200, 150); // 200×0.3=60 > 50 → f=50
    expect(r).toEqual({ x: 14, y: 60, width: 172, height: 80 });
    const small = insetRectOf('eng-file', 120, 80); // 120×0.3=36 → f=36
    expect(small).toEqual({ x: 14, y: 46, width: 92, height: 24 });
    expect(shapeHeightFromTextHeight('eng-file', 60)).toBe(130);
  });
});

describe('eng-folder 文件夹（12 型扩展 docs/04-widgets-and-diagrams/widget-system.md）', () => {
  it('insetRectOf：标签页下方矩形（t 钳制同步）；撑高 textH+40+20', () => {
    const r = insetRectOf('eng-folder', 200, 160); // 160×0.25=40 → t=40（恰饱和）
    expect(r).toEqual({ x: 14, y: 50, width: 172, height: 100 });
    const small = insetRectOf('eng-folder', 120, 80); // 80×0.25=20 → t=20
    expect(small).toEqual({ x: 14, y: 30, width: 92, height: 40 });
    expect(shapeHeightFromTextHeight('eng-folder', 60)).toBe(120);
  });
});
