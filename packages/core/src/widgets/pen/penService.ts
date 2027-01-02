import { BehaviorSubject } from 'rxjs';
import type { IActionBarOption } from '../../types';
import { Disposable } from '../../base/disposable';
import { colorLabel, PEN_COLOR_PALETTE } from '../../common/colorPalettes';
export { PEN_COLOR_PALETTE };
import { isHex6 } from '../../common/color';
import { genId } from '../../common/id';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerEventInfo,
  IViewportService,
} from '../../types';
import type { PenModel } from './penModel';

/** 采样节流间隔（对齐 60fps 指针帧率） */
const SAMPLE_MS = 16;
/** 最小屏幕采样步长（px）：低于此位移的慢速拖动/抖动不产生新采样点 */
const MIN_SAMPLE_DIST_PX = 2.5;

export const PEN_COLOR_OPTIONS = PEN_COLOR_PALETTE.map((hex) => ({
  id: hex,
  label: colorLabel(hex),
  swatch: hex,
}));

/** 笔宽四档（线宽笔宽批）：2/4/8/12，默认 4——icon 圆点大小示意；
 *  flyout 第二组与 ActionBar popover 共用；超越既有设计两档（2/6） */
export const PEN_WIDTH_STEPS = [2, 4, 8, 12] as const;
export const PEN_WIDTH_OPTIONS: IActionBarOption[] = PEN_WIDTH_STEPS.map((n) => ({
  id: String(n),
  label: `${n} 像素笔宽`,
  icon: `pen-width-${n}`,
}));

/** 画笔交互层：pen 工具按下起笔 → move 节流 + 最小步长采样 → up 收笔 */
export class PenService extends Disposable {
  /** 工具默认颜色（会话级，docs/04-widgets-and-diagrams/widget-system.md——初始 #1f2937 = 原创建硬编码值） */
  private defaultColor = '#1f2937';
  readonly defaultColor$ = new BehaviorSubject<string>(this.defaultColor);

  /** 工具默认笔宽（会话级，线宽笔宽批）：四档 2/4/8/12，默认 4（与 schema default 同源） */
  private defaultWidth = 4;
  readonly defaultStrokeWidth$ = new BehaviorSubject<number>(4);

  private drawingId: string | null = null;
  private lastSample = 0;
  private lastPt: [number, number] | null = null;

  get defaultPenColor(): string {
    return this.defaultColor;
  }

  get defaultStrokeWidth(): number {
    return this.defaultWidth;
  }

  /** 工具坞/ActionBar 写通道：档位制（非档位值静默拒绝，line 宽同款） */
  setDefaultStrokeWidth(w: number): void {
    if (!PEN_WIDTH_STEPS.includes(w as (typeof PEN_WIDTH_STEPS)[number])) return;
    if (w === this.defaultWidth) return;
    this.defaultWidth = w;
    this.defaultStrokeWidth$.next(w);
  }

  /** 工具坞二级菜单写通道（hex 校验；非手势无编辑冲突面） */
  setDefaultPenColor(hex: string): void {
    if (!isHex6(hex)) return;
    if (hex === this.defaultColor) return;
    this.defaultColor = hex;
    this.defaultColor$.next(hex);
  }

  constructor(
    private viewport: IViewportService,
    private engine: IDataEngineService,
    private history: IHistoryService,
  ) {
    super();
  }

  initialize(): void {
    this.viewport.registerGlobalEventListener('pen', {
      onPointerDown: (e) => this.onPointerDown(e),
      onPointerMove: (e) => this.onPointerMove(e),
      onPointerUp: (e) => this.onPointerUp(e),
      onPointerUpOutside: (e) => this.onPointerUp(e),
      // 手势取消：打断 ≠ 点击——残留笔按 up 同款收尾
      // （<2 点删除防孤儿、已成形笔 stopCapturing 切 undo 项），不选中新件
      onPointerCancel: () => this.onPointerUp(),
    });
  }

  private onPointerDown(e: IPointerEventInfo): void {
    const id = genId();
    this.drawingId = id;
    this.lastSample = 0;
    this.lastPt = [e.world.x, e.world.y];
    this.engine.add({
      id,
      type: 'PEN',
      zOrder: this.engine.genInitialOrder(),
      points: [[e.world.x, e.world.y]],
      color: this.defaultColor,
      // 默认档零字段（fontSize 先例）：=4 不落库回落 schema default
      ...(this.defaultWidth !== 4 ? { strokeWidth: this.defaultWidth } : {}),
    } as never);
  }

  private onPointerMove(e: IPointerEventInfo): void {
    if (!this.drawingId) return;
    const now = performance.now();
    if (now - this.lastSample < SAMPLE_MS) return;
    const minWorldDist = MIN_SAMPLE_DIST_PX / (this.viewport.vpScale$.value || 1);
    const last = this.lastPt;
    if (last && Math.hypot(e.world.x - last[0], e.world.y - last[1]) < minWorldDist) return;
    const pt: [number, number] = [e.world.x, e.world.y];
    this.lastSample = now;
    this.lastPt = pt;
    const model = this.engine.getModelById(this.drawingId) as PenModel | undefined;
    // Y.Array 增量 push（update 帧只含新点，docs/03-render-and-interaction/performance.md）
    model?.appendPoint(pt);
  }

  private onPointerUp(e?: IPointerEventInfo): void {
    this.lastPt = null;
    if (!this.drawingId) return;
    const model = this.engine.getModelById(this.drawingId) as PenModel | undefined;
    if (model) {
      const raw = (model.toJSON() as unknown as { points?: unknown }).points;
      const pts = Array.isArray(raw) ? raw : [];
      let count = pts.length;
      if (e?.world) {
        const tail = pts[pts.length - 1] as [number, number] | undefined;
        const next: [number, number] = [e.world.x, e.world.y];
        if (!tail || tail[0] !== next[0] || tail[1] !== next[1]) {
          model.appendPoint(next);
          count += 1;
        }
      }
      // 单点（未拖动）→ 删除；补采末点后达到 2 点则成笔
      if (count < 2) {
        this.engine.removeByIds([this.drawingId]);
      } else {
        this.history.stopCapturing();
      }
    }
    this.drawingId = null;
  }
}
