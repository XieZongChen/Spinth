import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSpinthStore } from '../../store/spinthStore';
import { spinthCommands } from '../../store/commands';
import { useRovingFocus } from '../../a11y/useRovingFocus';
import { announce } from '../../a11y/announcement';
import { BAR_HEIGHT_EST, BAR_WIDTH_FALLBACK, computeBarLayout } from './actionBarLayout';
import { Icon } from '../Icon';
import type { IconName } from '../Icon';
import { PopoverControl } from './PopoverControl';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { Tooltip } from '../feedback/Tooltip';
import { lazyRetry } from '../lazyUi';
import type { IActionBarSchema } from '@spinth/core';

interface TopObstacle {
  left: number;
  right: number;
  bottom: number;
}

interface LeftObstacle {
  right: number;
  top: number;
  bottom: number;
}

const TOP_ISLAND_SELECTORS = [
  '[data-spinth-island="top-left"]',
  '[data-spinth-island="top-right"]',
] as const;

function sameObstacles(a: readonly TopObstacle[], b: readonly TopObstacle[]): boolean {
  return (
    a.length === b.length &&
    a.every((o, i) => {
      const p = b[i]!;
      return (
        Math.abs(o.left - p.left) < 0.5 &&
        Math.abs(o.right - p.right) < 0.5 &&
        Math.abs(o.bottom - p.bottom) < 0.5
      );
    })
  );
}

function sameLeftObstacle(a: LeftObstacle | null, b: LeftObstacle | null): boolean {
  if (!a || !b) return a === b;
  return (
    Math.abs(a.right - b.right) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.bottom - b.bottom) < 0.5
  );
}

/**
 * 选中浮动操作栏（docs/05-ui-and-platform/ui-layer.md）：schema 驱动动态渲染——一级 bar 只放
 * 「当前值图标 + ▾」单按钮位（popover 字段）与 toggle，选项收进二级面板，
 * 文字说明收进 tooltip（参考视频对齐；各元素类型只维护
 * core 侧 schema，样式与交互全部由本组件体系统一承载）。
 * 定位用纯算术（选区屏幕外接矩形上方居中 + 视口钳制）——单锚点场景
 * 不引入 floating-ui（决策差异记录于 docs/05-ui-and-platform/ui-layer.md）。
 *
 * 坐标系（遮挡 bug 修正）：bridge 给的 bounds 是 canvas 局部坐标，
 * 而本组件挂在 <main>（relative，画布区域）内、style.top 参照 main——两者同系，
 * 直接使用即可；画布顶边为 0，禁止再叠加任何顶栏偏移。
 * 定位几何在 actionBarLayout.ts 纯函数；宽度与容器宽在 useLayoutEffect 内测量
 * （渲染期零 DOM 读取），resize 失效重算。
 */

/** 格式条只在 html 编辑态出现；懒加载避免 B/I/U/S 图标与按钮进入首屏 chunk */
const ActionBarRichControls = lazyRetry(() =>
  import('./ActionBarRichControls').then((m) => ({ default: m.ActionBarRichControls })),
);

function ToggleControl({
  item,
  onToggle,
}: {
  item: IActionBarSchema['items'][number];
  onToggle: (id: string, value: boolean) => void;
}) {
  const active = item.value === true;
  return (
    <Tooltip label={item.label}>
      <button
        type="button"
        aria-label={item.label}
        aria-pressed={active}
        aria-disabled={item.disabled === true}
        disabled={item.disabled === true}
        data-actionbar-item=""
        tabIndex={-1}
        onClick={() => onToggle(item.id, !active)}
        className={`flex h-7 w-7 items-center justify-center rounded-lg transition duration-100 active:scale-95 ${
          active
            ? 'bg-accent-soft text-accent-ink'
            : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
        } disabled:pointer-events-none disabled:opacity-40`}
      >
        <Icon name={(item.icon ?? '') as IconName} size={15} strokeWidth={2} />
      </button>
    </Tooltip>
  );
}

/** 多选动作命令表（docs/03-render-and-interaction/selection-and-transform.md 几何八键 + docs/03-render-and-interaction/selection-and-transform.md 编组两键）：schema action id → 命令分发（id 契约单源在 core schema） */
const ALIGN_ACTIONS: Record<string, () => void> = {
  'align-left': (): void => spinthCommands.alignSelection('left'),
  'align-hcenter': (): void => spinthCommands.alignSelection('hcenter'),
  'align-right': (): void => spinthCommands.alignSelection('right'),
  'align-top': (): void => spinthCommands.alignSelection('top'),
  'align-vcenter': (): void => spinthCommands.alignSelection('vcenter'),
  'align-bottom': (): void => spinthCommands.alignSelection('bottom'),
  'dist-h': (): void => spinthCommands.distributeSelection('h'),
  'dist-v': (): void => spinthCommands.distributeSelection('v'),
  group: (): void => spinthCommands.groupSelection(),
  ungroup: (): void => spinthCommands.ungroupSelection(),
  toggleLock: (): void => spinthCommands.toggleLockSelected(),
  copyStyle: (): void => {
    spinthCommands.copyStyleFromSelected();
  },
  pasteStyle: (): void => {
    spinthCommands.pasteStyleToSelected();
  },
};

