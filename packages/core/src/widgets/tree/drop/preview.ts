import { Container, Graphics } from 'pixi.js';
import type { IRect } from '../../../common/geometry';
import { markRender } from '../../../common/render';
import { rootStartX, rootT } from './../connector/mind';
import { orthogonalPath } from './../connector/orthogonal';

/**
 * 脑图拖拽落点预览（docs/04-widgets-and-diagrams/tree-diagrams.md，对齐既有设计 mindDraggerVm.renderFakeNode）：
 * **40×16 蓝色圆角预置块**（尺寸与真实节点同源，落点后长什么样一目了然）+
 * 预连线（非根 = 父到块的正交折线；根 = 与实物同参数的三次贝塞尔）。
 *
 * 与既有设计的差异（有意）：既有设计把根预连线插进 widget 层并压 zOrder 让线走在节点
 * 下方，spinth 统一画在 optionLayer 浮层——只影响预连线与节点的遮挡关系。
 */

/** 预置块尺寸/圆角/间距/颜色（既有设计 constants：FAKE_NODE_*） */
export const FAKE_NODE_WIDTH = 40;
export const FAKE_NODE_HEIGHT = 16;
export const FAKE_NODE_RADIUS = 4;
export const FAKE_VERTICAL_MARGIN = 16;
export const FAKE_COLOR = 0x4e95ff;
/** 预连线粗细（比实物细，属预览语义） */
const LINK_WIDTH = 2.5;

export interface IFakeBlockInput {
  /** 落点父节点（预置块挂到它的子位） */
  dest: IRect;
  /** 落点前一个兄弟（同侧；null = 首位/无兄弟） */
  before: IRect | null;
  /** 落点后一个兄弟（同侧；null = 末位/无兄弟） */
  after: IRect | null;
  /** 子树朝向（决定块在父的哪一侧） */
  direction: 'left' | 'right';
  /** 父→子的主轴偏移（根层 100 / 其余 48；横向沿 x、竖向沿 y） */
  offset: number;
  /** 主轴（specs §8.3）：'y' = 横向（默认）；'x' = 竖向（缝隙沿 y、块在父上/下） */
  axis?: 'x' | 'y';
}

/**
 * 预置块矩形（既有设计 mindDraggerVm.calculateFakeBounds 逐分支移植）：
 * 两侧都有兄弟 → 缝隙居中；只有前一个 → 其后 +16；只有后一个 → 其前 −16；
 * 都没有 → 与父跨轴居中。竖向为横向的转置（specs §6.5 预览与实物同向）。
 */
export function fakeBlockRect(input: IFakeBlockInput): IRect {
  const { dest, before, after, direction, offset } = input;
  if (input.axis === 'x') {
    const y =
      direction === 'left' ? dest.y - offset - FAKE_NODE_HEIGHT : dest.y + dest.height + offset;
    let x = dest.x;
    if (before && after) {
      const beforeRight = before.x + before.width;
      x = beforeRight + (after.x - beforeRight - FAKE_NODE_WIDTH) / 2;
    } else if (before) {
      x = before.x + before.width + FAKE_VERTICAL_MARGIN;
    } else if (after) {
      x = after.x - FAKE_NODE_WIDTH - FAKE_VERTICAL_MARGIN;
    } else {
      x = dest.x + (dest.width - FAKE_NODE_WIDTH) / 2;
    }
    return { x, y, width: FAKE_NODE_WIDTH, height: FAKE_NODE_HEIGHT };
  }
  const x = direction === 'left' ? dest.x - offset - FAKE_NODE_WIDTH : dest.x + dest.width + offset;
  let y = dest.y;

  if (before && after) {
    const beforeBottom = before.y + before.height;
    y = beforeBottom + (after.y - beforeBottom - FAKE_NODE_HEIGHT) / 2;
  } else if (before) {
    y = before.y + before.height + FAKE_VERTICAL_MARGIN;
  } else if (after) {
    y = after.y - FAKE_NODE_HEIGHT - FAKE_VERTICAL_MARGIN;
  } else {
    y = dest.y + (dest.height - FAKE_NODE_HEIGHT) / 2;
  }
  return { x, y, width: FAKE_NODE_WIDTH, height: FAKE_NODE_HEIGHT };
}

export class TreeDropPreview {
  private readonly g = new Graphics();
  /** 最近一次绘制的预置块（世界坐标；dev 探针/E2E 断言用） */
  lastBlock: IRect | null = null;

  constructor(optionLayer: Container) {
    this.g.eventMode = 'none';
    optionLayer.addChild(this.g);
  }

