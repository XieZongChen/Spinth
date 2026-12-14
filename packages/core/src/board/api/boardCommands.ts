import type { ShapeType, LineType, CursorMode, RichMarkKind, TemplateId } from '../../types';
import { isTreeWidgetType } from '../../types';
import type { TreeOrientation } from '../../types/tree';
import { setTextTheme } from '../../platform/textEngine/theme';
import type { AlignMode, DistributeAxis } from '../../platform/selector/alignOps';
import type { ICollapsedPart } from '../../platform/selector/groupOps';
import type { IBoardCommandHost } from './boardHost';
import {
  alignSelection as alignSelectionImpl,
  distributeSelection as distributeSelectionImpl,
  nudgeSelected as nudgeSelectedImpl,
  collectCollapsedParticipants as collectCollapsedParticipantsImpl,
  type IAlignParticipant,
} from '../../alignCommands';
import { exportPNG as exportPNGImpl } from '../../exportCommand';
import { danglingLineIds } from '../../widgets/line/linePrune';
import { filterUnlockedIds } from '../../platform/selector/lockOps';

/**
 * BoardSDK 命令区（app.ts 命令区拆分）：原门面 856-1192 行
 * 命令方法整体迁出——BoardSDK 保留同名单行委托（公开 API 与桩测注入面零改动）。
 * ctx 是宿主 BoardSDK 的窄引用（服务字段直读——组装完成即非空，访问式与原
 * 门面 optional chaining 等价）。
 * 对齐/分布/微移族在 alignCommands.ts、PNG 导出在 exportCommand.ts
 * （docs/01-architecture/overview.md Step 4）——本类只留委托与剩余命令；实现导入带 Impl
 * 后缀，避免与同名委托方法混淆（防未来重构误递归）。
 */
export class BoardCommands {
  /** 宿主窄契约（IBoardCommandHost——字段名即契约；type-only import，
   *  避免 app.ts ↔ boardCommands.ts 值环） */
  constructor(private ctx: IBoardCommandHost) {}

  /** 主题切换（app 壳 theme.ts 的 applyTheme 时机调用——core 默认文字色随之；
   *  refreshAll 强制重画，textVm 以主题版本守卫判定全量重建，docs/03-render-and-interaction/text-and-editing.md C2） */
  setTheme(theme: 'light' | 'dark'): void {
    setTextTheme(theme);
    this.ctx.vmEngine?.refreshAll();
    this.ctx.frame?.refreshLaneOverlay?.();
  }

  setCursorMode(mode: CursorMode): void {
    // 只读钳制（docs/02-data-and-storage/multi-tab-and-readonly.md）：宿主可编程调写工具时落为 cursor，视图工具
    // （cursor/hand）放行——否则 UI 宣称"可以画"（ToolGhost/二级菜单）而
    // viewport 已丢弃全部指针。无 viewport（未组装/桩）不钳制；空格临时抓手
    // 走 ViewportService 内部直调，不经此闸门
    const vp = this.ctx.viewport;
    const target =
      vp && !vp.editable$.value && mode !== 'cursor' && mode !== 'hand' ? 'cursor' : mode;
    // 同模式切换不清选区（工具栏重复点击「选择」曾把选区抹掉——脑图 Tab/Enter
    // 依赖「MIND_MAP 在选区中」，静默失效，实测）；
    // 换工具才清——工具语义切换本来就该丢弃当前选中上下文
    if (vp?.cursorMode$.value !== target) {
      this.ctx.selector?.setSelected([]);
    }
    vp?.setCursorMode(target);
  }

  /** 工具坞二级菜单 → 形状默认创建型（zod 校验在 service；会话级不持久化） */
  setDefaultShapeType(t: ShapeType): void {
    this.ctx.shapeService?.setDefaultShapeType(t);
  }

