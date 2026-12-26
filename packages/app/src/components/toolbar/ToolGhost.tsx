import { useEffect, useRef, type ReactNode } from 'react';
import { useSpinthStore } from '../../store/spinthStore';
import { Icon, type IconName } from '../Icon';
import { SHAPE_TYPE_OPTIONS, STICKY_COLOR_OPTIONS } from '@spinth/core';
import { computeGhostGeometry, OUTLINE_MODES, type IGhostGeometry } from './toolGhostMath';

const CHROME_SEL =
  'header, [data-spinth-toolbar], [data-spinth-tool-flyout], [data-spinth-diagram-library], [data-spinth-history], [data-spinth-zoom], [data-spinth-action-bar], [data-spinth-context-menu], [data-spinth-radial-menu], [data-spinth-ui], [data-spinth-ui-modal]';

/**
 * 工具幽灵（docs/05-ui-and-platform/ui-layer.md）：sticky/shape/frame/mind/org 输出
 * 1:1 世界尺寸×pageScale 的半透明轮廓；text/line/pen/symbol/sequence/uml/bpmn 维持 32×32 徽标。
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
  uml: { icon: 'uml', tone: 'text-tool-shape' },
  bpmn: { icon: 'bpmn', tone: 'text-tool-shape' },
  text: { icon: 'text', tone: 'text-tool-text' },
  line: { icon: 'connector', tone: 'text-tool-line' },
  pen: { icon: 'pen', tone: 'text-tool-pen' },
  sticky: { icon: 'sticky', tone: 'text-tool-sticky' },
  mind: { icon: 'mindmap', tone: 'text-tool-mind' },
  org: { icon: 'orgchart', tone: 'text-tool-mind' },
};

const SHAPE_COMMON = {
  fill: 'var(--spinth-tool-shape-soft)',
  fillOpacity: 0.78,
  stroke: 'var(--spinth-tool-shape)',
  strokeOpacity: 0.65,
  strokeWidth: 1.5,
  vectorEffect: 'non-scaling-stroke' as const,
};
const SHAPE_BOX = { x: 1, y: 1, width: 138, height: 70 };
const SHAPE_PRIMS: Record<string, ReactNode> = {
  'round-rect': <rect {...SHAPE_BOX} rx={12} {...SHAPE_COMMON} />,
  ellipse: <ellipse cx={70} cy={36} rx={69} ry={35} {...SHAPE_COMMON} />,
  diamond: <polygon points="70,1 139,36 70,71 1,36" {...SHAPE_COMMON} />,
  'triangle-up': <polygon points="70,1 139,71 1,71" {...SHAPE_COMMON} />,
  hexagon: <polygon points="35,1 105,1 139,36 105,71 35,71 1,36" {...SHAPE_COMMON} />,
  stadium: <rect {...SHAPE_BOX} rx={35} {...SHAPE_COMMON} />,
  rect: <rect {...SHAPE_BOX} rx={0} {...SHAPE_COMMON} />,
};

function ShapeOutline({ type }: { type: string }) {
  const prim = SHAPE_PRIMS[type];
  if (prim) {
    return (
      <svg viewBox="0 0 140 72" className="h-full w-full">
        {prim}
      </svg>
    );
  }
  // 其余流程图型：卡片底色轮廓 + 居中当前形状图标（不猜未覆盖几何）
  return (
    <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-tool-shape/65 bg-tool-shape-soft/75 text-tool-shape">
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
      <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-edge-strong bg-surface/65">
        <div className="h-[18%] min-h-4 border-b border-edge bg-surface-hover/80" />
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
  const shapeType = toolOptions['shape']?.type ?? 'round-rect';
  const activeOptionSig = JSON.stringify(toolOptions[cursorMode] ?? null);
  const hidden = (cursorMode === 'mind' || cursorMode === 'org') && suppressed;
  const isOutline = OUTLINE_MODES.has(cursorMode);
  const replayRef = useRef<(() => void) | null>(null);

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

    const place = (x: number, y: number, target?: EventTarget | null): void => {
      const inside =
        !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      const overChrome = target instanceof Element && Boolean(target.closest(CHROME_SEL));
      const show = inside && !overChrome;
      el.style.opacity = show ? '0.6' : '0';
      if (show) {
        el.style.transform = `translate3d(${x + geometry.offsetX}px, ${y + geometry.offsetY}px, 0)`;
      }
    };
    const onMove = (e: PointerEvent): void => {
      if (!canvas?.isConnected) requery();
      const coalesced = e.getCoalescedEvents?.();
      const last = coalesced && coalesced.length > 0 ? coalesced[coalesced.length - 1]! : e;
      place(last.clientX, last.clientY, e.target);
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const replayPointer = (): void => {
      const p = pointerRef.current;
      if (!p) return;
      const target = typeof document !== 'undefined' ? document.elementFromPoint?.(p.x, p.y) : null;
      place(p.x, p.y, target);
    };
    replayRef.current = replayPointer;

    // pageScale 高频流：不订阅 React，只更新尺寸并重放最后指针位置
    const unsub = useSpinthStore.subscribe((s) => {
      if (s.pageScale === scale) return;
      scale = s.pageScale;
      geometry = computeGhostGeometry(cursorMode, scale);
      applySize();
      replayPointer();
    });

    // body 顶层 Portal 浮层（轮盘/右键菜单/二级菜单/弹窗）卸载时，若幽灵曾因悬停浮层被隐藏则立即原地恢复
    let bodyMo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      bodyMo = new MutationObserver((records) => {
        if (el.style.opacity !== '0') return;
        if (records.some((r) => r.removedNodes.length > 0)) replayPointer();
      });
      bodyMo.observe(document.body, { childList: true });
    }

    replayPointer();
    return () => {
      replayRef.current = null;
      bodyMo?.disconnect();
      unsub();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('scroll', remeasure, { capture: true });
      ro?.disconnect();
    };
  }, [def, hidden, cursorMode]);

  // 同 cursorMode 切换子类型（如轮盘/二级菜单内切形状或线型）后浮层卸载，立即原地重放幽灵显隐
  useEffect(() => {
    replayRef.current?.();
  }, [activeOptionSig]);

  if (!def || hidden) return null;
  const stickyColor = toolOptions['sticky']?.color ?? STICKY_COLOR_OPTIONS[0]?.id ?? '';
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
          <Icon name={def.icon} size={17} strokeWidth={2} />
        </div>
      )}
    </div>
  );
}
