import { Circle, Container, FederatedPointerEvent, Graphics, Rectangle } from 'pixi.js';
import { markRender } from '../../common/render';
import type { IRect } from '../../common/geometry';
import type { HandleDir } from './resizeMath';
import { rotatePointAround, rotatedRectCorners } from './rotateMath';
import { ResizeSizeBadge, type IResizeSizeBadgeState } from './resizeSizeBadge';
import {
  ROTATE_CURSOR,
  ROTATE_ZONE_HIT_RADIUS,
  rotateZoneCenters,
  type RotateCorner,
} from './rotateZones';
import {
  HANDLE_FILL,
  HANDLE_HIT_RADIUS,
  HANDLE_HOVER_RADIUS,
  HANDLE_RADIUS,
  HANDLE_SHADOW_ALPHA,
  HANDLE_SHADOW_COLOR,
  HANDLE_SHADOW_EXTRA,
  HANDLE_SHADOW_OFFSET_Y,
  HANDLE_STROKE_WIDTH,
  SELECTION_COLOR,
  SELECTION_LINE_WIDTH,
} from '../../common/selectionStyle';

const HANDLE_COLOR = HANDLE_FILL;
const HANDLE_BORDER = SELECTION_COLOR;

/** 四角可见抓手的方向集（边中点抓手不做——边上 hover 热区即可拉伸，视觉更干净） */
const CORNERS: HandleDir[] = ['nw', 'ne', 'se', 'sw'];
const ROTATE_CORNERS: RotateCorner[] = ['nw', 'ne', 'se', 'sw'];
/** 四边不可见热区方向集 */
const EDGES: HandleDir[] = ['n', 'e', 's', 'w'];
/** 边缘热区厚度（屏幕像素）：hover 出 ns/ew-resize 光标，按下走对应边缩放 */
const EDGE_HOT_SIZE = 10;
/** 短件让位（docs/04-widgets-and-diagrams/sequence-diagram.md）：选中件的边在屏幕上短于 EDGE_HOT_SIZE +
 *  本值时，热区按「屏幕边长 − 本值」收窄，保证两条对边热区之间至少留这么厚的中段
 *  可拖（热区各伸入件内 t/2）——16px 高的激活条按固定 10 算中段只剩 6px、缩放
 *  ≤ 0.625× 时为 0（拖条身只会拖成缩放）。边长 ≥ 18px 的件逐值不变 */
const EDGE_HOT_MIN_BODY = 8;
/** 四角外侧旋转热区（无可见圆点；中心/命中半径在 rotateZones 单源）。 */

const HANDLE_POSITIONS: Record<HandleDir, (r: IRect) => { x: number; y: number }> = {
  nw: (r) => ({ x: r.x, y: r.y }),
  n: (r) => ({ x: r.x + r.width / 2, y: r.y }),
  ne: (r) => ({ x: r.x + r.width, y: r.y }),
  e: (r) => ({ x: r.x + r.width, y: r.y + r.height / 2 }),
  se: (r) => ({ x: r.x + r.width, y: r.y + r.height }),
  s: (r) => ({ x: r.x + r.width / 2, y: r.y + r.height }),
  sw: (r) => ({ x: r.x, y: r.y + r.height }),
  w: (r) => ({ x: r.x, y: r.y + r.height / 2 }),
};

/** 单选元素的边框 + 四角缩放手柄 + 四边不可见缩放热区 + 旋转柄（docs/03-render-and-interaction/selection-and-transform.md）。
 *  随视口缩放反向补偿；θ≠0 时边框/角柄绕中心随转、边热区隐藏（docs/03-render-and-interaction/selection-and-transform.md）。 */
export class RectEditorVm {
  readonly root = new Container();
  private border = new Graphics();
  private handles = new Map<HandleDir, Graphics>();
  private edgeZones = new Map<HandleDir, Graphics>();
  private rotateZones = new Map<RotateCorner, Graphics>();
  private hoveredDir: HandleDir | null = null;
  private readonly badge: ResizeSizeBadge;
  private readonly angleBadge: ResizeSizeBadge;
  private canRotate = false;
  private cornersOnly = false;

  onHandleDown:
    ((dir: HandleDir, worldX: number, worldY: number, pointerId?: number) => void) | null = null;
  onRotateDown: ((worldX: number, worldY: number, pointerId?: number) => void) | null = null;