  /** 工具坞二级菜单聚合写通道（按工具+参数分发到各 service setter，docs/04-widgets-and-diagrams/widget-system.md；
   *  线宽笔宽批起一工具多参数——嵌套键分发） */
  setDefaultToolOption(tool: CursorMode, key: string, id: string): void {
    if (tool === 'shape' && key === 'type')
      this.ctx.shapeService?.setDefaultShapeType(id as ShapeType);
    else if (tool === 'symbol' && key === 'kind') this.ctx.symbolService?.setDefaultSymbol(id);
    else if (tool === 'sequence' && key === 'kind') this.ctx.sequence?.setKind(id);
    else if (tool === 'uml' && key === 'kind') this.ctx.uml?.setKind(id);
    else if (tool === 'bpmn' && key === 'kind') this.ctx.bpmn?.setKind(id);
    else if (tool === 'bpmn' && key === 'action') {
      if (id === 'validate') this.ctx.bpmn?.runValidation();
      else if (id === 'clear-validation') this.ctx.bpmn?.clearValidation();
    } else if (tool === 'bpmn' && key === 'focus') {
      this.ctx.bpmn?.focusValidationIssue(Number(id));
    } else if (tool === 'line' && key === 'type')
      this.ctx.lineService?.setDefaultLineType(id as LineType);
    else if (tool === 'line' && key === 'width')
      this.ctx.lineService?.setDefaultStrokeWidth(Number(id));
    else if (tool === 'pen' && key === 'color') this.ctx.penService?.setDefaultPenColor(id);
    else if (tool === 'pen' && key === 'width')
      this.ctx.penService?.setDefaultStrokeWidth(Number(id));
    else if (tool === 'sticky' && key === 'color')
      this.ctx.stickyService?.setDefaultStickyColor(id);
    else if (tool === 'text' && key === 'fontSize')
      this.ctx.textService?.setDefaultFontSize(Number(id));
    else if (tool === 'eraser' && key === 'size') this.ctx.eraserService?.setRadius(Number(id));
  }

  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好——不写文档、
   *  不受只读态限制（只读可开关）；持久化由组装层订阅写 localStorage */
  setGridSnap(on: boolean): void {
    this.ctx.gridSnap?.setEnabled(on);
  }

  /**
   * 清理悬空连线（docs/04-widgets-and-diagrams/flowchart.md，G-09）：删「恰好一端
   *  nodeId === null」的线（删锚定节点遗留的断头线）；纯自由线（两端均
   *  null）是合法图元不清。单事务批量删除 = 一步撤销；返回删除条数。
   */
  pruneDanglingLines(): number {
    if (!this.assertEditable()) return 0;
    this.resetDuplicate();
    const ids = danglingLineIds({
      getAllVms: () => this.ctx.vmEngine?.getAllVms() ?? [],
      getModelById: (id) => this.ctx.engine?.getModelById(id),
    });
    if (ids.length === 0) return 0;
    // 前置关窗：Yjs UndoManager 默认 500ms captureTimeout 会把「删形状」与紧随
    // 的清理并成一步（undo 复活形状）——先 stopCapturing 保证清理是独立撤销步
    this.ctx.history?.stopCapturing();
    this.ctx.engine?.removeByIds(ids);
    this.ctx.history?.stopCapturing();
    return ids.length;
  }

  updateEditable(v: boolean): void {
    if (v) {
      // 切回可写：只翻闸门 + 恢复写，不恢复工具/选区（无记忆，简单且可预期）
      this.ctx.viewport?.editable$.next(true);
      this.ctx.engine?.setWriteEnabled(true);
      return;
    }
    // 只读降级序列（docs/02-data-and-storage/multi-tab-and-readonly.md）——顺序本身是语义：
    // ① 退编辑会话：开着编辑器转只读会留下可输入的 DOM 而命令层已全禁，
    //    先 flush 收口（可能刚产生一次文本提交，必须先于⑤的拒写）
    this.ctx.editingService?.exitActive();
    // ② 手势收口（恰好一次，不双 cancel）：viewport 路由的手势——写工具 →
    //    setCursorMode('cursor')（viewport 内部对旧模式发 dispatchGestureCancel）；
    //    已 cursor/hand → 直接 cancel 当前模式（取消框选蓝框/抓手拖拽）。只读
    //    闸门(:290)会吞掉后续 up，不收口则交互状态机悬挂在半路。rectEditor 的
    //    缩放/旋转是 window 级监听（不经 viewport handlers），闸门打不到——
    //    单独显式取消（不取消则抬手仍会 commitResize/commitRotate 写库）
    this.ctx.rectEditor?.cancelGesture();
    const mode = this.ctx.viewport?.cursorMode$.value;
    if (mode && mode !== 'cursor' && mode !== 'hand') {
      this.ctx.viewport?.setCursorMode('cursor');
    } else {
      this.ctx.viewport?.dispatchGestureCancel(mode ?? 'cursor');
    }
    // ③ 先翻闸门：其后所有派生状态（工具坞/菜单/schema 拉取）第一次计算就
    //    看到只读，不存在"先可写一帧"
    this.ctx.viewport?.editable$.next(false);
    // ④ 清选区：选区框/ActionBar/MindAddButtons 连带消失（②若走了
    //    setCursorMode 已顺带清一次，这里幂等）；关掉已打开的右键菜单
    //    （元素菜单的写项在只读下全 no-op，开着只剩死按钮）
    this.ctx.selector?.setSelected([]);
    this.ctx.contextMenu?.close();
    // ⑤ 磁盘兜底最后联动（docs/02-data-and-storage/multi-tab-and-readonly.md）：UI 闸门 + writeEnabled 拒写同时生效
    this.ctx.engine?.setWriteEnabled(false);
  }

