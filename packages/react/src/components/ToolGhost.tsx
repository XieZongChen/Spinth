import { useEffect, useRef } from 'react';
import { useSpinthStore } from '../store/spinthStore';
import { Icon, type IconName } from './Icon';
import { SHAPE_TYPE_OPTIONS } from '@spinth/core';
import { computeGhostGeometry, type IGhostGeometry } from './toolGhostMath';

/**
 * 工具幽灵（docs/05-ui-and-platform/ui-layer.md）：sticky/shape/frame/mind/org 输出
 * 1:1 世界尺寸×pageScale 的半透明轮廓；text/line/pen/symbol/sequence 维持 32×32 徽标。
 * 坐标与缩放坐标全部 ref/style 直写，pageScale 不触发 React 重渲染。
 */

interface GhostToolDef {
  icon: IconName;
  tone: string;
}

const GHOST_TOOLS: Partial<Record<string, GhostToolDef>> = {
  shape: { icon: 'shape', tone: 'text-tool-shape' },
  symbol: { icon: 'symbol', tone: 'text-tool-shape' },
  frame: { icon: 'frame', tone: 'text-tool-shape' },
  sequence: { icon: 'sequence', tone: 'text-tool-shape' },
  text: { icon: 'text', tone: 'text-tool-text' },
  line: { icon: 'connector', tone: 'text-tool-line' },
  pen: { icon: 'pen', tone: 'text-tool-pen' },
  sticky: { icon: 'sticky', tone: 'text-tool-sticky' },
  mind: { icon: 'mindmap', tone: 'text-tool-mind' },
  org: { icon: 'orgchart', tone: 'text-tool-mind' },
};

const OUTLINE_MODES = new Set(['sticky', 'shape', 'frame', 'mind', 'org']);

function ShapeOutline({ type }: { type: string }) {
  const common = {
    fill: 'currentColor',
    fillOpacity: 0.08,
    stroke: 'currentColor',
    strokeWidth: 1.5,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  const box = { x: 1, y: 1, width: 118, height: 78 };
  if (type === 'round-rect') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <rect {...box} rx={16} {...common} />
      </svg>
    );
  }
  if (type === 'ellipse') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <ellipse cx={60} cy={40} rx={59} ry={39} {...common} />
      </svg>
    );
  }
  if (type === 'diamond') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <polygon points="60,1 119,40 60,79 1,40" {...common} />
      </svg>
    );
  }
  if (type === 'triangle-up') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <polygon points="60,1 119,79 1,79" {...common} />
      </svg>
    );
  }
  if (type === 'hexagon') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <polygon points="30,1 90,1 119,40 90,79 30,79 1,40" {...common} />
      </svg>
    );
  }
  if (type === 'rect') {
    return (
      <svg viewBox="0 0 120 80" className="h-full w-full text-tool-shape">
        <rect {...box} rx={3} {...common} />
      </svg>
    );
  }
  // 其余流程图型：虚线轮廓 + 居中当前形状图标（不猜未覆盖几何）
  return (
    <div className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-tool-shape bg-tool-shape/10 text-tool-shape">
      <Icon
        name={(SHAPE_TYPE_OPTIONS.find((o) => o.id === type)?.icon ?? 'shape') as IconName}
        size={18}
        strokeWidth={2}
      />
    </div>
  );
}

function OutlineBody({
  mode,
  shapeType,
  stickyColor,
}: {
  mode: string;
  shapeType: string;
  stickyColor: string;
}) {
  if (mode === 'sticky') {
    return (
      <div
        className="h-full w-full rounded-lg border border-tool-sticky shadow-pop"
        style={{ backgroundColor: stickyColor, opacity: 0.55 }}
      />
    );
  }
  if (mode === 'shape') return <ShapeOutline type={shapeType} />;
  if (mode === 'frame') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden rounded-md border border-dashed border-tool-shape bg-tool-shape/5">
        <div className="h-[18%] min-h-4 border-b border-tool-shape/40 bg-tool-shape/10" />
      </div>
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center gap-1 rounded-full border border-tool-mind bg-tool-mind/10 text-tool-mind">
      <Icon name={mode === 'org' ? 'orgchart' : 'mindmap'} size={16} strokeWidth={2} />
    </div>
  );
}

