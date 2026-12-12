import { Container, Point } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { IRect } from '../../common/geometry';

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4;
const ZOOM_STEP = 1.2;

/** 缩放宿主：ViewportService 实现——viewport/widgetLayer 于 initialize 后就绪 */
export interface IViewportZoomHost {
  readonly viewport: Viewport;
  readonly widgetLayer: Container;
  getRendererSize(): { width: number; height: number };
  /** 立即路径的手动同步；sync=true 立即刷新 vpScale$/vpBounds$（启动恢复供 culling 同帧读取） */
  onMoved(sync?: boolean): void;
}

/** 视口相机缩放（docs/03-render-and-interaction/render-engine.md）：setPageScale 两条路径（animate / immediate 精确
 *  归位）、zoomIn/Out、zoomToFit。无自有监听——副作用经 viewport 本体。 */
export class ViewportZoom {
  constructor(private readonly host: IViewportZoomHost) {}

  setPageScale(scale: number, focus?: { x: number; y: number }, immediate = false): void {
    const viewport = this.host.viewport;
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    // 三处数学修正：
    // ① focus 缺省直用 viewport.center——pixi-viewport v6 的 center 本就是世界
    //    坐标（屏幕中心的 toWorld 值），再过一次 toWorld 是二次换算（纯缩放
    //    轨道上恰好幂等掩盖了漂移，平移后 focus 即错位）；
    // ② 比例项 old/new：保持 focus 世界点停在同一屏幕位置的正确目标是
    //    P = f + (c_w − f)·(s/s′)——原写成 new/old；
    // ③ immediate 分支改 moveCenter：animate({ position }) 的 position 是
    //    moveCenter 的世界中心目标（AnimatePlugin 源码语义），而
    //    viewport.position 是平移量——同数异义，cmd+0 曾半屏级跳动。
    // 不能省略 position：pixi-viewport AnimatePlugin 在 keepCenter=true 时不 emit
    // 'moved'，vpScale$/vpBounds$ 将永远滞后（setPageScale(1) 后 HUD 显示与 LOD
    // 联动全部失真，浏览器实测）。
    const f = focus ?? viewport.center;
    const ratio = viewport.scale.x / clamped;
    const target = new Point(
      f.x + (viewport.center.x - f.x) * ratio,
      f.y + (viewport.center.y - f.y) * ratio,
    );
    if (immediate) {
      // 立即精确路径（zoom100 专用）：AnimatePlugin 是收敛式插值（每帧
      // scale += (target-scale)*ease），慢环境帧少时停在离目标 1.6%~2.9% 的
      // 残差（CI 两次红实证）——「回 100%」语义要求精确归位。手动设置不
      // emit 'moved'，须经 host.onMoved 自触发 vp 同步 + markRender。
      // 须先取消在飞 Animate：animate() 重入自带替换（add 先 destroy 同名），
      // 本路径绕过了它——残留 Animate 每帧仍按其目标继续插值，把刚设的
      // scale 拉走（CI 实证：cmd+= 动画在飞时 cmd+0，最终停在 1.18）。
      viewport.plugins.remove('animate');
      viewport.scale.set(clamped);
      viewport.moveCenter(target);
      // 渲染标记与 vp 同步统一经 host.onMoved（service 侧 markRender + scheduleVpSync）
      this.host.onMoved();
      return;
    }
    viewport.animate({
      time: 200,
      scale: clamped,
      position: target,
      // Animate 的 scale 是**收敛式插值**（每帧按 ease 逼近目标），收尾留
      // 1.6%~3% 残差（CI 实测 1.3934 vs 目标 1.44）。缩放次数、HUD 与 LOD 都按
      // 精确倍数解读——残差会让「按三次放大」拿不到 1.728。收尾一次性对齐目标值；
      // 中心由 Animate.complete() 的 moveCenter(position) 负责，这里只补 scale。
      callbackOnComplete: () => {
        viewport.scale.set(clamped);
        this.host.onMoved();
      },
    });
  }

  /** 立即恢复视口中心与缩放（跳过动画、同步刷新状态流，供刷新/切换画布恢复视口用） */
  setView(centerX: number, centerY: number, scale: number): void {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    this.host.viewport.plugins.remove('animate');
    this.host.viewport.scale.set(clamped);
    this.host.viewport.moveCenter(new Point(centerX, centerY));
    this.host.onMoved(true);
  }

  /** 小地图漫游：取消在飞动画，立即把视口中心移到世界坐标（只读允许）。 */
  panToWorld(x: number, y: number): void {
    this.host.viewport.plugins.remove('animate');
    this.host.viewport.moveCenter(new Point(x, y));
    this.host.onMoved();
  }

  zoomIn(): void {
    this.setPageScale(this.host.viewport.scale.x * ZOOM_STEP);
  }

  zoomOut(): void {
    this.setPageScale(this.host.viewport.scale.x / ZOOM_STEP);
  }

  zoomToFit(padding = 100, immediate = false): void {
    if (this.host.widgetLayer.children.length === 0) {
      this.setPageScale(1, undefined, immediate);
      return;
    }
    this.fitBounds(this.host.widgetLayer.getLocalBounds(), padding, immediate);
  }

  /** 自适应居中指定世界包围盒（宽高取小，钳制至 [MIN_SCALE, 1]） */
  fitBounds(b: IRect, padding = 100, immediate = false): void {
    if (
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y) ||
      !Number.isFinite(b.width) ||
      !Number.isFinite(b.height) ||
      (b.width <= 0 && b.height <= 0)
    ) {
      this.setPageScale(1, undefined, immediate);
      return;
    }
    const size = this.host.getRendererSize();
    const availW = Math.max(1, size.width - padding * 2);
    const availH = Math.max(1, size.height - padding * 2);
    // 宽高取小确保两轴都不出画布（旧实现误用 Math.max 导致宽/高图被裁切）
    const fitX = b.width > 0 ? availW / b.width : 1;
    const fitY = b.height > 0 ? availH / b.height : 1;
    const scale = Math.max(MIN_SCALE, Math.min(fitX, fitY, 1));
    const center = new Point(b.x + b.width / 2, b.y + b.height / 2);
    if (immediate) {
      this.host.viewport.plugins.remove('animate');
      this.host.viewport.scale.set(scale);
      this.host.viewport.moveCenter(center);
      this.host.onMoved(true);
      return;
    }
    this.host.viewport.animate({
      time: 200,
      scale,
      position: center,
      callbackOnComplete: () => {
        this.host.viewport.scale.set(scale);
        this.host.onMoved();
      },
    });
  }
}
