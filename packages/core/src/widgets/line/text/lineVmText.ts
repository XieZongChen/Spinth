import { Rectangle, Text } from 'pixi.js';
import { hexToNum } from '../../../common/color';
import { CANVAS_FONT_SANS } from '../../../common/font';
import { pointAtRatio, type IPt } from '../route/lineMath';
import { htmlToPlainText } from '../../text/textVm';
import { defaultLineTextColor } from '../../../platform/textEngine/theme';
import type { LineData } from '../../../types';

/** 线上文字渲染域（docs/03-render-and-interaction/text-and-editing.md LINE 落地）：文字常量、常驻 Text 节点工厂、
 *  per-实例排版应用与镂空矩形计算。纯函数 + 工厂，不持有渲染副作用——
 *  addChild/position 等节点编排归 LineVm。 */

/** 线上文字（视觉规格：12px 深灰，白底由镂空切分自然形成） */
export const LINE_TEXT_FONT_SIZE = 12;
/** 线上文字行高（倍数，视觉规格 1.4）——编辑 DOM（lineTextEditor）与 pixi 渲染
 *  （ensureTextNode 经 fontSize×此值换算像素）同源消费；此前渲染未设行高按 1.0
 *  倍度量，编辑/退出两态文字高度跳变（批 lineHeight 顺修同源） */
export const LINE_TEXT_LINE_HEIGHT = 1.4;
/** 侧别文字与线的垂直间距（above / below） */
export const KNOCKOUT_PADDING = 4;
/** 骑线文字镂空与轻胶囊底衬的非对称呼吸边距（左右更宽，断线头不贴字） */
export const KNOCKOUT_PAD_X = 7;
export const KNOCKOUT_PAD_Y = 3;

/** 常驻文字节点工厂（anchor 居中；默认主题色——具体样式由 applyLineTextStyle
 *  按 per-实例 override 覆盖）。Text 实例常驻复用（文字不变只挪位置，节点拖拽
 *  带动连线跟随时不再每帧重建 canvas 栅格化纹理）。 */
export function createLineTextNode(): Text {
  const node = new Text({
    text: '',
    style: {
      fontFamily: CANVAS_FONT_SANS,
      fontSize: LINE_TEXT_FONT_SIZE,
      lineHeight: LINE_TEXT_FONT_SIZE * LINE_TEXT_LINE_HEIGHT,
      fill: hexToNum(defaultLineTextColor()),
      align: 'center',
      // 折行与编辑框同宽：maxWidth 240 − 左右 padding 10×2 = 220。此前画布
      // 单行渲染、退出编辑突然拉成超长单行，与编辑态折行割裂。
      wordWrap: true,
      wordWrapWidth: 220,
      breakWords: true,
    },
  });
  node.anchor.set(0.5);
  return node;
}

/** per-实例排版 override（docs/03-render-and-interaction/text-and-editing.md）：style 可变——赋值触发重栅格化，
 *  Text 实测宽高变化后镂空/滑移命中自动跟随。行高同源（批 lineHeight 顺修）：
 *  pixi lineHeight 是像素单位 = fs × 1.4，与编辑 DOM 的 1.4 倍逐像素一致——
 *  消除编辑/退出两态高度跳变 */
export function applyLineTextStyle(
  textNode: Text,
  plain: string,
  style: Pick<LineData, 'text' | 'textRatio' | 'fontSize' | 'textColor'>,
): void {
  const fs = style.fontSize ?? LINE_TEXT_FONT_SIZE;
  const fill = hexToNum(style.textColor ?? defaultLineTextColor());
  const lh = fs * LINE_TEXT_LINE_HEIGHT;
  if (textNode.style.fontSize !== fs) textNode.style.fontSize = fs;
  if (textNode.style.lineHeight !== lh) textNode.style.lineHeight = lh;
  if (textNode.style.fill !== fill) textNode.style.fill = fill;
  if (textNode.text !== plain) textNode.text = plain;
}

/** 轴对齐文字盒（世界坐标；手柄 / 探针的参照形状） */
export interface ILineTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const centeredBox = (c: IPt, width: number, height: number): ILineTextBox => ({
  x: c.x - width / 2,
  y: c.y - height / 2,
  width,
  height,
});

/** 侧别文字（线在线上 / 下方，不切线） */
export const lineTextIsOffLine = (style: Pick<LineData, 'textSide'>): boolean =>
  style.textSide === 'above' || style.textSide === 'below';

/** 锚点与文字盒的样式入参：数据里的侧别 / 位置 + 调用方按 vm 轴消息种类给的 selfLoop
 *  （两端锚在同一条轴上的环；不是数据字段） */
export type LineTextStyle = Pick<LineData, 'textRatio' | 'textSide'> & {
  selfLoop?: boolean;
};

/** 环的识别容差（世界 px）：两端让位最多差一个线端留隙——条边让位只覆盖一端时，
 *  首末点与两拐点的 x 各差 ≤ 5，环仍是环 */
const LOOP_EPS = 5;

/** 自消息环的两条横段（点序 = 起点锚 → 外侧拐点 → 外侧拐点 → 终点锚，routeSelfLoop）：
 *  首末点同轴、两条横段平行。返回上 / 下横段；不是这个形状返回 null */
function selfLoopSegments(pts: IPt[]): { top: [IPt, IPt]; bottom: [IPt, IPt] } | null {
  if (pts.length !== 4) return null;
  const [p0, p1, p2, p3] = pts as [IPt, IPt, IPt, IPt];
  const flat = (a: IPt, b: IPt): boolean => Math.abs(a.y - b.y) <= LOOP_EPS;
  if (Math.abs(p0.x - p3.x) > LOOP_EPS || !flat(p0, p1) || !flat(p2, p3)) return null;
  if (Math.abs(p1.x - p2.x) > LOOP_EPS) return null;
  return p0.y <= p2.y ? { top: [p0, p1], bottom: [p2, p3] } : { top: [p2, p3], bottom: [p0, p1] };
}

