import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canTriggerShellShortcut } from '../../a11y/shellShortcutGate';
import { useRovingFocus } from '../../a11y/useRovingFocus';
import { spinthCommands } from '../../store/commands';
import { useSpinthStore } from '../../store/spinthStore';
import { Icon, type IconName } from '../Icon';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { lazyRetry } from '../lazyUi';
const ToolFlyout = lazyRetry(() => import('./ToolFlyout').then((m) => ({ default: m.ToolFlyout })));
import { Tooltip } from '../feedback/Tooltip';
import {
  SHAPE_TYPE_OPTIONS,
  LINE_TYPE_OPTIONS,
  LINE_WIDTH_OPTIONS,
  PEN_COLOR_OPTIONS,
  PEN_WIDTH_OPTIONS,
  STICKY_COLOR_OPTIONS,
  FONT_SIZE_OPTIONS,
  ERASER_SIZE_OPTIONS,
} from '@spinth/core';
import { TONE_ACTIVE, buildCompositeTools, type ToolDef } from './toolbarCompositeTools';

const DiagramLibraryPanel = lazyRetry(() =>
  import('../library/DiagramLibraryPanel').then((m) => ({ default: m.DiagramLibraryPanel })),
);
const ToolUsageHint = lazyRetry(() => import('./ToolUsageHint'));

/** 静态七件（shape 槽位由默认型动态生成，见下方 SHAPE_SLOT） */
const BASE_TOOLS: ToolDef[] = [
  { id: 'cursor', mode: 'cursor', icon: 'select', title: '选择 (V)', tone: 'ink' },
  { id: 'hand', mode: 'hand', icon: 'hand', title: '抓手 (H / 空格)', tone: 'hand' },
  {
    id: 'sticky',
    mode: 'sticky',
    icon: 'sticky',
    title: '便签 (S)',
    tone: 'sticky',
    subMenuGroups: [{ key: 'color', options: STICKY_COLOR_OPTIONS }],
  },
  {
    id: 'text',
    mode: 'text',
    icon: 'text',
    title: '文本 (T)',
    tone: 'text',
    subMenuGroups: [{ key: 'fontSize', options: FONT_SIZE_OPTIONS }],
  },
  {
    id: 'line',
    mode: 'line',
    icon: 'connector',
    title: '连线 (L)',
    tone: 'line',
    subMenuGroups: [
      { key: 'type', options: LINE_TYPE_OPTIONS },
      { key: 'width', options: LINE_WIDTH_OPTIONS },
    ],
  },
  {
    id: 'pen',
    mode: 'pen',
    icon: 'pen',
    title: '画笔 (P)',
    tone: 'pen',
    subMenuGroups: [
      { key: 'color', options: PEN_COLOR_OPTIONS },
      { key: 'width', options: PEN_WIDTH_OPTIONS },
    ],
  },
  {
    id: 'eraser',
    mode: 'eraser',
    icon: 'eraser',
    title: '橡皮 (E)',
    tone: 'pen',
    subMenuGroups: [{ key: 'size', options: ERASER_SIZE_OPTIONS }],
  },
];

const SHAPE_SLOT = 2;

/**
 * 底部中央主坞（docs/05-ui-and-platform/ui-layer.md）：8 个核心创作工具 + 图表库入口。
 * 专业图表模式不再常驻按钮，但 N/C/M/O/Q/U/B 快捷键仍激活对应 Flyout；图表库面板
 * 打开时 Flyout 让位给面板，避免同一组选项两份。
 */
