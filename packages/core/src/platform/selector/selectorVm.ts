import { Graphics, Point } from 'pixi.js';
import { markRender } from '../../common/render';
import type { IPoint, IRect } from '../../common/geometry';
import {
  MARQUEE_FILL_ALPHA,
  MARQUEE_STROKE_ALPHA,
  SELECTION_COLOR,
} from '../../common/selectionStyle';
import type { SelectionOutlineProject } from '../selection/selectionVm';

/** 框选手势状态（start 按下点 / cur 当前点，世界坐标） */
export interface MarqueeState {
  start: Point;
  cur: Point;
}

/** 框选矩形（start/cur → 正向矩形）：SelectorVm.show/update 的输入几何 */
export function marqueeRectOf(m: MarqueeState): IRect {
  return {
    x: Math.min(m.start.x, m.cur.x),
    y: Math.min(m.start.y, m.cur.y),
    width: Math.abs(m.cur.x - m.start.x),
    height: Math.abs(m.cur.y - m.start.y),
  };
}

/**
 * 选区框同步（自 selectorService.syncSelectionVm 拆出——审查 400 行拆分，
 * 逻辑逐字搬移）：空选区/拖拽中隐藏；单选树焦点画节点框；单选连线不画 bbox
 * （U 形线补第四边）；单选件给出选中轮廓时画轮廓（生命线 = 头区 ∪ 轴带，
 * docs/04-widgets-and-diagrams/sequence-diagram.md）；其余画选中集 union 框。
 */
export function syncSelectionFrame(args: {
  selectionVm: {
    hide(): void;
    showBounds(b: IRect[]): void;
    showOutline?(points: IPoint[], project: SelectionOutlineProject): void;
    setLocked?(locked: boolean): void;
  };
  ids: string[];
  getVmById: (
    id: string,
  ) =>
    | { type: string; getBounds(): IRect; getSelectionOutline?(rect?: IRect): IPoint[] | null }
    | undefined;
  getFocusFrame: () => IRect | null | undefined;
  dragMoved: boolean;
  isLocked?: (id: string) => boolean;
}): void {
  const { selectionVm, ids, getVmById, getFocusFrame, dragMoved, isLocked } = args;
  if (ids.length === 0 || dragMoved) {
    selectionVm.hide();
    return;
  }
  const locked = !!isLocked && ids.every((id) => isLocked(id));
  // 脑图焦点节点（根或子节点）：选区框画在**节点本体**上——既有设计点任意
  // MIND_NODE 都是这个视觉（框整棵树是 spinth 早期形态；只给根画框则子节点
  // 看起来「没有选中态」）
  if (ids.length === 1) {
    const focusFrame = getFocusFrame();
    if (focusFrame) {
      selectionVm.showBounds([focusFrame]);
      selectionVm.setLocked?.(locked);
      return;
    }
    // 单选连线不画 bbox 框（.6）：points bbox 对 U 形线会补出第四边。
    // 线选中态 = 线本体 + 端点圆/段条手柄（refreshHandles）；ActionBar 定位
    // 走独立 getSelectionBounds。多选含线仍画 union 框（组语义）。
    const only = getVmById(ids[0]!);
    if (only?.type === 'LINE') {
      if (locked) {
        selectionVm.showBounds([only.getBounds()]);
        selectionVm.setLocked?.(true);
      } else {
        selectionVm.hide();
      }
      return;
    }
    // 单选件给出选中轮廓（生命线 = 头区 ∪ 轴带）：蒙层画轮廓而不是整 bbox。按探针
    // 分发，不按 type 分支（docs/03-render-and-interaction/selection-and-transform.md 规则 6）。跟随时的目标矩形交回探针按 rect 现算
    // ——轮廓不是 bbox 的平移关系；以方法形式调用（this = vm）
    const outline = only?.getSelectionOutline?.() ?? null;
    if (outline && outline.length >= 3 && selectionVm.showOutline) {
      const host = only!;
      selectionVm.showOutline(outline, (rect) => host.getSelectionOutline!(rect) ?? null);
      selectionVm.setLocked?.(locked);
      return;
    }
  }
  const bounds = ids.map((id) => getVmById(id)?.getBounds()).filter((b): b is IRect => !!b);
  selectionVm.showBounds(bounds);
  selectionVm.setLocked?.(locked);
}

/** 框选橡皮筋（docs/03-render-and-interaction/selection-and-transform.md）：只在空白处按下拖动时出现 */
export class SelectorVm {
  readonly graphics = new Graphics();

  constructor(
    parent: { addChild(c: Graphics): void },
    private getScale: () => number = () => 1,
  ) {
    this.graphics.eventMode = 'none';
    this.graphics.visible = false;
    parent.addChild(this.graphics);
  }

  show(rect: IRect): void {
    this.graphics.visible = true;
    this.draw(rect);
  }

  update(rect: IRect): void {
    this.draw(rect);
  }

  hide(): void {
    this.graphics.visible = false;
    markRender();
  }

  private draw(r: IRect): void {
    const s = this.getScale() || 1;
    this.graphics.clear();
    this.graphics.rect(r.x, r.y, r.width, r.height);
    this.graphics.fill({ color: SELECTION_COLOR, alpha: MARQUEE_FILL_ALPHA });
    this.graphics.stroke({
      width: 1 / s,
      color: SELECTION_COLOR,
      alpha: MARQUEE_STROKE_ALPHA,
    });
    markRender();
  }
}