  /** 画预置块 + 预连线（dest/block 均为世界坐标；竖向/正交与实物同向） */
  show(opts: {
    block: IRect;
    dest: IRect;
    isRoot: boolean;
    direction: 'left' | 'right';
    vertical?: boolean;
    /** org 正交总线预连线（specs §6.5：与实物同参数） */
    org?: boolean;
  }): void {
    const { block, dest, isRoot, direction } = opts;
    this.lastBlock = { ...block };
    const left = direction === 'left';
    const g = this.g;
    g.clear();
    g.roundRect(block.x, block.y, block.width, block.height, FAKE_NODE_RADIUS).fill({
      color: FAKE_COLOR,
      alpha: 0.9,
    });

    if (opts.org) {
      this.drawLinkOrg(block, dest);
      return;
    }
    if (opts.vertical) {
      this.drawLinkVertical(block, dest, isRoot, left);
      return;
    }

    const midY = block.y + block.height / 2;
    const destMidY = dest.y + dest.height / 2;
    if (isRoot) {
      // 根连线：与实物同参数的三次贝塞尔（t 与 calculateAwesomeParamT 同源）
      const startX = rootStartX(
        dest.x + dest.width / 2,
        dest.width,
        rootT(Math.abs(midY - destMidY), left),
      );
      const endX = left ? block.x + block.width : block.x;
      const cpX = startX + (endX - startX) * 0.2;
      g.moveTo(startX, destMidY)
        .quadraticCurveTo(cpX, midY, endX, midY)
        .stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
      markRender();
      return;
    }

    // 普通节点：与实物折线同走向（父边 → 聚合线 → 子边中点）
    const startX = left ? dest.x : dest.x + dest.width;
    const endX = left ? block.x + block.width : block.x;
    const midX = left ? dest.x - 24 : dest.x + dest.width + 24; // NODE_LINE_AGGREGATED
    g.moveTo(startX, destMidY)
      .lineTo(midX, destMidY)
      .lineTo(midX, midY)
      .lineTo(endX, midY)
      .stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
    markRender();
  }

  /** org 正交预连线（specs §6.5 与实物同参数：父底中心 → midY → 子 x → 块顶） */
  private drawLinkOrg(block: IRect, dest: IRect): void {
    const g = this.g;
    const px = dest.x + dest.width / 2;
    const pb = dest.y + dest.height;
    const cx = block.x + block.width / 2;
    const ct = block.y;
    const midY = pb + (ct - pb) / 2;
    const cmds = orthogonalPath([
      { x: px, y: pb },
      { x: px, y: midY },
      { x: cx, y: midY },
      { x: cx, y: ct },
    ]);
    let started = false;
    for (const cmd of cmds) {
      if (cmd.op === 'moveTo') {
        g.moveTo(cmd.x, cmd.y);
        started = true;
      } else if (cmd.op === 'lineTo' && started) g.lineTo(cmd.x, cmd.y);
      // 圆角拐角（审查返工 P1-11：此前忽略 arc——预连线与实物圆角不一致）
      else if (cmd.op === 'arc' && started)
        g.arc(cmd.cx, cmd.cy, cmd.r, cmd.start, cmd.end, cmd.ccw);
    }
    g.stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
    markRender();
  }

  /** 竖向预连线（specs §6.5）：根 = t 按水平距的贝塞尔（垂直出）；普通 = 垂直出 →
   *  水平干（聚合线 ±24）→ 子上/下边中点——与实物连线同向 */
  private drawLinkVertical(block: IRect, dest: IRect, isRoot: boolean, up: boolean): void {
    const g = this.g;
    const midX = block.x + block.width / 2;
    const destMidX = dest.x + dest.width / 2;
    if (isRoot) {
      const startY = rootStartX(
        dest.y + dest.height / 2,
        dest.height,
        rootT(Math.abs(midX - destMidX), up),
      );
      const endY = up ? block.y + block.height : block.y;
      const cpY = startY + (endY - startY) * 0.2;
      g.moveTo(destMidX, startY)
        .quadraticCurveTo(midX, cpY, midX, endY)
        .stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
      markRender();
      return;
    }
    const startY = up ? dest.y : dest.y + dest.height;
    const endY = up ? block.y + block.height : block.y;
    const midY = up ? dest.y - 24 : dest.y + dest.height + 24; // NODE_LINE_AGGREGATED
    g.moveTo(destMidX, startY)
      .lineTo(destMidX, midY)
      .lineTo(midX, midY)
      .lineTo(midX, endY)
      .stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
    markRender();
  }

  hide(): void {
    this.g.clear();
    this.lastBlock = null;
    markRender();
  }

  destroy(): void {
    this.g.destroy();
  }
}

/** org 预置块（specs §6.5：尺寸 = 被拖卡片测量尺寸，预览与实物同向）：
 *  before/after 缝隙居中；单侧 +24；无兄弟与父中线水平居中；y = 父底 + LEVEL_GAP */
export function orgFakeBlockRect(input: {
  dest: IRect;
  before: IRect | null;
  after: IRect | null;
  width: number;
  height: number;
}): IRect {
  const { dest, before, after, width, height } = input;
  let x = dest.x + (dest.width - width) / 2;
  if (before && after) {
    const beforeRight = before.x + before.width;
    x = beforeRight + (after.x - beforeRight - width) / 2;
  } else if (before) {
    x = before.x + before.width + 24;
  } else if (after) {
    x = after.x - width - 24;
  }
  return { x, y: dest.y + dest.height + 56, width, height }; // ORG_LEVEL_GAP
}
