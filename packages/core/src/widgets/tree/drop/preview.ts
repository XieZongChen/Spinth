import { Container, Graphics } from 'pixi.js';
import type { IRect } from '../../../common/geometry';
import { markRender } from '../../../common/render';
import type { IConnectorCmd } from '../connector/types';
import { executeConnectorCmds } from '../vm/treeDrawer';
import { ORG_LEVEL_GAP, ORG_SIBLING_GAP } from '../layout/orgLayout';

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

/** 1D 槽位：有双邻取缝隙中点、单邻加/减 gap、无邻居中 */
function slotBetween(
  prevEnd: number | null,
  nextStart: number | null,
  size: number,
  gap: number,
  center: number,
): number {
  if (prevEnd !== null && nextStart !== null) return prevEnd + (nextStart - prevEnd - size) / 2;
  if (prevEnd !== null) return prevEnd + gap;
  if (nextStart !== null) return nextStart - size - gap;
  return center;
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
    const x = slotBetween(
      before ? before.x + before.width : null,
      after ? after.x : null,
      FAKE_NODE_WIDTH,
      FAKE_VERTICAL_MARGIN,
      dest.x + (dest.width - FAKE_NODE_WIDTH) / 2,
    );
    return { x, y, width: FAKE_NODE_WIDTH, height: FAKE_NODE_HEIGHT };
  }
  const x = direction === 'left' ? dest.x - offset - FAKE_NODE_WIDTH : dest.x + dest.width + offset;
  const y = slotBetween(
    before ? before.y + before.height : null,
    after ? after.y : null,
    FAKE_NODE_HEIGHT,
    FAKE_VERTICAL_MARGIN,
    dest.y + (dest.height - FAKE_NODE_HEIGHT) / 2,
  );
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

  /** 画预置块 + 预连线（cmds 由 kind.connector(orientation) 生成，预览与实物单源） */
  show(opts: { block: IRect; cmds: IConnectorCmd[] }): void {
    const { block, cmds } = opts;
    this.lastBlock = { ...block };
    const g = this.g;
    g.clear();
    g.roundRect(block.x, block.y, block.width, block.height, FAKE_NODE_RADIUS).fill({
      color: FAKE_COLOR,
      alpha: 0.9,
    });
    executeConnectorCmds(g, cmds);
    g.stroke({ width: LINK_WIDTH, color: FAKE_COLOR, alpha: 0.6 });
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
  const x = slotBetween(
    before ? before.x + before.width : null,
    after ? after.x : null,
    width,
    ORG_SIBLING_GAP,
    dest.x + (dest.width - width) / 2,
  );
  return { x, y: dest.y + dest.height + ORG_LEVEL_GAP, width, height };
}
