import { Graphics } from 'pixi.js';
import { hexToNum } from '../../common/color';
import type { IRect } from '../../common/geometry';
import type { ShapeData } from '../../types';
import { drawShapeDetails, drawShapePath } from './shapePath';
import { defaultTextColorForFill, resolveShapeStyle } from './shapeStyle';
import { drawShapeBadge } from './shapeBadge';

/** 图形底板绘制（自 shapeVm 抽出，保 < 400 行铁律）：路径/填充/描边/细节线/角标，
 *  纯 Graphics、无文字节点——编辑期只跳过文字重建，本函数仍按样式键重绘。 */

/** 虚线规格：8px 实线 + 8px 间隔（既有设计视觉规格） */
const DASH = 8;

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
    drawDashedStroke(g, s, DASH);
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

/** 沿形状轮廓画虚线（矩形近似：按外框四边） */
function drawDashedStroke(g: Graphics, s: ShapeData & IRect, dash: number): void {
  const w = s.width;
  const h = s.height;
  const edges: Array<[number, number, number, number]> = [
    [0, 0, w, 0],
    [w, 0, w, h],
    [w, h, 0, h],
    [0, h, 0, 0],
  ];
  for (const [x1, y1, x2, y2] of edges) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(1, Math.floor(len / dash));
    for (let i = 0; i < n; i += 2) {
      const t1 = i / n;
      const t2 = Math.min((i + 1) / n, 1);
      g.moveTo(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
      g.lineTo(x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2);
      g.stroke();
    }
  }
}
