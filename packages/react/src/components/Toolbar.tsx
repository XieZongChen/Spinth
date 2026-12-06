import { useLayoutEffect, useRef, useState } from 'react';
import { useSpinthStore } from '../store/spinthStore';
import { spinthCommands } from '../store/commands';
import { useRovingFocus } from '../a11y/useRovingFocus';
import { Icon, type IconName } from './Icon';
import { ToolFlyout } from './ToolFlyout';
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

/** 静态八件（shape 槽位由默认型动态生成，见下方 SHAPE_SLOT） */
const BASE_TOOLS: ToolDef[] = [
  { id: 'cursor', mode: 'cursor', icon: 'select', title: '选择 (V)', tone: 'ink' },
  { id: 'hand', mode: 'hand', icon: 'hand', title: '抓手 (H / 空格)', tone: 'hand' },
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
  {
    id: 'sticky',
    mode: 'sticky',
    icon: 'sticky',
    title: '便签 (S)',
    tone: 'sticky',
    subMenuGroups: [{ key: 'color', options: STICKY_COLOR_OPTIONS }],
  },
];

/** shape 在工具序中的槽位（cursor/hand 之后——图标与 title 随默认型动态变化） */
const SHAPE_SLOT = 2;

/**
 * 底部中央工具坞（docs/05-ui-and-platform/ui-layer.md）：画布是主角，铬件悬浮且安静——
 * 白色胶囊 + 细边 + 停靠投影；选中哪个工具就点亮哪种颜色（选中即点亮，工具坞的活力来源）。
 * 常驻二级菜单：带 subMenuGroups 的工具激活时按钮正上方显示变体面板（ToolFlyout）。
 */