export function Toolbar() {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const editable = useSpinthStore((s) => s.editable);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const treeKind = useSpinthStore((s) => s.treeKind);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const activeBtnRef = useRef<HTMLDivElement>(null);
  const libraryBtnRef = useRef<HTMLButtonElement>(null);
  const [anchorEl, setAnchorEl] = useState<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: dockRef,
    orientation: 'horizontal',
    wrap: false,
  });

  const shapeCur = toolOptions['shape']?.type ?? 'round-rect';
  const shapeOpt = SHAPE_TYPE_OPTIONS.find((o) => o.id === shapeCur) ?? SHAPE_TYPE_OPTIONS[0]!;
  const shapeDef: ToolDef = {
    id: 'shape',
    mode: 'shape',
    icon: (shapeOpt.icon ?? 'shape') as IconName,
    title: '图形 (R)',
    tone: 'shape',
    subMenuGroups: [{ key: 'type', options: SHAPE_TYPE_OPTIONS }],
  };

  const composite = buildCompositeTools({
    toolOptions,
    treeKind,
    setCursorMode: (mode) => spinthCommands.setCursorMode(mode),
    setDefaultToolOption: (tool, key, id) => spinthCommands.setDefaultToolOption(tool, key, id),
  });
  const compositeDefs = [
    composite.symbolDef,
    composite.frameDef,
    composite.treeDef,
    composite.sequenceDef,
    composite.umlDef,
    composite.bpmnDef,
  ];
  const proDef = compositeDefs.find((d) => d.mode === cursorMode);
  const hintPayload = toolOptions['_hint']?.payload;
  const initialHintRef = useRef(hintPayload);
  const hasLiveHint = Boolean(hintPayload && hintPayload !== initialHintRef.current);
  const tools = [...BASE_TOOLS.slice(0, SHAPE_SLOT), shapeDef, ...BASE_TOOLS.slice(SHAPE_SLOT)];
  useLayoutEffect(() => {
    setAnchorEl(activeBtnRef.current);
  }, [cursorMode, libraryOpen]);

  useEffect(() => {
    // D 是壳层快捷键：焦点在搜索框时由 isEditableTarget 挡住；面板关闭后回焦触发钮。
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'd' && e.key !== 'D') return;
      if (!editable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!canTriggerShellShortcut(e.target, { requireEditable: true })) return;
      e.preventDefault();
      if (libraryOpen) {
        setLibraryOpen(false);
        libraryBtnRef.current?.focus();
      } else {
        setLibraryOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [libraryOpen, editable]);

  // 运行时降级只读：已打开的图表库必须立即收起，避免留下写工具入口。
  useEffect(() => {
    if (!editable) setLibraryOpen(false);
  }, [editable]);

  const pickLibrary = (): void => {
    if (!editable) return;
    setLibraryOpen((v) => !v);
  };

  const renderFlyout = (def: ToolDef | undefined) => {
    if (!def || !(def.subMenuGroups || def.buildSubMenuGroups)) return null;
    return (
      <OverlayErrorBoundary name="工具菜单" resetKey={def.mode}>
        <Suspense fallback={null}>
          <ToolFlyout
            anchorRect={() => anchorEl?.getBoundingClientRect() ?? null}
            dockTop={() => dockRef.current?.getBoundingClientRect().top ?? null}
            groups={
              def.buildSubMenuGroups?.() ??
              (def.subMenuGroups ?? []).map((g) => ({
                options: g.options,
                current: toolOptions[def.mode]?.[g.key] ?? '',
                activeClass: TONE_ACTIVE[def.tone],
                onPick: (id: string) => spinthCommands.setDefaultToolOption(def.mode, g.key, id),
              }))
            }
          />
        </Suspense>
      </OverlayErrorBoundary>
    );
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label="画板工具"
        data-spinth-toolbar=""
        ref={dockRef}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        className="spinth-glass spinth-no-scrollbar absolute bottom-4 left-1/2 z-10 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-1 overflow-x-auto overflow-y-hidden rounded-2xl border p-1.5 max-[760px]:bottom-3 max-[760px]:max-w-[calc(100vw-24px)]"
      >
        {tools.map((t, i) => {
          const active = cursorMode === t.mode;
          const hasFlyout = !!(t.subMenuGroups || t.buildSubMenuGroups);
          return (
            <div key={t.id} className="relative shrink-0" ref={active ? activeBtnRef : undefined}>
              <Tooltip
                label={t.title.replace(/ \(.*\)$/, '')}
                shortcut={t.title.match(/\(([^)]+)\)/)?.[1]}
              >
                <button
                  type="button"
                  aria-label={t.title}
                  aria-pressed={active}
                  aria-haspopup={hasFlyout ? 'menu' : undefined}
                  aria-expanded={hasFlyout ? active : undefined}
                  aria-controls={hasFlyout && active ? 'spinth-tool-flyout' : undefined}
                  data-roving-item=""
                  tabIndex={-1}
                  disabled={!editable && t.mode !== 'cursor' && t.mode !== 'hand'}
                  onClick={() => t.activate?.() ?? spinthCommands.setCursorMode(t.mode)}
                  style={{ '--i': i } as React.CSSProperties}
                  className={`dock-in flex h-10 w-10 items-center justify-center rounded-[10px] transition duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-40 max-[900px]:h-8 max-[900px]:w-8 ${
                    active
                      ? TONE_ACTIVE[t.tone]
                      : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
                  }`}
                >
                  <Icon name={t.icon} size={19} />
                </button>
              </Tooltip>
              {active && hasFlyout && renderFlyout(t)}
            </div>
          );
        })}

        <div className="mx-0.5 h-4 w-px shrink-0 bg-edge" aria-hidden />

        <div ref={proDef ? activeBtnRef : undefined} className="relative shrink-0">
          <Tooltip
            label={proDef ? `图表库 · ${proDef.title.replace(/ \(.*\)$/, '')}` : '图表库'}
            shortcut="D"
          >
            <button
              ref={libraryBtnRef}
              type="button"
              aria-label="图表库"
              aria-expanded={libraryOpen}
              aria-controls="spinth-diagram-library"
              data-spinth-library-toggle=""
              data-roving-item=""
              tabIndex={-1}
              disabled={!editable}
              onClick={pickLibrary}
              style={{ '--i': tools.length } as React.CSSProperties}
              className={`dock-in flex h-10 w-10 items-center justify-center rounded-[10px] transition duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-40 max-[900px]:h-8 max-[900px]:w-8 ${
                libraryOpen || proDef
                  ? TONE_ACTIVE[proDef?.tone ?? 'shape']
                  : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
              }`}
            >
              <Icon name={proDef?.icon ?? 'library'} size={19} />
            </button>
          </Tooltip>
        </div>
      </div>

      {proDef && !libraryOpen && renderFlyout(proDef)}

      {(proDef || hasLiveHint) && (
        <OverlayErrorBoundary name="工具提示" resetKey={cursorMode}>
          <Suspense fallback={null}>
            <ToolUsageHint acceptInitial={hasLiveHint} />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {libraryOpen && (
        <OverlayErrorBoundary name="图表库" onError={() => setLibraryOpen(false)}>
          <Suspense fallback={null}>
            <DiagramLibraryPanel
              open
              onClose={() => {
                setLibraryOpen(false);
                libraryBtnRef.current?.focus();
              }}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </>
  );
}