  /** 写命令统一只读守卫：键盘 handler 层有闸门，但 react
   *  命令面（ActionBar/右键菜单）与宿主直调不经键盘——命令层自守不可绕过 */
  private assertEditable(): boolean {
    return !!this.ctx.viewport?.editable$.value;
  }

  setPageScale(scale: number, focus?: { x: number; y: number }, immediate?: boolean): void {
    this.ctx.viewport?.setPageScale(scale, focus, immediate);
  }

  zoomIn(): void {
    this.ctx.viewport?.zoomIn();
  }

  zoomOut(): void {
    this.ctx.viewport?.zoomOut();
  }

  zoomToFit(): void {
    this.ctx.viewport?.zoomToFit();
  }

  undo(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.history?.undo();
  }

  redo(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.history?.redo();
  }

  /** 全选画布全部存活图元（只读不建选区，防 ActionBar 泄漏进只读画布） */
  selectAll(): void {
    if (!this.assertEditable()) return;
    const ids = filterUnlockedIds(
      this.ctx.engine,
      this.ctx.vmEngine?.getAllVms().map((vm) => vm.id) ?? [],
    );
    if (ids.length === 0) return;
    this.ctx.selector?.setSelected(ids);
  }

  /** Cmd+D / 右键「创建副本」：返回新副本 id；智能等距状态由 DuplicateService 持有 */
  duplicateSelected(): string[] {
    if (!this.assertEditable()) return [];
    return this.ctx.duplicate?.duplicateSelected() ?? [];
  }

  /** 非连拍编辑动作的统一重置入口（撤销/删除/样式/几何/层级/编组） */
  private resetDuplicate(): void {
    this.ctx.duplicate?.reset();
  }

  removeSelected(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    const selected = this.ctx.selector?.selected$.value ?? [];
    if (filterUnlockedIds(this.ctx.engine, selected).length === 0) return;
    // 4.9：单选脑图且焦点为子节点 → 删节点（删根/整图仍走通用路径删整图）
    if (this.ctx.treeService?.isNodeFocused()) {
      this.ctx.treeService.deleteFocused();
      return;
    }
    // 编辑态删图元：先 discard 退会话（detach 编辑器 / 清 richFormatState$），
    // 否则删掉模型后 TipTap 仍挂在画布上成为僵尸编辑器。
    const ids = this.ctx.selector?.selected$.value ?? [];
    const editingId = this.ctx.editingService?.editingWidgetId;
    if (editingId && ids.includes(editingId)) {
      this.ctx.editingService?.exitActive({ discard: true });
    }
    this.ctx.selector?.removeSelected();
  }

  // ---- 脑图节点（MindAddButtons / 快捷键共用入口，docs/04-widgets-and-diagrams/tree-diagrams.md） ----

  /** 建子节点并聚焦；根下 direction 决定侧向（Tab 不传 = 默认右侧） */
  mindAddChild(direction?: 'left' | 'right'): void {
    if (!this.assertEditable()) return;
    this.ctx.treeService?.addChild(direction);
  }

  /** 建同级节点并聚焦 */
  mindAddSibling(): void {
    if (!this.assertEditable()) return;
    this.ctx.treeService?.addSibling();
  }

