import { useLayoutEffect, useRef, useState } from 'react';
import { spinthCommands } from '../../store/commands';
import type { SpinthUiState } from '../../store/spinthStore';
import { useRovingFocus } from '../../a11y/useRovingFocus';
import { Icon, type IconName } from '../Icon';
import { estimateMenuSize, placeMenu } from './menuPlacement';
import {
  MENU_LIST_DIVIDER_CLASS,
  MENU_LIST_KBD_CLASS,
  MENU_LIST_PANEL_CLASS,
  MENU_LIST_STACK_CLASS,
} from './menuStyles';

/** 右键菜单（docs/05-ui-and-platform/ui-layer.md）：contextMenuOptions$ 驱动，翻转 + 四面夹取防溢出。
 *  定位跟随实测尺寸（docs/05-ui-and-platform/typography-and-a11y.md）：面板宽与行高是 rem，随根字号
 *  缩放、文本还可能折行，常量只做首帧估算——首帧按估算同步定位（夹取保证落在
 *  视口内，键盘打开聚焦首项不会触发滚屏），useLayoutEffect 实测与估算不同才
 *  setState，React 在绘制前同步重渲染，用户看不到中间帧。
 *  曾经的 state + useEffect 量宽被回滚有两宗罪：跨菜单打开残留旧翻转（右缘开过
 *  菜单后到中央再开，先按左侧渲染再闪回右侧，实测）、修正晚一帧造成闪烁。
 *  现方案用 layout effect 消除晚一帧，用打开签名（x/y/onWidget）隔离实测值消除
 *  残留——菜单开着时再按 Shift+F10 不会重挂载面板，签名变了即回落估算。
 *  键盘协议（docs/05-ui-and-platform/typography-and-a11y.md）：外层只判空（hooks 顺序
 *  稳定），Panel 承担 role=menu/roving/焦点记录与归还——四条关闭路径统一走
 *  closeAndRestore()，不在各路径散写归还逻辑。 */