  constructor(parent: Container) {
    // passive：root 自身不命中，但子树（热区/手柄）可命中——'none' 会连子元素一起排除
    this.root.eventMode = 'passive';
    this.root.visible = false;
    this.root.addChild(this.border);
    const bind = (dir: HandleDir, g: Graphics): void => {
      g.eventMode = 'static';
      g.cursor = `${dirToCursor(dir)}-resize`;
      g.on('pointerdown', (e) => {
        // 副键 down 不启手势（主键拖拽中按副键 pixi 仍派发 down，会重启手势
        // 覆盖 startRect）；button 缺省放行——touch/pen 归一路径可能无 button
        if (e.button != null && e.button !== 0) return;
        e.stopPropagation();
        this.captureGesturePointer(e);
        const p = this.root.toLocal(e.global);
        this.onHandleDown?.(dir, p.x, p.y, e.pointerId);
      });
    };
    // 旋转热区先加入（层级最下），四角手柄最后加入——pixi 命中从最上层开始，
    // 角缩放柄永远优先于角外侧旋转区。
    for (const dir of ROTATE_CORNERS) {
      const g = new Graphics();
      g.eventMode = 'static';
      g.cursor = ROTATE_CURSOR;
      g.on('pointerdown', (e) => {
        if (e.button != null && e.button !== 0) return;
        e.stopPropagation();
        this.captureGesturePointer(e);
        const p = this.root.toLocal(e.global);
        this.onRotateDown?.(p.x, p.y, e.pointerId);
      });
      this.rotateZones.set(dir, g);
      this.root.addChild(g);
    }
    // 热区先加入（层级在下），四角手柄后加入——pixi 命中测试从最上层子元素开始，
    // 角部小方块优先于边缘热区，光标/手势不会在角落被边抢走
    for (const dir of EDGES) {
      const g = new Graphics(); // 空画：纯 hitArea 热区，不渲染任何像素
      bind(dir, g);
      this.edgeZones.set(dir, g);
      this.root.addChild(g);
    }
    for (const dir of CORNERS) {
      const h = new Graphics();
      bind(dir, h);
      // hover 监听只属于四角可见圆柄：边热区是空 Graphics + Rectangle 命中区，
      // 绑在同一 bind 里会在悬停边时误画圆点并覆写整条边的拉伸热区
      h.on('pointerover', () => {
        if (this.hoveredDir === dir) return;
        this.hoveredDir = dir;
        this.drawCornerHandle(dir, h);
        markRender();
      });
      h.on('pointerout', () => {
        if (this.hoveredDir !== dir) return;
        this.hoveredDir = null;
        this.drawCornerHandle(dir, h);
        markRender();
      });
      this.handles.set(dir, h);
      this.root.addChild(h);
    }
    this.badge = new ResizeSizeBadge(this.root);
    this.angleBadge = new ResizeSizeBadge(this.root);
    parent.addChild(this.root);
  }

  /** 手势期指针捕获（审查 P2）：down 的 DOM 目标（恒 canvas）捕获本指针——
   *  移出窗口松开仍向 window 投递 up，手势不悬挂；up/pointercancel 时浏览器
   *  自动释放。jsdom/桩环境无 capture 能力，尽力而为不炸。 */
  private captureGesturePointer(e: FederatedPointerEvent): void {
    const native = e.nativeEvent;
    if (!(native instanceof Event)) return;
    const el = native.target as Element | null;
    try {
      el?.setPointerCapture?.(e.pointerId);
    } catch {
      // 无效 pointerId（罕见）——放弃捕获，靠 window 级监听兜底
    }
  }

  private rect: IRect | null = null;
  private scale = 1;
  private rotation = 0;
  private verticalOnly = false;

  /** dev 调试：当前编辑框矩形 */
  get debugRect(): IRect | null {
    return this.rect;
  }

  /** dev 调试：当前生效的边热区方向（只沿纵轴缩放的件不出左右两条） */
  get debugEdgeDirs(): HandleDir[] {
    return [...this.edgeZones].filter(([, z]) => z.hitArea !== null).map(([dir]) => dir);
  }

  /** dev 调试：各边热区厚度（世界 px；不生效的边不在列）——短件让位的读数 */
  get debugEdgeZones(): Array<{ dir: HandleDir; thickness: number }> {
    return [...this.edgeZones]
      .filter(([, z]) => z.hitArea !== null)
      .map(([dir, z]) => {
        const a = z.hitArea as Rectangle;
        return { dir, thickness: dir === 'n' || dir === 's' ? a.height : a.width };
      });
  }

