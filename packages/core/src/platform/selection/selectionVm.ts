import { Graphics } from 'pixi.js';
import { markRender } from '../../common/render';
import { unionRects, type IPoint, type IRect } from '../../common/geometry';
import {
  SELECTION_COLOR,
  SELECTION_LINE_WIDTH,
  SELECTION_RADIUS,
  SELECTION_FILL_ALPHA,
} from '../../common/selectionStyle';

/** 选中轮廓的跟随投影：把拖拽 / 缩放跟随时的目标矩形投影回轮廓点列（世界坐标）；
 *  返回 null = 该矩形下没有轮廓，SelectionVm 回落 bbox 圆角框 */
export type SelectionOutlineProject = (rect: IRect) => IPoint[] | null;

const LOCKED_COLOR = 0x64748b;

/** 多选/混合选区外框（docs/03-render-and-interaction/selection-and-transform.md）：可随拖拽平移（纯视觉）。
 *  视觉语言见 selectionStyle.ts（全元素统一：恒定线宽 + 圆角 + 微填充）。
 *  单选件给出轮廓时（docs/04-widgets-and-diagrams/sequence-diagram.md）蒙层画该多边形而不是 bbox 圆角框——
 *  蒙层 = 命中区域；bounds 仍是点列并集，选区框探针与 ActionBar 定位口径不变。 */
export class SelectionVm {
  readonly graphics = new Graphics();
  private current: IRect | null = null;
  private outlineState: { points: IPoint[]; project: SelectionOutlineProject } | null = null;
  private locked = false;

  constructor(
    parent: { addChild(c: Graphics): void },
    /** 视口缩放（线宽屏幕恒定 /scale 补偿；单测注入常量 1） */
    private getScale: () => number = () => 1,
  ) {
    this.graphics.eventMode = 'none';
    this.graphics.visible = false;
    parent.addChild(this.graphics);
  }

  get bounds(): IRect | null {
    return this.current;
  }

  /** 当前轮廓点列（圆角框态为 null） */
  get outline(): readonly IPoint[] | null {
    return this.outlineState?.points ?? null;
  }

  /** 全选锁定：中性灰框 + 右上角锁徽标（PIXI Graphics，屏幕恒定 /scale）。 */
  setLocked(locked: boolean): void {
    if (this.locked === locked) return;
    this.locked = locked;
    if (!this.graphics.visible) return;
    if (this.outlineState) this.drawOutline(this.outlineState.points);
    else if (this.current) this.drawRect(this.current);
  }

  showBounds(rects: IRect[]): void {
    const u = unionRects(rects);
    if (!u) {
      this.hide();
      return;
    }
    this.outlineState = null;
    this.current = u;
    this.graphics.visible = true;
    this.drawRect(u);
  }

  /** 选中轮廓（世界坐标多边形，自动闭合）。project 供 moveTo 跟随时按目标矩形现算——
   *  轮廓一般不是 bbox 的平移关系（生命线缩放：轴恒在中线、头区高固定），平移旧点列
   *  会画错。空点列 = 隐藏 */
  showOutline(points: IPoint[], project: SelectionOutlineProject): void {
    const u = boundsOfPoints(points);
    if (!u) {
      this.hide();
      return;
    }
    this.outlineState = { points, project };
    this.current = u;
    this.graphics.visible = true;
    this.drawOutline(points);
  }

  /** 拖拽跟随：绝对定位（幂等）。docs/03-render-and-interaction/selection-and-transform.md 规则 1——禁止增量累加式更新
   *  （累加在多次 pointermove 下复合漂移，框以倍速飞离形状）。
   *  隐藏态跳过（拖线身时 selector 拖拽跟随会把单选
   *  LINE 已隐藏的选区框拽出来现身——框跟手动 =「线看似可拖」，松手空操作
   *  落库框消失 =「弹回」；draw 强制 visible=true 是根因） */
  moveTo(rect: IRect): void {
    if (!this.graphics.visible) return; // 隐藏态无位置语义（连 current 一并不动）
    const state = this.outlineState;
    const projected = state ? state.project(rect) : null;
    const u = projected ? boundsOfPoints(projected) : null;
    if (state && projected && u) {
      this.outlineState = { points: projected, project: state.project };
      this.current = u;
      this.drawOutline(projected);
      return;
    }
    this.outlineState = null;
    this.current = { ...rect };
    this.drawRect(this.current);
  }

  hide(): void {
    this.current = null;
    this.outlineState = null;
    this.locked = false;
    this.graphics.visible = false;
    markRender();
  }

  private drawRect(r: IRect): void {
    const s = this.getScale() || 1;
    this.graphics.clear();
    this.graphics.roundRect(r.x, r.y, r.width, r.height, SELECTION_RADIUS / s);
    if (SELECTION_FILL_ALPHA > 0) {
      this.graphics.fill({ color: SELECTION_COLOR, alpha: SELECTION_FILL_ALPHA });
    }
    this.graphics.stroke({
      width: SELECTION_LINE_WIDTH / s,
      color: this.locked ? LOCKED_COLOR : SELECTION_COLOR,
    });
    if (this.locked) this.drawLockBadge(r, s);
    markRender();
  }

  private drawOutline(points: IPoint[]): void {
    const s = this.getScale() || 1;
    const flat: number[] = [];
    for (const p of points) flat.push(p.x, p.y);
    this.graphics.clear();
    this.graphics.poly(flat);
    if (SELECTION_FILL_ALPHA > 0) {
      this.graphics.fill({ color: SELECTION_COLOR, alpha: SELECTION_FILL_ALPHA });
    }
    this.graphics.stroke({
      width: SELECTION_LINE_WIDTH / s,
      color: this.locked ? LOCKED_COLOR : SELECTION_COLOR,
    });
    if (this.locked && this.current) this.drawLockBadge(this.current, s);
    markRender();
  }

  /** 锁徽标：右上角屏幕恒定小锁（纯 Graphics；不新增图层）。 */
  private drawLockBadge(r: IRect, s: number): void {
    const size = 11 / s;
    const x = r.x + r.width - size;
    const y = r.y - size - 3 / s;
    this.graphics.roundRect(x, y, size, size * 0.78, 2 / s).fill({ color: LOCKED_COLOR });
    this.graphics
      .moveTo(x + size * 0.22, y)
      .lineTo(x + size * 0.22, y - size * 0.25)
      .arc(x + size * 0.5, y - size * 0.25, size * 0.28, Math.PI, 0, false)
      .lineTo(x + size * 0.78, y)
      .stroke({ width: 1.4 / s, color: LOCKED_COLOR });
  }
}

/** 点列的外接矩形；空 = null（不足 3 点画不成多边形，同样按空处理） */
function boundsOfPoints(points: readonly IPoint[]): IRect | null {
  if (points.length < 3) return null;
  return unionRects(points.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 })));
}