export function ContextMenuPanel({
  options,
  gridSnap,
  modelCount,
  editable,
  selectedCount,
}: {
  options: SpinthUiState['contextMenu'];
  gridSnap: boolean;
  modelCount: number;
  editable: boolean;
  selectedCount: number;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  /** 归还目标：面板挂载瞬间（首项聚焦前——layout effect 先于 hook 的被动
   *  effect）记录 activeElement，见 §5.4 焦点归还矩阵 */
  const returnFocusRef = useRef<HTMLElement | null>(null);
  /** 实测面板尺寸，带打开签名：签名不符（同一面板被重开到别处）即视为未测 */
  const [measured, setMeasured] = useState<{ sig: string; width: number; height: number } | null>(
    null,
  );

  const closeAndRestore = (): void => {
    spinthCommands.closeContextMenu();
    const el = returnFocusRef.current;
    // 归还目标须仍连接且非 body（指针右键时常为 body——退化到 stage）；
    // stage 不存在（W4 前/测试桩）则静默跳过
    const target =
      el && el.isConnected && el !== document.body
        ? el
        : document.getElementById('stage-container');
    target?.focus?.();
  };

  const { onKeyDown: rovingKeyDown, onFocus } = useRovingFocus({
    containerRef: menuRef,
    orientation: 'vertical',
    wrap: true,
    autoFocus: 'first',
  });

  useLayoutEffect(() => {
    // StrictMode 双跑防御：第二遍 effect 时 autoFocus（首遍 passive effect）已把
    // 焦点放进菜单——菜单自身永远不是合法归还目标，contained 一律不记录
    const active = document.activeElement as HTMLElement | null;
    if (active && !menuRef.current?.contains(active)) {
      returnFocusRef.current = active;
    }
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      // 菜单自己的 Esc：关闭 + 归还 + 不再触发全局「Esc 清选区」（§5.3；
      // 服务层 window 兜底关闭幂等——焦点意外在外时仍能关）
      e.preventDefault();
      e.stopPropagation();
      closeAndRestore();
      return;
    }
    if (e.key === 'Tab') {
      // 关闭 + 归还（非模态不做焦点陷阱）：React 卸载时机 vs 浏览器默认 Tab
      // 有竞态，显式归还是确定性的（D2）；归还后再 Tab 从目标自然继续
      e.preventDefault();
      closeAndRestore();
      return;
    }
    rovingKeyDown(e); // 方向键/Home/End（Enter/Space 走原生 click）
  };

  const close = closeAndRestore;
  type MenuItem =
    | {
        label: string;
        icon?: IconName;
        hint?: string;
        checked?: boolean;
        disabled?: boolean;
        danger?: boolean;
        action: () => void | Promise<void>;
      }
    | 'divider';
  const widgetItems: MenuItem[] = options.allLocked
    ? [
        {
          label: '解锁',
          icon: 'unlock',
          hint: '⇧⌘L',
          action: () => {
            spinthCommands.toggleLockSelected();
          },
        },
        'divider',
        {
          label: '复制',
          icon: 'copy',
          hint: '⌘C',
          action: () => spinthCommands.copySelected(),
        },
        {
          label: '创建副本',
          icon: 'copy-plus',
          hint: '⌘D',
          action: () => {
            spinthCommands.duplicateSelected();
          },
        },
        {
          label: '复制样式',
          icon: 'paint-roller',
          hint: '⌥⌘C',
          disabled: selectedCount !== 1,
          action: () => {
            spinthCommands.copyStyleFromSelected();
          },
        },
        'divider',
        {
          label: '导出 PNG',
          icon: 'image-down',
          action: () => {
            spinthCommands.exportPNG('selection');
          },
        },
      ]
    : [
        {
          label: '复制',
          icon: 'copy',
          hint: '⌘C',
          action: () => spinthCommands.copySelected(),
        },
        {
          label: '剪切',
          icon: 'cut',
          hint: '⌘X',
          action: () => spinthCommands.cutSelected(),
        },
        {
          label: '创建副本',
          icon: 'copy-plus',
          hint: '⌘D',
          action: () => {
            spinthCommands.duplicateSelected();
          },
        },
        {
          label: '锁定',
          icon: 'lock',
          hint: '⇧⌘L',
          action: () => {
            spinthCommands.toggleLockSelected();
          },
        },
        {
          label: '复制样式',
          icon: 'paint-roller',
          hint: '⌥⌘C',
          disabled: selectedCount !== 1,
          action: () => {
            spinthCommands.copyStyleFromSelected();
          },
        },
        {
          label: '粘贴样式',
          icon: 'paintbrush',
          hint: '⌥⌘V',
          disabled: !options.hasStyleBrush,
          action: () => {
            spinthCommands.pasteStyleToSelected();
          },
        },
        {
          label: '粘贴',
          icon: 'paste',
          hint: '⌘V',
          disabled: !options.canPaste,
          action: () => {
            spinthCommands.pasteAtCenter();
          },
        },
        'divider',
        {
          label: '置顶',
          icon: 'bring-front',
          hint: '⌥⌘]',
          action: () => {
            spinthCommands.bringToFront();
          },
        },
        {
          label: '置底',
          icon: 'send-back',
          hint: '⌥⌘[',
          action: () => {
            spinthCommands.sendToBack();
          },
        },
        {
          // 移出容器（docs/04-widgets-and-diagrams/containers-and-frames.md）：清选中集 parentId（经通用样式
          // 通道分流 FrameService.detachSelection——I5 唯一写入口）；无归属禁用
          label: '移出容器',
          icon: 'frame',
          disabled: !options.canDetach,
          action: () => {
            spinthCommands.updateSelectedStyle({ parentId: undefined });
          },
        },
        'divider',
        {
          label: '删除',
          icon: 'trash',
          hint: 'Del',
          danger: true,
          action: () => {
            spinthCommands.removeSelected();
          },
        },
      ];
  const stageItems: MenuItem[] = [
    {
      label: '粘贴',
      icon: 'paste',
      hint: '⌘V',
      disabled: !options.canPaste,
      action: () => {
        spinthCommands.pasteAtCenter();
      },
    },
    {
      label: '全选',
      icon: 'select-all',
      hint: '⌘A',
      // 空画布/只读禁用；命令层另有 editable$ 守卫
      disabled: !editable || modelCount === 0,
      action: () => {
        spinthCommands.selectAll();
      },
    },
    {
      label: '导出画布 PNG',
      icon: 'image-down',
      action: () => {
        spinthCommands.exportPNG('canvas');
      },
    },
    'divider',
    {
      // 网格吸附（docs/04-widgets-and-diagrams/flowchart.md）：行尾固定宽勾选位表达
      // 状态；role=menuitemcheckbox + aria-checked 对外暴露勾选语义。
      // 视图偏好——只读态可用
      label: '网格吸附',
      icon: 'grid',
      checked: gridSnap,
      action: () => {
        spinthCommands.setGridSnap(!gridSnap);
      },
    },
    {
      // 清理悬空连线（docs/04-widgets-and-diagrams/flowchart.md）：删锚定节点遗留的断头线；
      // 无匹配禁用；只读态禁用（canPrune 恒 false，命令层另有一层守卫）
      label: '清理悬空连线',
      icon: 'link',
      disabled: !options.canPrune,
      action: () => {
        spinthCommands.pruneDanglingLines();
      },
    },
    {
      label: '适应屏幕',
      icon: 'zoom-fit',
      hint: 'F',
      action: () => {
        spinthCommands.zoomToFit();
      },
    },
  ];
  const items = options.onWidget ? widgetItems : stageItems;

  // 定位（docs/05-ui-and-platform/typography-and-a11y.md）：实测优先、估算兜底；翻转 + 四面夹取在
  // menuPlacement 纯函数（§7.5 的 Z1 高 / R1 宽两类越界收口）
  const sig = `${options.x},${options.y},${options.onWidget},${items.length}`;
  const dividerCount = items.filter((i) => i === 'divider').length;
  const size =
    measured?.sig === sig ? measured : estimateMenuSize(items.length - dividerCount, dividerCount);
  useLayoutEffect(() => {
    // 打开签名或估算尺寸变化后实测对齐，相等短路保证不循环；jsdom 无布局读到 0 → 保持估算
    const el = menuRef.current;
    if (!el) return;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    if (width === 0 || height === 0) return;
    if (Math.abs(width - size.width) < 0.5 && Math.abs(height - size.height) < 0.5) return;
    setMeasured({ sig, width, height });
  }, [size.width, size.height, sig]);
  const { left, top } = placeMenu({
    anchor: { x: options.x, y: options.y },
    size,
    viewport: { width: window.innerWidth, height: window.innerHeight },
  });

  const style: React.CSSProperties = {
    position: 'fixed',
    left,
    top,
    zIndex: 500,
  };

  return (
    <div
      data-spinth-context-menu
      role="menu"
      aria-label={options.onWidget ? '元素操作' : '画布操作'}
      aria-orientation="vertical"
      ref={menuRef}
      style={style}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={`${MENU_LIST_PANEL_CLASS} max-h-[calc(100dvh-16px)] w-[13.5rem] max-w-[calc(100vw-1rem)] overflow-y-auto`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className={MENU_LIST_STACK_CLASS}>
        {items.map((item, i) =>
          item === 'divider' ? (
            <div key={i} role="separator" className={MENU_LIST_DIVIDER_CLASS} aria-hidden />
          ) : (
            <button
              key={i}
              type="button"
              data-roving-item=""
              tabIndex={-1}
              role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={item.checked}
              disabled={item.disabled}
              onClick={() => {
                const result = item.action();
                if (result instanceof Promise) void result.finally(close);
                else close();
              }}
              className={`group flex min-h-[2.125rem] w-full items-center gap-2 rounded-lg px-2.5 text-md font-semibold transition-colors duration-100 disabled:pointer-events-none disabled:opacity-40 ${
                item.danger
                  ? 'text-danger-ink hover:bg-danger-soft'
                  : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center ${
                  item.danger ? 'text-danger-ink' : 'text-ink-3 group-hover:text-ink-2'
                }`}
              >
                {item.icon && <Icon name={item.icon} size={15} strokeWidth={1.9} />}
              </span>
              <span className="flex-1 text-left">{item.label}</span>
              {item.hint && <kbd className={MENU_LIST_KBD_CLASS}>{item.hint}</kbd>}
              {item.checked !== undefined && (
                <span
                  aria-hidden
                  className="flex h-4 w-4 items-center justify-center text-accent-ink"
                >
                  {item.checked ? <Icon name="check" size={14} strokeWidth={2.4} /> : null}
                </span>
              )}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
