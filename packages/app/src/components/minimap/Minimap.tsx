import { useEffect, useRef } from 'react';
import type { IMinimapItem } from '@spinth/core';
import { spinthCommands } from '../../store/commands';
import { Icon } from '../Icon';
import {
  computeMinimapTransform,
  minimapToWorld,
  viewportMinimapRect,
  worldToMinimap,
  type IMinimapTransform,
} from './minimapMath';

/** 可折叠小地图（docs/05-ui-and-platform/ui-layer.md）：2D canvas 缩略块 + 视口框；
 *  命令式订阅 + rAF 合批，不进入 React 渲染循环；点击/拖拽只调 panToWorld（零 Yjs 写）。 */
export function Minimap({ shifted = false, onClose }: { shifted?: boolean; onClose?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<IMinimapTransform | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    let disposed = false;
    const draw = (): void => {
      frame = 0;
      if (disposed) return;
      const css = canvas.getBoundingClientRect();
      if (css.width <= 0 || css.height <= 0) return;
      const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
      const width = Math.round(css.width * dpr);
      const height = Math.round(css.height * dpr);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, css.width, css.height);
      const items: readonly IMinimapItem[] = spinthCommands.getMinimapItems();
      const vp = spinthCommands.getViewportBounds();
      if (!vp) return;
      const t = computeMinimapTransform(items, vp, css.width, css.height);
      transformRef.current = t;
      for (const item of items) {
        const p = worldToMinimap(item.x, item.y, t);
        ctx.fillStyle = item.color;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(
          Math.round(p.x),
          Math.round(p.y),
          Math.max(1, Math.round(item.width * t.scale)),
          Math.max(1, Math.round(item.height * t.scale)),
        );
      }
      ctx.globalAlpha = 1;
      const vr = viewportMinimapRect(vp, t);
      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--spinth-accent').trim() ||
        '#7c5cfc';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(vr.x, vr.y, Math.max(2, vr.width), Math.max(2, vr.height));
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    schedule();
    const unsub = spinthCommands.subscribeMinimap(schedule);
    const themeObserver =
      typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule);
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => {
      disposed = true;
      if (frame !== 0) cancelAnimationFrame(frame);
      unsub();
      themeObserver?.disconnect();
    };
  }, []);

  const worldAt = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const t = transformRef.current;
    const canvas = canvasRef.current;
    if (!t || !canvas) return null;
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return minimapToWorld(e.clientX - r.left, e.clientY - r.top, t);
  };

  const pan = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const p = worldAt(e);
    if (p) spinthCommands.panToWorld(p.x, p.y);
  };

  return (
    <div
      data-spinth-minimap=""
      data-spinth-ui=""
      className={`absolute bottom-full z-10 mb-2 h-28 w-44 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-edge bg-surface/95 shadow-pop transition-[right] duration-150 max-[760px]:max-w-[calc(100vw-1.5rem)] ${
        shifted ? 'right-[min(12.5rem,max(0px,calc(100vw-12.75rem)))]' : 'right-0'
      }`}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="小地图"
        className="h-full w-full touch-none"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pan(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) pan(e);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      />
      {onClose && (
        <button
          type="button"
          aria-label="关闭小地图"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="absolute right-1 top-1 z-10 flex h-5 w-5 items-center justify-center rounded-md bg-surface/85 text-ink-3 transition hover:bg-surface-hover hover:text-ink active:scale-95"
        >
          <Icon name="close" size={12} />
        </button>
      )}
    </div>
  );
}