  /** dev 调试：nw 角外侧旋转热区中心 + 能力位可见性（E2E 定位用）。 */
  get debugRotateHandle(): { x: number; y: number; visible: boolean } | null {
    if (!this.rect) return null;
    const p = rotateZoneCenters(this.rect, this.rotation, this.scale).nw;
    return { x: p.x, y: p.y, visible: this.canRotate };
  }

  /** rect = 视觉局部矩形（getHostGeom 语义）；rotation = 绕中心角（docs/03-render-and-interaction/selection-and-transform.md）；
   *  canRotate = 能力位闸门（LINE/PEN/MIND_MAP 不出旋转柄）；verticalOnly = 只沿
   *  纵轴缩放的件（IBaseWidgetVm.resizeAxis 探针）不出左右边热区——这两条对它毫无
   *  作用，却会盖满恒宽 10 的激活条条身，使已选中的条抓不住、拖不动 */
  show(
    rect: IRect,
    vpScale: number,
    rotation = 0,
    canRotate = true,
    verticalOnly = false,
    cornersOnly = false,
  ): void {
    this.rect = rect;
    this.scale = vpScale;
    this.rotation = rotation;
    this.verticalOnly = verticalOnly;
    this.canRotate = canRotate;
    this.cornersOnly = cornersOnly;
    this.root.visible = true;
    this.redraw();
  }

  hide(): void {
    this.rect = null;
    this.rotation = 0;
    this.hoveredDir = null;
    this.badge.hide();
    this.angleBadge.hide();
    this.root.visible = false;
    markRender();
  }

  /** 旋转手势实时角度胶囊；up/cancel 隐藏。 */
  showAngle(rect: IRect, scale: number, theta: number): void {
    this.angleBadge.showAngle(rect, scale, theta);
  }

  hideAngle(): void {
    this.angleBadge.hide();
  }

  /** dev 调试：角度胶囊状态（非旋转拖拽期 null）。 */
  get debugAngleBadge(): IResizeSizeBadgeState | null {
    return this.angleBadge.angleState;
  }

  /** 缩放期尺寸胶囊：Service 在 startResize / move 调用，up/cancel/hide 隐藏 */
  showSizeBadge(rect: IRect, scale: number, rotation = 0): void {
    this.badge.show(rect, scale, rotation);
  }

  hideSizeBadge(): void {
    this.badge.hide();
  }

  /** dev 调试：尺寸胶囊状态（隐藏时 null） */
  get debugSizeBadge(): IResizeSizeBadgeState | null {
    return this.badge.state;
  }

  private redraw(): void {
    if (!this.rect) return;
    const r = this.rect;
    const s = this.scale;
    const th = this.rotation;

    // 边框：θ≠0 画旋转四边形（docs/03-render-and-interaction/selection-and-transform.md——框随手柄一起转）
    this.border.clear();
    if (th === 0) {
      this.border.rect(r.x, r.y, r.width, r.height);
    } else {
      const [c0, c1, c2, c3] = rotatedRectCorners(r, th);
      this.border
        .moveTo(c0.x, c0.y)
        .lineTo(c1.x, c1.y)
        .lineTo(c2.x, c2.y)
        .lineTo(c3.x, c3.y)
        .closePath();
    }
    this.border.stroke({ width: SELECTION_LINE_WIDTH / s, color: SELECTION_COLOR });

    for (const [dir, h] of this.handles) this.drawCornerHandle(dir, h);
    // 边缘热区：hitArea 位于该 Graphics 的本地系（root 无位移 → 即世界系），
    // 沿边居中、随 redraw（选中/缩放视图变化）同步更新；θ≠0 隐藏（docs/03-render-and-interaction/selection-and-transform.md
    // 降级——旋转态只出四角，边缩放开口方向的轴对齐语义已失真）
    const axisAligned = th === 0;
    // 短件让位：厚度 = min(EDGE_HOT_SIZE, max(0, 屏幕边长 − EDGE_HOT_MIN_BODY))，
    // 不足时为 0（该边不生效，只留四角）
    const hot = (screenLen: number): number =>
      Math.min(EDGE_HOT_SIZE, Math.max(0, screenLen - EDGE_HOT_MIN_BODY)) / s;
    const tn = hot(r.height * s);
    const te = hot(r.width * s);
    for (const [dir, z] of this.edgeZones) {
      z.hitArea = null;
      if (this.cornersOnly || !axisAligned) continue;
      if (this.verticalOnly && (dir === 'e' || dir === 'w')) continue;
      if (dir === 'n' && tn > 0) {
        z.hitArea = new Rectangle(r.x, r.y - tn / 2, r.width, tn);
      } else if (dir === 's' && tn > 0) {
        z.hitArea = new Rectangle(r.x, r.y + r.height - tn / 2, r.width, tn);
      } else if (dir === 'w' && te > 0) {
        z.hitArea = new Rectangle(r.x - te / 2, r.y, te, r.height);
      } else if (dir === 'e' && te > 0) {
        z.hitArea = new Rectangle(r.x + r.width - te / 2, r.y, te, r.height);
      }
    }

    // 四角外侧不可见旋转热区：角缩放柄在上层，缩放命中永远优先。
    const zones = rotateZoneCenters(r, th, s);
    const zr = ROTATE_ZONE_HIT_RADIUS / s;
    for (const [dir, z] of this.rotateZones) {
      const c = zones[dir];
      z.hitArea = this.canRotate ? new Circle(c.x, c.y, zr) : null;
    }
    markRender();
  }