export function ToolGhost() {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const suppressed = useSpinthStore((s) => s.mindGhostSuppressed);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const ref = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);

  const def = GHOST_TOOLS[cursorMode];
  const shapeType = toolOptions['shape']?.type ?? 'rect';
  const shapeIcon = (SHAPE_TYPE_OPTIONS.find((o) => o.id === shapeType)?.icon ??
    'shape') as IconName;
  const icon = cursorMode === 'shape' ? shapeIcon : def?.icon;
  const hidden = (cursorMode === 'mind' || cursorMode === 'org') && suppressed;
  const isOutline = OUTLINE_MODES.has(cursorMode);

  useEffect(() => {
    const track = (e: PointerEvent): void => {
      pointerRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('pointermove', track, { passive: true });
    return () => window.removeEventListener('pointermove', track);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !def || hidden) return;
    let canvas = document.querySelector('#stage-container canvas') as HTMLElement | null;
    let rect = canvas?.getBoundingClientRect() ?? null;
    let ro: ResizeObserver | null = null;
    let scale = useSpinthStore.getState().pageScale;
    let geometry: IGhostGeometry = computeGhostGeometry(cursorMode, scale);

    const applySize = (): void => {
      el.style.width = `${geometry.width}px`;
      el.style.height = `${geometry.height}px`;
    };
    applySize();

    const observe = (): void => {
      ro?.disconnect();
      ro = null;
      const c = canvas;
      if (c && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          rect = c.getBoundingClientRect();
        });
        ro.observe(c);
      }
    };
    const requery = (): void => {
      canvas = document.querySelector('#stage-container canvas') as HTMLElement | null;
      rect = canvas?.getBoundingClientRect() ?? null;
      observe();
    };
    requery();
    const remeasure = (): void => {
      rect = canvas?.getBoundingClientRect() ?? null;
    };
    window.addEventListener('resize', remeasure);
    window.addEventListener('scroll', remeasure, { capture: true, passive: true });

    const place = (x: number, y: number): void => {
      const inside =
        !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      el.style.opacity = inside ? '0.6' : '0';
      if (inside) {
        el.style.transform = `translate3d(${x + geometry.offsetX}px, ${y + geometry.offsetY}px, 0)`;
      }
    };
    const onMove = (e: PointerEvent): void => {
      if (!canvas?.isConnected) requery();
      const coalesced = e.getCoalescedEvents?.();
      const last = coalesced && coalesced.length > 0 ? coalesced[coalesced.length - 1]! : e;
      place(last.clientX, last.clientY);
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    // pageScale 高频流：不订阅 React，只更新尺寸并重放最后指针位置
    const unsub = useSpinthStore.subscribe((s) => {
      if (s.pageScale === scale) return;
      scale = s.pageScale;
      geometry = computeGhostGeometry(cursorMode, scale);
      applySize();
      const p = pointerRef.current;
      if (p) place(p.x, p.y);
    });

    const p0 = pointerRef.current;
    if (p0) place(p0.x, p0.y);
    return () => {
      unsub();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('scroll', remeasure, { capture: true });
      ro?.disconnect();
    };
  }, [def, hidden, cursorMode]);

  if (!def || hidden) return null;
  const stickyColor = toolOptions['sticky']?.color ?? '#fff3b0';
  return (
    <div
      ref={ref}
      aria-hidden
      data-spinth-tool-ghost={cursorMode}
      data-spinth-ghost-kind={isOutline ? 'outline' : 'badge'}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        opacity: 0,
        pointerEvents: 'none',
        zIndex: 30,
        willChange: 'transform, opacity, width, height',
      }}
    >
      {isOutline ? (
        <OutlineBody mode={cursorMode} shapeType={shapeType} stickyColor={stickyColor} />
      ) : (
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg border border-edge bg-surface/70 ${def.tone}`}
        >
          <Icon name={icon ?? def.icon} size={17} strokeWidth={2} />
        </div>
      )}
    </div>
  );
}
