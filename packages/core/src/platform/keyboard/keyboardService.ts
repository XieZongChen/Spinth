import hotkeys from 'hotkeys-js';
import { Disposable } from '../../base/disposable';
import type { CursorMode, IViewportService } from '../../types';
import {
  DEFAULT_SHORTCUTS,
  isEditableTarget,
  isInteractiveUiTarget,
  NATIVE_UI_KEYS,
  shortcutGateAllows,
  type IShortcutDef,
  type IShortcutHandlers,
} from './shortcuts';

/** 微移步长：1px / shift 10px（docs/03-render-and-interaction/clipboard-and-shortcuts.md） */
const NUDGE_STEP = 1;
const NUDGE_STEP_LARGE = 10;

/** 15 个 tool.<mode> 快捷键直接映射 setCursorMode；eraser 宽窄档是独立命令 */
const TOOL_MODES: ReadonlySet<CursorMode> = new Set<CursorMode>([
  'cursor',
  'hand',
  'shape',
  'symbol',
  'text',
  'line',
  'pen',
  'eraser',
  'sticky',
  'mind',
  'org',
  'frame',
  'sequence',
  'uml',
  'bpmn',
]);

/** 快捷键服务输入闸门（断网阻断 / 模态浮层 / 编辑加载窗口） */
export interface IKeyboardGates {
  readonly isBlocked?: () => boolean;
  readonly isUiModalOpen?: () => boolean;
  readonly isEditInputPending?: () => boolean;
}

/**
 * 快捷键服务（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：声明式注册表 + hotkeys-js 绑定 + filter 全局闸门。
 * 闸门矩阵：输入态不触发；只读模式仅 allowInReadonly。
 */
export class KeyboardService extends Disposable {
  private defs: IShortcutDef[] = DEFAULT_SHORTCUTS;
  private readonly isBlocked: () => boolean;
  private readonly isUiModalOpen: () => boolean;
  private readonly isEditInputPending: () => boolean;

  /** capture 相输入态快照：富文本编辑器的 Esc 处理器在冒泡中途 detach 编辑器
   *  （setEditable(false)+blur），event.target 的 isContentEditable 到 document
   *  层已被现场翻成 false——hotkeys.filter 按 target 过滤会漏判，快捷键穿透
   *  编辑器（实测：线上文字编辑中按 Esc 退出编辑的同时清空选区）。capture 相
   *  先于一切处理器，此刻的 target 可编辑性才是真实输入态。 */
  private editableAtCapture = false;

  private readonly captureKeyDown = (e: KeyboardEvent): void => {
    this.editableAtCapture = isEditableTarget(e.target);
  };

  constructor(
    private viewport: IViewportService,
    private handlers: IShortcutHandlers,
    gates?: IKeyboardGates,
  ) {
    super();
    this.isBlocked =
      gates?.isBlocked ?? (() => typeof navigator !== 'undefined' && !navigator.onLine);
    this.isUiModalOpen = gates?.isUiModalOpen ?? (() => false);
    this.isEditInputPending = gates?.isEditInputPending ?? (() => false);
  }

