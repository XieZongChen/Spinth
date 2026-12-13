import type { Container } from 'pixi.js';
import { LineGraphicsOverlay } from '../hover/lineGraphicsOverlay';
import type { IHostGeom } from '../../../common/geometry';
import { anchorDotCenter, ANCHOR_JOINS, anchorOf, type IPt } from '../route/lineMath';

/**
 * line 工具悬停连接点指示器（docs/03-render-and-interaction/connectors-and-routing.md）：悬停对象渲染四边中点
 * 蓝色圆点（参考同款），提示可锚定的位置与所在边。挂 optionLayer、
 * eventMode none（不参与命中）、随 markRender 按需渲染。
 */

/** 功能蓝（选区语言同源，docs/03-render-and-interaction/selection-and-transform.md）+ 白描边（任意填充上可见）。
 *  导出共用：连线端点手柄（lineEndpointHandles）与快捷创建点同一套圆点样式，
 *  单点定义防两处漂移（用户拍板统一）。 */
export const ANCHOR_COLOR = 0x2878ff;
export const RING_COLOR = 0xffffff;
export const DOT_RADIUS = 4;

export { ANCHOR_DOT_OFFSET } from '../route/lineMath';

export class LineAnchorIndicator extends LineGraphicsOverlay {
  constructor(parent: Container) {
    super(parent);
  }

  /**
   * 显示连接点（世界坐标 = stage 坐标）：
   * - anchors = outlineAnchorsOf 轮廓锚点集合（与快照/抓取/落线起点同源，
   *   docs/04-widgets-and-diagrams/flowchart.md 第 3 层）；元素缺失时回退 bbox anchorOf；
   * - 默认（选中态快速创建点）：锚点**外** 24px——避开边缘缩放热区，与抓取
   *   判定（dotCenter）/ 快捷创建快照同一坐标（历史上默认值写反过：点位画在
   *   边中点、抓取却按外移点判定的隐形错位，修正）；
   * - outside=false（连线工具的目标反馈）：**紧贴锚点**（两套逻辑不同，docs/03-render-and-interaction/connectors-and-routing.md）；
   * activeIndex = 光标最近连接点（放大高亮——指示器本身 eventMode none，
   * 用视觉响应替代 hover 态）。
   */
  show(
    anchors: readonly IPt[],
    geom: IHostGeom,
    activeIndex: number | null = null,
    opts?: { outside?: boolean },
  ): void {
    this.g.clear();
    ANCHOR_JOINS.forEach((j, i) => {
      const a = anchors[i] ?? anchorOf(geom.rect, j, geom.rotation);
      const p = opts?.outside === false ? a : anchorDotCenter(a, j, geom.rotation, 1);
      this.dot(p, i === activeIndex ? DOT_RADIUS + 2 : DOT_RADIUS);
    });
    this.reveal();
  }

  /** 轴宿主的悬停反馈（docs/04-widgets-and-diagrams/sequence-diagram.md）：轴上、指针高度的放大单点 */
  showPoint(p: IPt): void {
    this.g.clear();
    this.dot(p, DOT_RADIUS + 2);
    this.reveal();
  }

  private dot(p: IPt, r: number): void {
    this.g
      .circle(p.x, p.y, r)
      .fill({ color: ANCHOR_COLOR })
      .stroke({ width: 2, color: RING_COLOR });
  }
}
