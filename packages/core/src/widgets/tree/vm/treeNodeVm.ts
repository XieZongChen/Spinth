import { Container, Graphics, Text } from 'pixi.js';
import { markRender } from '../../../common/render';
import { hexToNum } from '../../../common/color';
import { CANVAS_FONT_SANS } from '../../../common/font';
import type { TreeNodeModel } from '../model/treeNodeModel';
import type { ITreeStyle } from '../registry';
import { MIND_COLORS } from '../kinds/mind/style';

/**
 * 树节点轻量视图（docs/04-widgets-and-diagrams/tree-diagrams.md，形态决策：**不继承 BaseWidgetVm**——
 * 树节点不是 widget 类型，Registry/zOrder/model 注入对树内节点是死重；
 * 树内生命周期由 TreeMapVm 统一编排）。样式经 kind.style（测量与渲染同源），
 * mind 字号按层级：根 28 / 一级 18 / 其余 14。
 * 折叠徽标（docs/04-widgets-and-diagrams/tree-diagrams.md）：仅折叠节点显示 +N；点击展开由
 * service 层 hitToggle 消费（本类只渲染不持事件）。
 */

export {
  MIND_ROOT_STYLE,
  MIND_COLORS,
  MIND_ROOT_LABEL,
  MIND_NODE_STYLE,
  NODE_MAX_WIDTH,
} from '../kinds/mind/style';

/** 折叠徽标直径（24px 触控目标口径；100% 缩放下达标） */
export const TREE_BADGE_SIZE = 24;

export class TreeNodeVm extends Container {
  readonly model: TreeNodeModel;
  readonly depth: number; // 0 = 根
  readonly bg = new Graphics();
  private readonly badge = new Graphics();
  private readonly badgeLabel = new Text({
    text: '',
    style: { fontFamily: CANVAS_FONT_SANS, fontSize: 11, fontWeight: '600', fill: 0xffffff },
  });
  /** 折叠徽标（null = 无徽标）；由 TreeMapVm 布局后写入。vertical 时
   *  left 锚上边中点、right 锚下边中点（specs §8.4 锚定随物理轴） */
  private badgeState: {
    hiddenCount: number;
    anchor: 'left' | 'right' | 'root';
    vertical: boolean;
  } | null = null;
  readonly textLabel: Text;
  /** 测量后的本体尺寸（不含子树；布局输入） */
  nodeWidth = 0;
  nodeHeight = 0;

  constructor(model: TreeNodeModel, depth: number, style: ITreeStyle) {
    super();
    this.model = model;
    this.depth = depth;
    this.eventMode = 'none';
    this.styleSource = style;
    const p = this.presentation;
    this.textLabel = new Text({
      text: '',
      style: {
        fontFamily: CANVAS_FONT_SANS,
        fontSize: p.title.fontSize,
        fontWeight: p.title.fontWeight as never,
        fill: hexToNum(p.title.fill),
        // 显式行高 = 字号：与 TreeNodeEditor 的 lineHeightPx 同源，多行节点
        // 进出编辑不上下跳（PIXI 缺省 lineHeight 也是 fontSize，显式锁死）
        lineHeight: p.title.fontSize,
        wordWrap: true,
        wordWrapWidth: Math.max(p.wrapWidth, 40),
        breakWords: true,
      },
    });
    this.addChild(this.bg, this.textLabel, this.badge);
    this.refresh(model.toJSON().text);
  }

  private readonly styleSource: ITreeStyle;

  /** 节点呈现（只读）：TreeNodeEditor 消费同一对象，编辑态与画布样式单源 */
  get presentation(): ReturnType<ITreeStyle['presentation']> {
    return this.styleSource.presentation(
      { text: '', lineColor: this.model.getLineColor(MIND_COLORS.lineFallback) },
      this.depth,
    );
  }

  /** 编辑态隐藏底层文字（DOM 编辑器独占视觉），退出恢复 */
  setTextEditing(editing: boolean): void {
    if (this.textLabel.visible === !editing) return;
    this.textLabel.visible = !editing;
    markRender();
  }

  get fontSize(): number {
    return this.presentation.title.fontSize;
  }