  /** 四角圆柄：底影 + 白心蓝边 + 圆形命中区；hover 时按屏幕常量放大 */
  private drawCornerHandle(dir: HandleDir, h: Graphics): void {
    if (!this.rect) return;
    const s = this.scale;
    const th = this.rotation;
    const r = this.rect;
    const local = HANDLE_POSITIONS[dir](r);
    const center = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    const p = th === 0 ? local : rotatePointAround(local, center, th);
    const radius = (this.hoveredDir === dir ? HANDLE_HOVER_RADIUS : HANDLE_RADIUS) / s;
    h.clear();
    h.circle(p.x, p.y + HANDLE_SHADOW_OFFSET_Y / s, radius + HANDLE_SHADOW_EXTRA / s).fill({
      color: HANDLE_SHADOW_COLOR,
      alpha: HANDLE_SHADOW_ALPHA,
    });
    h.circle(p.x, p.y, radius)
      .fill({ color: HANDLE_COLOR })
      .stroke({ width: HANDLE_STROKE_WIDTH / s, color: HANDLE_BORDER });
    h.hitArea = new Circle(p.x, p.y, HANDLE_HIT_RADIUS / s);
    // θ≠0 光标量化 8 向（自绘旋转光标不做——量化是零成本近似）
    h.cursor = th === 0 ? `${dirToCursor(dir)}-resize` : `${quantizedDir(dir, th)}-resize`;
  }
}

function dirToCursor(dir: HandleDir): string {
  switch (dir) {
    case 'n':
    case 's':
      return 'ns';
    case 'e':
    case 'w':
      return 'ew';
    case 'ne':
    case 'sw':
      return 'nesw';
    default:
      return 'nwse';
  }
}

/** 手柄方向向量（世界系 y 向下） */
const DIR_VECS: Record<HandleDir, { x: number; y: number }> = {
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
  nw: { x: -1, y: -1 },
};
const CURSOR_DIRS: Array<{ v: { x: number; y: number }; name: string }> = [
  { v: { x: 0, y: -1 }, name: 'ns' },
  { v: { x: 1, y: -1 }, name: 'nesw' },
  { v: { x: 1, y: 0 }, name: 'ew' },
  { v: { x: 1, y: 1 }, name: 'nesw' },
  { v: { x: 0, y: 1 }, name: 'ns' },
  { v: { x: -1, y: 1 }, name: 'nwse' },
  { v: { x: -1, y: 0 }, name: 'ew' },
  { v: { x: -1, y: -1 }, name: 'nwse' },
];

/** θ≠0 时手柄拖拽方向 = 基础方向旋转 θ 后量化到最近 8 向（光标近似） */
function quantizedDir(dir: HandleDir, theta: number): string {
  const rotated = rotatePointAround(DIR_VECS[dir], { x: 0, y: 0 }, theta);
  let best = CURSOR_DIRS[0]!;
  let bestDot = -Infinity;
  for (const c of CURSOR_DIRS) {
    const len = Math.hypot(c.v.x, c.v.y) * Math.hypot(rotated.x, rotated.y) || 1;
    const dot = (c.v.x * rotated.x + c.v.y * rotated.y) / len;
    if (dot > bestDot) {
      bestDot = dot;
      best = c;
    }
  }
  return best.name;
}