  /** 空画布一键专业图模板：数据工厂动态加载，单事务落库，一步撤销。 */
  async applyTemplate(id: TemplateId): Promise<void> {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.editingService?.exitActive();
    this.ctx.history?.stopCapturing();
    const { buildTemplateWidgets } = await import('../templates');
    if (!this.assertEditable() || !this.ctx.engine) return;
    const widgets = buildTemplateWidgets(id, () => this.ctx.engine!.genInitialOrder());
    this.ctx.engine.transact(() => {
      for (const data of widgets) {
        this.ctx.engine!.add(data);
        if (data.type === 'LINE') this.ctx.lineService?.refreshLine(data.id);
      }
    }, null);
    // 锚定线 reroute 的微任务写与本事务并入同一撤销项；等微任务队列跑完再关窗
    queueMicrotask(() => this.ctx.history?.stopCapturing());
    const fit = (): void => this.ctx.viewport?.zoomToFit();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fit);
    else queueMicrotask(fit);
  }

  /** html 编辑会话切换内联格式；plain/无会话 no-op（只读命令守卫双保险） */
  toggleRichMark(mark: RichMarkKind): void {
    if (!this.assertEditable()) return;
    this.ctx.editingService?.toggleRichMark(mark);
  }

  /** 删焦点节点（根 = 删整图） */
  toggleTreeCollapse(): void {
    if (!this.assertEditable()) return;
    this.ctx.treeService?.toggleCollapseFocused();
  }

  setTreeOrientation(o: TreeOrientation): void {
    if (!this.assertEditable()) return;
    const ids = this.ctx.selector?.selected$.value ?? [];
    if (ids.length !== 1) return;
    // kind 守卫：非树选中不下发——treeOps 侧另有防御，
    // 双层门禁与 removeSelected 的节点分流同口径
    const vm = this.ctx.vmEngine?.getVmById(ids[0]!);
    if (!vm || !isTreeWidgetType(vm.type)) return;
    this.ctx.treeService?.setOrientation(ids[0]!, o);
  }

  mindDeleteFocused(): void {
    if (!this.assertEditable()) return;
    this.ctx.treeService?.deleteFocused();
  }

  bringToFront(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.layer?.apply('front');
  }

  sendToBack(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.layer?.apply('back');
  }

  bringForward(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.layer?.apply('forward');
  }

  sendBackward(): void {
    if (!this.assertEditable()) return;
    this.resetDuplicate();
    this.ctx.layer?.apply('backward');
  }

  /** 键盘微移（docs/03-render-and-interaction/clipboard-and-shortcuts.md）——实现在 alignCommands.ts（docs/01-architecture/overview.md Step 4） */
  nudgeSelected(dx: number, dy: number, _shift: boolean): void {
    this.resetDuplicate();
    nudgeSelectedImpl(this.ctx, dx, dy, _shift);
  }

  /** 多选几何命令：对齐六向（docs/03-render-and-interaction/selection-and-transform.md）——实现在 alignCommands.ts */
  alignSelection(mode: AlignMode): void {
    this.resetDuplicate();
    alignSelectionImpl(this.ctx, mode);
  }

  /** 导出 PNG（docs/03-render-and-interaction/render-engine.md）——实现在 exportCommand.ts */
  exportPNG(mode: 'selection' | 'canvas'): void {
    exportPNGImpl(this.ctx, mode);
  }

  /** 多选几何命令：分布两向——实现在 alignCommands.ts */
  distributeSelection(axis: DistributeAxis): void {
    this.resetDuplicate();
    distributeSelectionImpl(this.ctx, axis);
  }

  /** 编组（docs/03-render-and-interaction/selection-and-transform.md）：Mod+G / ActionBar「编组」入口；≥2 全可组才建 */
  canGroupSelection(): boolean {
    return this.ctx.group?.canGroupSelection() ?? false;
  }

  groupSelection(): void {
    if (!this.ctx.viewport?.editable$.value) return;
    this.resetDuplicate();
    this.ctx.group?.groupSelection();
  }

  /** 解组（docs/03-render-and-interaction/selection-and-transform.md）：Mod+Shift+G；选中集涉及任一组即整组解 */
  canUngroupSelection(): boolean {
    return this.ctx.group?.canUngroupSelection() ?? false;
  }

  ungroupSelection(): void {
    if (!this.ctx.viewport?.editable$.value) return;
    this.resetDuplicate();
    this.ctx.group?.ungroupSelection();
  }

  /** 参与集 + 组折叠（docs/03-render-and-interaction/selection-and-transform.md，ActionBar 多选禁用态消费）——实现在
   *  alignCommands.ts（docs/01-architecture/overview.md Step 4 后仍是本类公开方法） */
  collectCollapsedParticipants(): ICollapsedPart<IAlignParticipant>[] {
    return collectCollapsedParticipantsImpl(this.ctx);
  }

  /** 程序化复制/剪切（右键菜单用；快捷键走 document 原生事件通道） */
  async copySelected(): Promise<void> {
    if (!this.assertEditable()) return;
    await this.ctx.clipboard?.copySelected(false);
  }

  async cutSelected(): Promise<void> {
    if (!this.assertEditable()) return;
    await this.ctx.clipboard?.copySelected(true);
  }

  pasteAt(target: { x: number; y: number }): void {
    this.ctx.clipboard?.pasteAt(target);
  }

  /** 粘贴到当前视口中心（右键菜单「粘贴」） */
  pasteAtScreenCenter(): void {
    const b = this.ctx.viewport!.vpBounds$.value;
    this.ctx.clipboard?.pasteAt({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  }

  closeContextMenu(): void {
    this.ctx.contextMenu?.close();
  }

  /** 键盘打开右键菜单（docs/05-ui-and-platform/typography-and-a11y.md——Shift+F10/Menu 的命令面） */
  openContextMenuFromKeyboard(): void {
    this.ctx.contextMenu?.openFromKeyboard();
  }
}