/** 纯动作按钮（kind 'action'）：点击即执行、无状态无面板；disabled 出禁用态（tooltip 仍可达——wrapper span 承接 hover） */
function ActionControl({
  item,
  copiedStyle = false,
  onCopied,
  lockedPill = false,
}: {
  item: IActionBarSchema['items'][number];
  copiedStyle?: boolean;
  onCopied?: () => void;
  lockedPill?: boolean;
}) {
  // 对齐族走本地命令表；其余语义动作（如时序图「添加并行生命线」「生成返回消息」）
  // 统一经 updateSelectedStyle 通道由 core styleCommands 分流
  const run =
    ALIGN_ACTIONS[item.id] ?? (() => spinthCommands.updateSelectedStyle({ [item.id]: true }));
  const copied = copiedStyle && item.id === 'copyStyle';
  return (
    <Tooltip
      label={copied ? '已复制样式' : item.label}
      shortcut={copied ? undefined : item.shortcut}
    >
      <button
        type="button"
        aria-label={item.label}
        aria-disabled={item.disabled === true}
        disabled={item.disabled === true}
        data-actionbar-item=""
        tabIndex={-1}
        onClick={() => {
          run?.();
          if (item.id === 'copyStyle') onCopied?.();
        }}
        className={
          lockedPill
            ? 'flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs text-ink-2 transition duration-100 hover:bg-surface-glass-hover hover:text-ink active:scale-95'
            : `flex h-7 w-7 items-center justify-center rounded-lg transition duration-100 active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${
                copied
                  ? 'bg-accent-soft text-accent-ink'
                  : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
              }`
        }
      >
        {lockedPill ? (
          <>
            <Icon name="lock" size={13} strokeWidth={2} />
            <span>已锁定</span>
            <span className="text-edge" aria-hidden>
              ·
            </span>
            <span className="font-medium text-accent-ink">解锁</span>
          </>
        ) : (
          <Icon
            name={(copied ? 'check' : (item.icon ?? '')) as IconName}
            size={15}
            strokeWidth={2}
          />
        )}
      </button>
    </Tooltip>
  );
}

function renderSchema(
  schema: IActionBarSchema,
  openPopoverId: string | null,
  setOpenPopoverId: (id: string | null) => void,
  barPlacement: 'above' | 'below',
  copiedStyle: boolean,
  onCopyStyle: () => void,
): React.ReactNode {
  const pick = (id: string, value: string): void => {
    if (id === 'alignDistribute') {
      ALIGN_ACTIONS[value]?.();
      return;
    }
    spinthCommands.updateSelectedStyle({ [id]: value });
  };
  const toggle = (id: string, value: boolean): void =>
    spinthCommands.updateSelectedStyle({ [id]: value });
  const out: React.ReactNode[] = [];
  schema.items.forEach((item, index) => {
    const prev = schema.items[index - 1];
    if (prev?.group && item.group && prev.group !== item.group) {
      out.push(<span key={`sep-${item.id}`} className="mx-0.5 h-4 w-px bg-edge" aria-hidden />);
    }
    out.push(
      <div key={item.id} className="flex items-center">
        {item.kind === 'popover' && (
          <PopoverControl
            item={item}
            onPick={pick}
            open={openPopoverId === item.id}
            barPlacement={barPlacement}
            onOpenChange={(next) => setOpenPopoverId(next ? item.id : null)}
          />
        )}
        {item.kind === 'toggle' && <ToggleControl item={item} onToggle={toggle} />}
        {item.kind === 'action' && (
          <ActionControl
            item={item}
            copiedStyle={item.id === 'copyStyle' && copiedStyle}
            onCopied={item.id === 'copyStyle' ? onCopyStyle : undefined}
            lockedPill={schema.lockedOnly === true && item.id === 'toggleLock'}
          />
        )}
      </div>,
    );
  });
  return out;
}

