import { Graphics } from 'pixi.js';
import { hexToNum } from '../../common/color';
import { DASH_LENGTH, drawDashedRect } from '../../common/dashedStroke';
import type { IRect } from '../../common/geometry';
import { currentTextTheme } from '../../platform/textEngine/theme';
import type { ShapeData } from '../../types';
import { drawShapeDetails, drawShapePath } from './shapePath';
import { defaultTextColorForFill, resolveShapeStyle } from './shapeStyle';
import { drawShapeBadge } from './shapeBadge';

/** 图形底板绘制（自 shapeVm 抽出，保 < 400 行铁律）：路径/填充/描边/细节线/角标，
 *  纯 Graphics、无文字节点——编辑期只跳过文字重建，本函数仍按样式键重绘。 */

/** 实体卡片纯矢量轻投影（零 BlurFilter 开销，浅/深双主题同有层次） */
export const SHAPE_SHADOW_OFFSET_Y = 2;
export const SHAPE_SHADOW_COLOR = 0x0f172a;
export const SHAPE_SHADOW_ALPHA = 0.06;
export const SHAPE_SHADOW_DARK_COLOR = 0x000000;
export const SHAPE_SHADOW_DARK_ALPHA = 0.28;

/** 绘制实体卡片底影（无填充标注框不画投影，保持干净） */
export function drawShapeShadow(g: Graphics, s: ShapeData & IRect): void {
  g.clear();
  if (s.fill === 'none') return;
  drawShapePath(g, s.shapeType, s.width, s.height);
  const dark = currentTextTheme() === 'dark';
  g.fill({
    color: dark ? SHAPE_SHADOW_DARK_COLOR : SHAPE_SHADOW_COLOR,
    alpha: dark ? SHAPE_SHADOW_DARK_ALPHA : SHAPE_SHADOW_ALPHA,
  });
}

export function drawShapeGraphics(g: Graphics, s: ShapeData & IRect): void {
  g.clear();
  // 样式解析单源（docs/04-widgets-and-diagrams/flowchart.md）：缺省 = 派生边框色/宽 1/
  // 恒填充——老文档渲染逐字节不变
  const style = resolveShapeStyle(s);

  drawShapePath(g, s.shapeType, s.width, s.height);

  if (s.borderStyle === 'dashed') {
    // v8 Graphics 无原生虚线：先（可选）填充，再用点划线段描边；细节线
    // （内弧/双竖线）虚线边框同样绘制（G-10——此前只在 solid 分支画）
    if (style.fill) g.fill({ color: style.fillColor });
    g.setStrokeStyle({ width: style.strokeWidth, color: style.strokeColor, cap: 'round' });
    drawDashedRect(g, { x: 0, y: 0, width: s.width, height: s.height }, DASH_LENGTH);
    drawShapeDetails(g, s.shapeType, s.width, s.height, style.strokeColor, style.strokeWidth);
  } else {
    if (style.fill) g.fill({ color: style.fillColor });
    if (s.borderStyle !== 'none') {
      g.stroke({ width: style.strokeWidth, color: style.strokeColor });
      // 细节线（内弧/双竖线）——与外框同规格单独描边（shapePath 单源）
      drawShapeDetails(g, s.shapeType, s.width, s.height, style.strokeColor, style.strokeWidth);
    }
  }

  // 任务 / 子流程角标（docs/04-widgets-and-diagrams/bpmn.md）：边框色单源；无边框回退自适应字色
  if (s.badge) {
    const badgeColor =
      s.borderStyle !== 'none'
        ? style.strokeColor
        : hexToNum(defaultTextColorForFill(s.fill, s.color));
    drawShapeBadge(g, s.badge, s.width, s.height, badgeColor);
  }
}