/**
 * 线上文字锚点单源（docs/04-widgets-and-diagrams/sequence-diagram.md）——渲染、编辑框（lineTextEditor
 * 的 getRect）、文字命中（lineVmHit）三处共用：
 * - 缺省 = 路径点（文字骑线镂空，旧文档逐值不变）；
 * - above / below = 路径点沿法向偏移「盒高 / 2 + KNOCKOUT_PADDING」——留隙落在字形
 *   与线之间。法向 = 路径方向的左侧法向（屏幕系 y 向下，左→右的水平线其上方为
 *   y 负向）；路径朝左（dir.x < 0）时翻转——近水平线段的「上方」恒为**视觉**上方，
 *   右→左画的消息与左→右同款；竖直线段的侧别退化为沿线一侧（向下 = above 在右侧、
 *   向上在左侧）。文字不旋转。
 * - 自消息环（selfLoop）：侧别恒在环外侧——above 锚在上横段上方、below 锚在下横段
 *   下方。中点落在竖直段上再按「向下在右、向上在左」退化，一半朝向的标签会落进环
 *   内压住轴或激活条，短环的标签还会横跨两条横段。textRatio 映射到该横段的
 *   25%–75%（两端让开拐点），文字仍可沿横段滑动。
 * boxHeight 由调用方给：渲染与命中 = Text 实测高，编辑期 = 编辑器框高（编辑框没有
 * Text 节点；框比文字 bbox 高一圈，用文字高会让编辑框压线）。
 */
export function textAnchorOf(pts: IPt[], style: LineTextStyle, boxHeight: number): IPt {
  const { point, dir } = pointAtRatio(pts, style.textRatio);
  if (!lineTextIsOffLine(style)) return point;
  const off = boxHeight / 2 + KNOCKOUT_PADDING;
  const segs = style.selfLoop ? selfLoopSegments(pts) : null;
  if (segs) {
    const above = style.textSide === 'above';
    const [a, b] = above ? segs.top : segs.bottom;
    const t = 0.25 + 0.5 * Math.min(1, Math.max(0, style.textRatio ?? 0.5));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (above ? -off : off) };
  }
  const len = Math.hypot(dir.x, dir.y) || 1;
  const sign = (style.textSide === 'above' ? 1 : -1) * (dir.x < 0 ? -1 : 1);
  return { x: point.x + (dir.y / len) * off * sign, y: point.y - (dir.x / len) * off * sign };
}

/** 镂空矩形、文字盒与文字锚点（drawLine 纯几何部分）：
 * - 编辑期（有 editorFrame）：文字盒 = 编辑器框实测矩形——空文字（未落库）即断线，
 *   且框含 padding/border 比文字 bbox 大一圈（按 bbox 切线会从框边缘穿过，
 *）；
 * - 有文字：文字盒宽高用 Text 实测而非字符数估算——中文每字约 1em，0.62 系数
 *   会窄 40%，线会从文字两端穿过。
 * 先应用样式再量尺寸（实测宽高随 fontSize/lineHeight 变化）。
 * - `textBox`：文字盒——胶囊手柄与 `lineKnockout` 探针的参照，恒在（有字或编辑期）。
 *   骑线 = 字形 + KNOCKOUT_PADDING 外扩（即镂空矩形）；侧别 = 字形盒不外扩——留隙
 *   已经落在字形与线之间，再外扩盒边会压回线上，`capsuleAnchors` 拿它切路径会
 *   把整条线切没；
 * - `knockout`：切线矩形——骑线时即文字盒；侧别文字不切线，为 null（盒不与线
 *   相交，胶囊回到路径中点口径）。 */
export function computeLineTextKnockout(
  pts: IPt[],
  style: Pick<LineData, 'text' | 'textRatio' | 'textSide' | 'fontSize' | 'textColor'>,
  opts: {
    textEditing: boolean;
    editorFrame: { width: number; height: number } | null;
    textNode: Text;
    /** 自消息环：侧别文字锚在环外侧横段上（调用方按 vm 的轴消息种类给） */
    selfLoop?: boolean;
  },
): {
  knockout: Rectangle | null;
  textBox: ILineTextBox | null;
  textAnchor: IPt | null;
  hasText: boolean;
} {
  const plain = htmlToPlainText(style.text || '');
  const hasText = plain.trim().length > 0;
  const offLine = lineTextIsOffLine(style);
  const anchorStyle: LineTextStyle = { ...style, selfLoop: opts.selfLoop };
  let textAnchor: IPt | null = null;
  let textBox: ILineTextBox | null = null;
  if (opts.textEditing && opts.editorFrame) {
    textAnchor = textAnchorOf(pts, anchorStyle, opts.editorFrame.height);
    textBox = centeredBox(textAnchor, opts.editorFrame.width, opts.editorFrame.height);
  } else if (hasText) {
    applyLineTextStyle(opts.textNode, plain, style);
    textAnchor = textAnchorOf(pts, anchorStyle, opts.textNode.height);
    const padX = offLine ? 0 : KNOCKOUT_PAD_X;
    const padY = offLine ? 0 : KNOCKOUT_PAD_Y;
    textBox = centeredBox(
      textAnchor,
      opts.textNode.width + padX * 2,
      opts.textNode.height + padY * 2,
    );
  }
  const knockout =
    textBox && !offLine ? new Rectangle(textBox.x, textBox.y, textBox.width, textBox.height) : null;
  return { knockout, textBox, textAnchor, hasText };
}