  initialize(): void {
    // 总闸门走纯函数 shortcutGateAllows（docs/05-ui-and-platform/typography-and-a11y.md，真值表单测在彼）：
    // 输入态/UI 模态浮层期全静默、单独修饰键放行；只读白名单由 bindAll 守卫兜底（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
    hotkeys.filter = (event): boolean =>
      shortcutGateAllows({
        editableAtCapture: this.editableAtCapture,
        uiModalOpen: this.isUiModalOpen(),
        editInputPending: this.isEditInputPending(),
        target: event.target,
        key: (event.key ?? '').toLowerCase(),
      });
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.captureKeyDown, true);
      this.addDisposable(() => window.removeEventListener('keydown', this.captureKeyDown, true));
    }
    this.bindAll();
    this.addDisposable(() => hotkeys.unbind());
  }

  private bindAll(): void {
    const bind = (
      keys: string,
      handler: (e: KeyboardEvent) => void | boolean,
      allowInReadonly = false,
    ): void => {
      hotkeys(keys, (event) => {
        // 键盘可达性（4.1）：聚焦 UI 控件时 Enter/Space/
        // Tab/方向键是原生行为——放行不吞（tab/enter 绑定的脑图建子/同级只在
        // 画布焦点态生效，与脑图焦点不共存于按钮焦点，零语义损失）
        if (
          isInteractiveUiTarget(event.target) &&
          NATIVE_UI_KEYS.has((event.key ?? '').toLowerCase())
        ) {
          return;
        }
        // 只读/物理断网白名单（docs/03-render-and-interaction/clipboard-and-shortcuts.md + docs/01-architecture/collaboration-boundary.md）：非白名单快捷键统一在此闸掉。
        // 只断 ws（editBlocked=false）不拦——离线可编辑是 CRDT 卖点
        if (!allowInReadonly) {
          if (!this.viewport.editable$.value) return;
          if (this.isBlocked()) return;
        }
        // handler 返回 false = 未消费（脑图 tab/enter 无焦点态，docs/05-ui-and-platform/typography-and-a11y.md
        // §5.9 键盘陷阱修复）：不 preventDefault，Tab/Enter 走原生焦点序列；
        // void/true = 消费，维持吞键。preventDefault 在 dispatch 完成前仍生效
        const acted = handler(event);
        if (acted !== false) event.preventDefault();
      });
    };

    const table = this.buildHandlers();
    for (const def of this.defs) {
      const baseId = def.id.endsWith('2') ? def.id.slice(0, -1) : def.id;
      const toolMode = baseId.startsWith('tool.') ? baseId.slice('tool.'.length) : null;
      if (toolMode && TOOL_MODES.has(toolMode as CursorMode)) {
        const mode = toolMode as CursorMode;
        bind(def.keys, () => this.handlers.setCursorMode(mode), def.allowInReadonly);
        continue;
      }
      const handler = table[baseId];
      if (!handler) continue;
      // esc 的只读豁免不在注册表字段里（历史行为：bind 层硬编码 true）
      bind(def.keys, handler, def.id === 'edit.escape' ? true : def.allowInReadonly);
    }
  }

  /** id → 命令；*2 双注册由 bindAll 去掉尾 2 后共享同一处理函数 */
  private buildHandlers(): Record<string, (e: KeyboardEvent) => void | boolean> {
    const h = this.handlers;
    return {
      'tool.eraser.widen': () => h.eraserSize(4),
      'tool.eraser.narrow': () => h.eraserSize(-4),
      'view.zoomIn': () => h.zoomIn(),
      'view.zoomOut': () => h.zoomOut(),
      'view.zoom100': () => h.zoomTo100(),
      'view.zoomFit': () => h.zoomToFit(),
      'edit.undo': () => h.undo(),
      'edit.redo': () => h.redo(),
      'edit.delete': () => h.removeSelected(),
      'edit.selectAll': () => h.selectAll(),
      'edit.duplicate': () => h.duplicateSelected(),
      'edit.toggleLock': () => h.toggleLock(),
      'edit.copyStyle': () => h.copyStyle(),
      'edit.pasteStyle': () => h.pasteStyle(),
      'edit.escape': () => h.clearSelection(),
      'layer.forward': () => h.bringForward(),
      'layer.backward': () => h.sendBackward(),
      'layer.front': () => h.bringToFront(),
      'layer.back': () => h.sendToBack(),
      'edit.group': () => h.groupSelection(),
      'edit.ungroup': () => h.ungroupSelection(),
      'mind.addChild': () => h.mindAddChild(),
      // 脑图焦点优先；无焦点时单选图形/便签/文本进入编辑；两者都未消费则放行原生 Enter
      'mind.addSibling': () => h.mindAddSibling() || h.enterEditSelection(),
      'tree.toggleCollapse': () => h.treeToggleCollapse(),
      // 键盘连续建图：方向键生长（未命中资格时返回 false → 不吞键）
      'edit.growRight': () => h.quickAddInDirection('right'),
      'edit.growLeft': () => h.quickAddInDirection('left'),
      'edit.growDown': () => h.quickAddInDirection('down'),
      'edit.growUp': () => h.quickAddInDirection('up'),
      'move.up': (e) => this.nudge(e, 0, -1),
      'move.down': (e) => this.nudge(e, 0, 1),
      'move.left': (e) => this.nudge(e, -1, 0),
      'move.right': (e) => this.nudge(e, 1, 0),
    };
  }

  /** 方向键微移：脑图焦点优先消费；shift 放大步长 */
  private nudge(e: KeyboardEvent, dx: number, dy: number): void {
    // 带 Mod+Alt 的方向键归「键盘生长」组合（hotkeys-js 对未声明修饰键不排斥——
    // 不挡会同时触发 1px 微移与 Quick-Add）
    if (e.altKey && (e.metaKey || e.ctrlKey)) return;
    // 脑图焦点存在时方向键 = 节点导航（docs/04-widgets-and-diagrams/tree-diagrams.md）：由脑图消费掉，
    // 不做 1px 微移——既有设计在脑图选中态下方向键同样是焦点导航
    if (this.handlers.mindNavigate(e.key)) return;
    const step = e.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
    this.handlers.nudge(dx * step, dy * step, e.shiftKey);
  }

  override dispose(): void {
    hotkeys.unbind();
    super.dispose();
  }
}