export function Toolbar() {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const editable = useSpinthStore((s) => s.editable); // 1.22：只读态写工具禁用
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const canUndo = useSpinthStore((s) => s.canUndo);
  const canRedo = useSpinthStore((s) => s.canRedo);
  const selectedCount = useSpinthStore((s) => s.selectedCount);
  /** 激活工具按钮（ToolFlyout 的 portal 定位锚点） */
  const activeBtnRef = useRef<HTMLDivElement>(null);
  /** 锚点元素受控镜像：React 挂宿主 ref 晚于子树 layout effect，ToolFlyout
   *  首挂载直接读 ref 必为 null（dev StrictMode 双跑掩盖、生产闩死隐藏——
   *  修复：本组件 layout effect 晚于 ref 挂载执行，绘制前把已挂好的 ref
   *  提升为 state 触发一次同步补渲染，ToolFlyout 拿到非空锚点） */
  const [anchorEl, setAnchorEl] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    setAnchorEl(activeBtnRef.current);
  }, [cursorMode]);
  const dockRef = useRef<HTMLDivElement>(null);
  // roving（docs/05-ui-and-platform/typography-and-a11y.md，W1/2.4.3）：工具坞单 Tab 停靠，
  // 方向键在按钮间移动；wrap=false——工具序两端即语义尽头。ToolFlyout 是
  // portal 到 body 的，不在本容器内，不被选择器命中
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: dockRef,
    orientation: 'horizontal',
    wrap: false,
  });

  // 形状条目动态生成：图标/标题随当前默认型（SHAPE_TYPE_OPTIONS 单源；current 读聚合表）
  const shapeCur = toolOptions['shape']?.type ?? 'rect';
  const shapeOpt = SHAPE_TYPE_OPTIONS.find((o) => o.id === shapeCur) ?? SHAPE_TYPE_OPTIONS[0]!;
  const shapeDef: ToolDef = {
    id: 'shape',
    mode: 'shape',
    icon: (shapeOpt.icon ?? 'shape') as IconName,
    title: `${shapeOpt.label} (R)`,
    tone: 'shape',
    subMenuGroups: [{ key: 'type', options: SHAPE_TYPE_OPTIONS }],
  };
  // 树形图状态参与复合工具标题/菜单；其余复合定义在 toolbarCompositeTools
  const treeKind = useSpinthStore((tk) => tk.treeKind);
  const composite = buildCompositeTools({
    toolOptions,
    treeKind,
    setCursorMode: (mode) => spinthCommands.setCursorMode(mode),
    setDefaultToolOption: (tool, key, id) => spinthCommands.setDefaultToolOption(tool, key, id),
  });
  const tools = [
    ...BASE_TOOLS.slice(0, SHAPE_SLOT),
    shapeDef,
    composite.symbolDef,
    composite.frameDef,
    ...BASE_TOOLS.slice(SHAPE_SLOT),
    composite.treeDef,
    composite.sequenceDef,
    composite.umlDef,
    composite.bpmnDef,
  ];

  return (
    <div
      role="toolbar"
      aria-label="画板工具"
      data-spinth-toolbar=""
      ref={dockRef}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className="absolute bottom-[calc(1.25rem+var(--spinth-safe-bottom))] left-1/2 z-10 flex w-max max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-full border border-edge bg-surface p-1.5 shadow-dock max-md:bottom-[calc(5rem+var(--spinth-safe-bottom))] md:bottom-[calc(1.25rem+var(--spinth-safe-bottom))]"
    >
      {tools.map((t, i) => {
        const active = cursorMode === t.mode;
        // aria-label 逐字保留 title（docs/05-ui-and-platform/typography-and-a11y.md——可访问名不依赖
        // title 回退，toolbar.spec 的名称断言不变）；带二级菜单的工具声明
        // haspopup/expanded/controls（flyout 容器固定 id，同一时刻仅一工具激活）
        const hasFlyout = !!(t.subMenuGroups || t.buildSubMenuGroups);
        return (
          <div key={t.id} className="relative shrink-0" ref={active ? activeBtnRef : undefined}>
            <button
              type="button"
              title={t.title}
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
              className={`dock-in flex h-10 w-10 items-center justify-center rounded-[14px] transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40 ${
                active ? TONE_ACTIVE[t.tone] : 'text-ink-2 hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <Icon name={t.icon} size={19} />
            </button>
            {/* 常驻二级菜单：激活即显示（纯派生，切走自动卸载）；分组经聚合嵌套表
                mode→key 查 current，onPick 带 key 分发（线宽笔宽批结构）。
                anchorRect 传按钮矩形——portal/fixed 定位（第三轮审查 390px 修复） */}
            {active && (t.subMenuGroups || t.buildSubMenuGroups) && (
              <ToolFlyout
                anchorRect={() => anchorEl?.getBoundingClientRect() ?? null}
                groups={
                  t.buildSubMenuGroups?.() ??
                  (t.subMenuGroups ?? []).map((g) => ({
                    options: g.options,
                    current: toolOptions[t.mode]?.[g.key] ?? '',
                    activeClass: TONE_ACTIVE[t.tone],
                    onPick: (id: string) => spinthCommands.setDefaultToolOption(t.mode, g.key, id),
                  }))
                }
              />
            )}
          </div>
        );
      })}

      <div className="mx-1.5 h-6 w-px shrink-0 bg-edge" aria-hidden />

      {(
        [
          {
            icon: 'undo' as IconName,
            title: '撤销 (Cmd+Z)',
            // 只读态三键禁用（docs/02-data-and-storage/multi-tab-and-readonly.md 矩阵）：命令层已有守卫，这里是呈现
            // 层门禁——不留"可点但静默 no-op"的假激活
            disabled: !editable || !canUndo,
            onClick: () => spinthCommands.undo(),
          },
          {
            icon: 'redo' as IconName,
            title: '重做 (Shift+Cmd+Z)',
            disabled: !editable || !canRedo,
            onClick: () => spinthCommands.redo(),
          },
          {
            icon: 'trash' as IconName,
            title: '删除选中 (Delete)',
            disabled: !editable || selectedCount === 0,
            onClick: () => spinthCommands.removeSelected(),
          },
        ] satisfies Array<{ icon: IconName; title: string; disabled: boolean; onClick: () => void }>
      ).map((a, i) => (
        <button
          key={a.icon}
          type="button"
          title={a.title}
          aria-label={a.title}
          data-roving-item=""
          tabIndex={-1}
          disabled={a.disabled}
          onClick={a.onClick}
          style={{ '--i': tools.length + i } as React.CSSProperties}
          className="dock-in flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] text-ink-2 transition-colors duration-150 hover:bg-surface-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <Icon name={a.icon} size={18} strokeWidth={1.9} />
        </button>
      ))}
    </div>
  );
}