  /** 文本/样式变化 → 测量 + 重绘本体（位置由布局层设置） */
  refresh(text: string): void {
    if (this.textLabel.text !== text) this.textLabel.text = text;
    const p = this.presentation;
    const maxTextW = p.wrapWidth; // 含自身 padding 总宽恒 ≤ maxWidth（presentation 单源）
    this.textLabel.style.wordWrapWidth = Math.max(maxTextW, 40);
    this.textLabel.position.set(p.padding.x, p.padding.y);
    // 宽钳制（specs §7.3 org 卡片 clamp(120,260)；mind 无钳制字段不生效）
    let w = Math.ceil(this.textLabel.width) + p.padding.x * 2;
    if (p.minWidth !== undefined) w = Math.max(w, p.minWidth);
    if (p.maxWidth !== undefined) w = Math.min(w, p.maxWidth);
    this.nodeWidth = w;
    this.nodeHeight = Math.ceil(this.textLabel.height) + p.padding.y * 2;

    this.bg.clear();
    // 根/一级节点纯 Graphics 柔影（不参与 nodeWidth/nodeHeight 布局）
    if (this.depth <= 1) {
      this.bg.roundRect(0, 2, this.nodeWidth, this.nodeHeight, p.radius).fill({
        color: 0x0f172a,
        alpha: this.depth === 0 ? 0.14 : 0.06,
      });
    }
    this.bg.roundRect(0, 0, this.nodeWidth, this.nodeHeight, p.radius);
    this.bg
      .fill({ color: hexToNum(p.fill) })
      .stroke({ color: hexToNum(p.stroke.color), width: p.stroke.width });
    // 焦点节点**不再自画描边**（单层化）：选中视觉统一走
    // SelectionVm 框（getFocusFrame，全元素同一设计语言）——描边+框
    // 双层叠加曾致「选中态样式异常」（用户实测）
    this.drawBadge();
    markRender();
  }

  /** 折叠徽标：布局后由 TreeMapVm 写入（hiddenCount=null 清除） */
  setBadge(hiddenCount: number | null, anchor: 'left' | 'right' | 'root', vertical = false): void {
    this.badgeState =
      hiddenCount === null || hiddenCount <= 0 ? null : { hiddenCount, anchor, vertical };
    this.drawBadge();
    markRender();
  }

  /** 徽标命中矩形（容器局部坐标；无徽标 null）——selector hitToggle 消费 */
  get badgeRect(): { x: number; y: number; width: number; height: number } | null {
    if (!this.badgeState) return null;
    const c = this.badgeCenter();
    const r = TREE_BADGE_SIZE / 2;
    return { x: c.x - r, y: c.y - r, width: TREE_BADGE_SIZE, height: TREE_BADGE_SIZE };
  }

  private badgeCenter(): { x: number; y: number } {
    const st = this.badgeState;
    const a = st?.anchor ?? 'right';
    if (a === 'root') return { x: this.nodeWidth, y: this.nodeHeight }; // 根右下角（横竖通用）
    if (st?.vertical) {
      // 竖向：朝子侧 = 上（left）/ 下（right）
      return a === 'left'
        ? { x: this.nodeWidth / 2, y: 0 }
        : { x: this.nodeWidth / 2, y: this.nodeHeight };
    }
    if (a === 'left') return { x: 0, y: this.nodeHeight / 2 };
    return { x: this.nodeWidth, y: this.nodeHeight / 2 };
  }

  private drawBadge(): void {
    this.badge.clear();
    const st = this.badgeState;
    if (!st) {
      this.badgeLabel.visible = false;
      return;
    }
    const c = this.badgeCenter();
    this.badge.circle(c.x, c.y, TREE_BADGE_SIZE / 2).fill({ color: 0x334155 });
    this.badgeLabel.visible = true;
    this.badgeLabel.text = `+${st.hiddenCount}`;
    if (!this.badgeLabel.parent) this.badge.addChild(this.badgeLabel);
    this.badgeLabel.position.set(c.x - this.badgeLabel.width / 2, c.y - this.badgeLabel.height / 2);
  }

  /** 本体矩形（世界坐标 = 容器内布局坐标；命中/连线/热区共用） */
  get rect(): { x: number; y: number; width: number; height: number } {
    return { x: this.x, y: this.y, width: this.nodeWidth, height: this.nodeHeight };
  }
}