export function ActionBar() {
  const actionBar = useSpinthStore((s) => s.actionBar);
  const editable = useSpinthStore((s) => s.editable); // 只读态整条不渲染（docs/02-data-and-storage/multi-tab-and-readonly.md）
  const richFormatState = useSpinthStore((s) => s.richFormatState);
  const selectedIds = useSpinthStore((s) => s.selectedIds);
  const { schema, bounds } = actionBar;

  // popover 互斥单源：开合状态只在 ActionBar 层持有一份（Toolbar cursorMode 同款
  // 单源模式）——任一触发钮展开即顶掉旧面板；按选区结构签名收起（换选区 /
  // 进入锁定态 / 项集变化），同构样式回填（Hex 失焦预览、原生取色器拖动）保活。
  // 只读/接管往返（editable 翻 false）也收起：schema 引用未变、签名不变仍可
  // 显式清空（bounds 不进依赖——拖拽每帧变会把面板关掉）
  const schemaKey = schema
    ? `${schema.type}:${schema.lockedOnly ? '1' : '0'}:${schema.items.map((i) => i.id).join(',')}`
    : '';
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  useEffect(() => {
    setOpenPopoverId(null);
  }, [schemaKey]);
  useEffect(() => {
    if (!editable) setOpenPopoverId(null);
  }, [editable]);

  // 格式刷复制反馈：选区变化即收起；不随 schemaKey（复制成功会新增 pasteStyle 项）清掉
  const selectionKey = selectedIds.join('\u0000');
  const [copiedStyle, setCopiedStyle] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  useEffect(() => {
    setCopiedStyle(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [selectionKey]);
  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );
  const onCopyStyle = useCallback((): void => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    setCopiedStyle(true);
    announce('已复制样式');
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedStyle(false);
    }, 900);
  }, []);

  // 实测宽度参与居中/钳制计算：栏宽随 schema 内容变化，预估定值会导致
  // 视觉不居中（反馈）。useLayoutEffect 在绘制前完成校正
  // （同步 setState → 重渲染），用户看不到中间帧。
  // 实测高度参与上下翻转判定（docs/05-ui-and-platform/typography-and-a11y.md）：栏高随根字号的 rem 缩放，
  // 只用估算高会让放大后的栏压住选区；靠 resize 失效重算。
  const barRef = useRef<HTMLDivElement | null>(null);
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: barRef,
    orientation: 'horizontal',
    wrap: false,
    itemSelector: '[data-actionbar-item]',
  });
  const [measured, setMeasured] = useState<{
    barW: number;
    barH: number;
    areaW: number;
    areaH: number;
    topObstacles: TopObstacle[];
    leftObstacle: LeftObstacle | null;
  } | null>(null);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const bump = (): void => setRev((v) => v + 1);
    window.addEventListener('resize', bump);
    return () => {
      window.removeEventListener('resize', bump);
    };
  }, []);
  // 图表库抽屉挂在 <main> 下且按需开合：监听子节点挂载/卸载触发重测，避免操作栏被抽屉遮挡。
  useEffect(() => {
    const main = document.querySelector('main');
    if (!main || typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => setRev((v) => v + 1));
    mo.observe(main, { childList: true });
    // 抽屉入场动画期间 getBoundingClientRect 含 translate 过渡；动画结束再重测一次取最终几何。
    const onAnimationEnd = (): void => setRev((v) => v + 1);
    main.addEventListener('animationend', onAnimationEnd);
    return () => {
      mo.disconnect();
      main.removeEventListener('animationend', onAnimationEnd);
    };
  }, []);
  const measure = useCallback((): void => {
    const el = barRef.current;
    if (!el) return;
    const barW = el.offsetWidth;
    const barH = el.offsetHeight;
    const parent = el.parentElement;
    const areaW = parent?.clientWidth ?? window.innerWidth;
    const areaH = parent?.clientHeight ?? window.innerHeight;
    const parentRect = parent?.getBoundingClientRect();
    const topObstacles: TopObstacle[] = [];
    let leftObstacle: LeftObstacle | null = null;
    if (parentRect) {
      for (const selector of TOP_ISLAND_SELECTORS) {
        const node = document.querySelector<HTMLElement>(selector);
        if (!node) continue;
        const r = node.getBoundingClientRect();
        topObstacles.push({
          left: r.left - parentRect.left,
          right: r.right - parentRect.left,
          bottom: r.bottom - parentRect.top,
        });
      }
      const library = document.querySelector<HTMLElement>('[data-spinth-diagram-library]');
      if (library) {
        const r = library.getBoundingClientRect();
        leftObstacle = {
          right: r.right - parentRect.left,
          top: r.top - parentRect.top,
          bottom: r.bottom - parentRect.top,
        };
      }
    }
    setMeasured((prev) =>
      prev &&
      Math.abs(prev.barW - barW) < 0.5 &&
      Math.abs(prev.barH - barH) < 0.5 &&
      prev.areaW === areaW &&
      Math.abs(prev.areaH - areaH) < 0.5 &&
      sameObstacles(prev.topObstacles, topObstacles) &&
      sameLeftObstacle(prev.leftObstacle, leftObstacle)
        ? prev
        : { barW, barH, areaW, areaH, topObstacles, leftObstacle },
    );
  }, []);

  useLayoutEffect(() => {
    // 依赖 schema/bounds/rev/richFormatState：栏内容、选区几何、视口失效或
    // 富文本格式条懒加载挂载/卸载时重量（相等短路保证不循环）
    measure();
  }, [schema, bounds, rev, richFormatState, measure]);

  // 内容异步变化（懒加载格式条、字体/图标就绪）可能不经过上述依赖；
  // ResizeObserver 兜底把尺寸变化折回 rev，复用同一重测路径。
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRev((v) => v + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [editable, schema, bounds]);

  // 只读早退（hooks 之后，顺序稳定）：选区在只读态本就不存在（右键不建选区、
  // 降级即清），操作栏附着于选区——隐藏是语义结果而非特判，六个写控件不出现
  if (!editable || !schema || !bounds) return null;

  // 渲染期兜底零 DOM 读取：areaW=0 的钳制结果由 computeBarLayout 的
  // Math.max(..., PAD_BASE) 兜住；layout effect 在绘制前以真实测量校正
  const { left, top, placement } = computeBarLayout({
    bounds,
    barW: measured?.barW ?? BAR_WIDTH_FALLBACK,
    // 取 max：根字号 16px 下实测 38–39 < 40，位置与只用估算时一致；放大后用实测
    barH: Math.max(measured?.barH ?? 0, BAR_HEIGHT_EST),
    areaW: measured?.areaW ?? 0,
    areaH: measured?.areaH,
    topObstacles: measured?.topObstacles,
    leftObstacle: measured?.leftObstacle,
    type: schema.type,
    lockedOnly: schema.lockedOnly,
  });

  return (
    <div
      ref={barRef}
      data-spinth-action-bar=""
      role="toolbar"
      aria-label="元素操作栏"
      className="spinth-glass-host pop-fade-in pointer-events-auto absolute z-10 flex max-w-[calc(100%-16px)] flex-wrap items-center gap-1 rounded-[14px] border p-1.5"
      style={{ left, top }}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onPointerDown={(e) => {
        // 防画布 pointerdown 语义（原样）。bar 内点击被此遮蔽、到不了各控件
        // 挂在 window 的 outside-click——点当前面板之外（其他触发钮/toggle/
        // 动作钮/栏空白）时在此统一收起；收起时回焦面板触发钮——面板卸载
        // 焦点不落地（docs/05-ui-and-platform/typography-and-a11y.md 同款意图；点其他按钮时浏览器
        // 随后的 mousedown 聚焦会覆盖，不冲突）
        e.stopPropagation();
        if (
          openPopoverId !== null &&
          !(e.target as Element).closest?.(`[data-spinth-popover="${openPopoverId}"]`)
        ) {
          barRef.current
            ?.querySelector<HTMLButtonElement>(
              `[data-spinth-popover="${openPopoverId}"] button[aria-haspopup="menu"]`,
            )
            ?.focus();
          setOpenPopoverId(null);
        }
      }}
    >
      {renderSchema(schema, openPopoverId, setOpenPopoverId, placement, copiedStyle, onCopyStyle)}
      {!schema.lockedOnly && richFormatState && (
        <>
          <span className="mx-0.5 h-4 w-px bg-edge" aria-hidden />
          <OverlayErrorBoundary name="富文本格式条">
            <Suspense fallback={null}>
              <ActionBarRichControls state={richFormatState} />
            </Suspense>
          </OverlayErrorBoundary>
        </>
      )}
      {!schema.lockedOnly && (schema.items.length > 0 || richFormatState !== null) && (
        <span className="mx-0.5 h-4 w-px bg-edge" aria-hidden />
      )}
      {!schema.lockedOnly && (
        <>
          <Tooltip label="导出 PNG">
            <button
              type="button"
              aria-label="导出 PNG"
              data-actionbar-item=""
              tabIndex={-1}
              onClick={() => spinthCommands.exportPNG('selection')}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-2 transition duration-100 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
            >
              <Icon name="image-down" size={15} strokeWidth={2} />
            </button>
          </Tooltip>
          <Tooltip label="删除">
            <button
              type="button"
              aria-label="删除"
              data-actionbar-item=""
              tabIndex={-1}
              onClick={() => spinthCommands.removeSelected()}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-2 transition duration-100 hover:bg-danger-soft hover:text-danger-ink active:scale-95"
            >
              <Icon name="trash" size={15} strokeWidth={2} />
            </button>
          </Tooltip>
        </>
      )}
    </div>
  );
}
