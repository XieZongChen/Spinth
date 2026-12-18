import { Rectangle } from 'pixi.js';
import { KeyboardService } from '../../platform/keyboard/keyboardService';
import { ClipboardService } from '../../platform/clipboard/clipboardService';
import { BoardStyleBrush } from '../api/boardStyleBrush';
import { allLockedInSelection } from '../../platform/selector/lockOps';
import { DuplicateService } from '../../platform/clipboard/duplicateService';
import { ContextMenuService } from '../../platform/contextMenu/contextMenuService';
import { NetworkService } from '../../platform/network/networkService';
import { PenService } from '../../widgets/pen/penService';
import { EraserService } from '../../widgets/eraser/eraserService';
import { StickyService } from '../../widgets/sticky/stickyService';
import { ImageService } from '../../widgets/image/imageService';
import { TreeService } from '../../widgets/tree/service/treeService';
import { LifelineService } from '../../widgets/sequence/lifelineService';
import { SequenceService } from '../../widgets/sequence/sequenceService';
import { UmlService } from '../../widgets/uml/umlService';
import { BpmnService } from '../../widgets/bpmn/bpmnService';
import { composeCascadeLookup } from '../../widgets/sequence/sequenceCascade';
import { countDanglingLines } from '../../widgets/line/linePrune';
import { ViewportService } from '../../platform/viewport/viewportService';
import { Tokens } from '../../tokens';
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../../app';

/**
 * 装配阶段 10：工具与外围服务（docs/01-architecture/conventions.md 顺序契约步骤 10，
 * 原位置 300–440）。contextMenu 先于 keyboard；mind 先于 awareness。
 */
export function assembleTools(sdk: BoardSDK, config: IBoardConfig): void {
  sdk.styleBrush = new BoardStyleBrush(sdk.engine!, sdk.selector!, sdk.viewport!, sdk.history!);
  sdk.penService = new PenService(sdk.viewport!, sdk.engine!, sdk.history!);
  sdk.penService.defaultColor$.subscribe((v) => sdk.syncToolOption('pen', 'color', v));
  sdk.penService.defaultStrokeWidth$.subscribe((v) =>
    sdk.syncToolOption('pen', 'width', String(v)),
  );
  sdk.penService.initialize();
  sdk.eraserService = new EraserService(sdk.viewport!, sdk.engine!, sdk.vmEngine!, sdk.history!);
  sdk.eraserService.initialize();
  sdk.eraserService.radiusPx$.subscribe((v) => sdk.syncToolOption('eraser', 'size', String(v)));
  sdk.stickyService = new StickyService(
    sdk.viewport!,
    sdk.engine!,
    sdk.history!,
    sdk.selector!,
    (id) => sdk.textService?.enterEdit(id),
  );
  sdk.stickyService.initialize();
  // 网格吸附（docs/04-widgets-and-diagrams/flowchart.md 拖拽创建）：便签与形状同基类
  // DragCreateServiceBase——开关探针同款接线（组装时序：interaction 步骤 9
  // 绑形状，本步骤 10 绑便签）
  sdk.stickyService.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.stickyService.defaultColor$.subscribe((v) => sdk.syncToolOption('sticky', 'color', v));
  // 资产层（资产服务首版）：贴图入库、文档只存 spinth-asset:<hash>；
  // AssetStore 本体已在第 1 步前置创建（P0 修复，见上）；vm 创建时注入
  // 解析器（onVmCreated 订阅块接线）
  sdk.imageService = new ImageService(
    sdk.viewport!,
    sdk.engine!,
    sdk.history!,
    sdk.selector!,
    sdk.assetStore!,
    sdk.vmEngine!,
  );
  sdk.imageService.initialize();
  sdk.contextMenu = new ContextMenuService(
    sdk.viewport!,
    sdk.selector!,
    sdk.vmEngine!,
    () => sdk.clipboard !== null && sdk.clipboard.hasBuffer,
    () => sdk.viewport?.cursorMode$.value ?? 'cursor',
    () => sdk.editingService?.exitActive(),
    // 断头线计数（docs/04-widgets-and-diagrams/flowchart.md）：右键菜单「清理悬空连线」禁用态
    () =>
      countDanglingLines({
        getAllVms: () => sdk.vmEngine?.getAllVms() ?? [],
        getModelById: (id) => sdk.engine?.getModelById(id),
      }),
    // 「移出容器」可用判定（docs/04-widgets-and-diagrams/containers-and-frames.md）
    () => sdk.frame?.canDetachSelection() ?? false,
    () => allLockedInSelection(sdk.engine, sdk.selector?.selected$.value ?? []),
    () => sdk.styleBrush?.hasStyleBrush ?? false,
  );
  sdk.contextMenu.initialize();
  // 物理断网守卫（docs/01-architecture/collaboration-boundary.md 两态拆分：editBlocked 与 wsState 无关）。
  // blockOnOffline 仅协同模式开（审查 4.7 重评拍板：本地模式 IndexedDB
  // 离线可用，navigator.onLine 误判不该误伤单机编辑）
  sdk.network = new NetworkService({ blockOnOffline: !!config.wsUrl });
  sdk.network.initialize();

  sdk.keyboard = new KeyboardService(
    sdk.viewport!,
    {
      setCursorMode: (mode) => sdk.commands.setCursorMode(mode),
      zoomIn: () => sdk.commands.zoomIn(),
      zoomOut: () => sdk.commands.zoomOut(),
      zoomTo100: () => sdk.commands.setPageScale(1, undefined, true),
      zoomToFit: () => sdk.commands.zoomToFit(),
      undo: () => sdk.commands.undo(),
      redo: () => sdk.commands.redo(),
      removeSelected: () => sdk.commands.removeSelected(),
      selectAll: () => sdk.commands.selectAll(),
      duplicateSelected: () => {
        sdk.commands.duplicateSelected();
      },
      toggleLock: () => sdk.toggleLockSelected(),
      copyStyle: () => sdk.copyStyleFromSelected(),
      pasteStyle: () => sdk.pasteStyleToSelected(),
      clearSelection: () => {
        // 加载窗口：Esc 的唯一语义是退出待 attach 的会话（空文本策略照常）
        if (sdk.editingService?.richAttachPending) {
          sdk.editingService.exitActive();
          return;
        }
        sdk.selector?.setSelected([]);
        sdk.commands.setCursorMode('cursor');
      },
      bringForward: () => sdk.commands.bringForward(),
      sendBackward: () => sdk.commands.sendBackward(),
      bringToFront: () => sdk.commands.bringToFront(),
      sendToBack: () => sdk.commands.sendToBack(),
      groupSelection: () => sdk.commands.groupSelection(),
      ungroupSelection: () => sdk.commands.ungroupSelection(),
      nudge: (dx, dy, shift) => sdk.commands.nudgeSelected(dx, dy, shift),
      eraserSize: (delta) => sdk.eraserService?.adjustRadius(delta),
      mindAddChild: () => sdk.treeService?.addChild() ?? false,
      mindAddSibling: () => sdk.treeService?.addSibling() ?? false,
      enterEditSelection: () => {
        if (sdk.viewport?.cursorMode$.value !== 'cursor') return false;
        if (sdk.editingService?.editingWidgetId) return false;
        const ids = sdk.selector?.selected$.value ?? [];
        if (ids.length !== 1) return false;
        const id = ids[0]!;
        const type = sdk.vmEngine?.getVmById(id)?.type;
        if (type !== 'TEXT' && type !== 'STICKY' && type !== 'SHAPE') return false;
        sdk.textService?.enterEdit(id);
        return true;
      },
      // 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
      // 仅 cursor 模式、无编辑会话、单选具备 Quick-Add 资格的件时消费
      quickAddInDirection: (dir) => {
        if (sdk.viewport?.cursorMode$.value !== 'cursor') return false;
        if (sdk.editingService?.editingWidgetId) return false;
        return sdk.lineService?.quickAddInDirection(dir) ?? false;
      },
      mindNavigate: (key) => sdk.treeService?.navigate(key) ?? false,
      treeToggleCollapse: () => sdk.treeService?.toggleCollapseFocused(),
    },
    () => sdk.editingService?.richAttachPending ?? false,
  );
  sdk.keyboard.isBlocked = () => sdk.network?.editBlocked$.value ?? false;
  // UI 模态浮层快捷键闸门（docs/05-ui-and-platform/typography-and-a11y.md-1）：右键菜单或
  // 宿主浮层（项目菜单/存储面板）任一开着，hotkeys 全静默（D3——菜单内容
  // 基于打开瞬间的选中集，撤销/删除会让它指向已失效对象）。宿主谓词经
  // config 注入（@spinth/react 的 data-spinth-ui-modal 标记查询）。
  // 闭包惰性引用 contextMenu（先于此构造，顺序已有注释）
  const isUiModalOpen = (): boolean =>
    (sdk.contextMenu?.options$.value.show ?? false) || (config.isUiModalOpen?.() ?? false);
  sdk.keyboard.isUiModalOpen = isUiModalOpen;
  const viewport = sdk.viewport as ViewportService;
  viewport.isEditBlocked = () => sdk.network?.editBlocked$.value ?? false;
  // 空格临时抓手闸门（与键盘同源）：输入态/模态浮层/在途手势期不切视口平移
  viewport.isUiModalOpen = isUiModalOpen;
  viewport.isEditInputPending = () => sdk.editingService?.richAttachPending ?? false;
  viewport.isInteractionBusy = () => !!(sdk.selector?.isDragging || sdk.rectEditor?.isResizing);
  sdk.keyboard.initialize();
  sdk.clipboard = new ClipboardService(
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.viewport!,
    sdk.history!,
    // 容器复制带子 / 粘贴重映射惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）；级联复合查找
    // （docs/04-widgets-and-diagrams/sequence-diagram.md）在下方时序图装配段合成，未合成时回落 frame
    () => sdk.cascade ?? sdk.frame,
    () => sdk.editingService?.richAttachPending ?? false,
  );
  sdk.clipboard.initialize();
  sdk.clipboard.onPasteImage = (blob) => sdk.imageService?.pasteImage(blob);
  sdk.clipboard.onPastePlainText = (text) => sdk.textService?.pasteText(text);
  // Cmd+D 智能等距复写（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：状态单独持有，
  // 写库复用同一克隆内核；Alt+拖拽克隆松手也走同一入口
  sdk.duplicate = new DuplicateService(
    sdk.clipboard,
    sdk.selector!,
    sdk.editingService ?? undefined,
  );
  sdk.duplicate.initialize();
  sdk.selector!.onCloneDragCommitted = (ids, dx, dy) => {
    const newIds = sdk.clipboard?.cloneByOffset(ids, dx, dy) ?? [];
    if (newIds.length > 0) sdk.duplicate?.recordExternalClone(newIds, dx, dy);
  };
  sdk.treeService = new TreeService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    sdk.editingService!,
  );
  sdk.treeService.initialize();
  // 脑图节点级拖拽接线（docs/04-widgets-and-diagrams/tree-diagrams.md）：cursor 指针序列按下在非根节点上时
  // 由 TreeService 接管——4.4 曾是零调用死代码， roadmap 标 ✅ 但用户拖不动
  sdk.selector!.treeDragDelegate = sdk.treeService;
  // 脑图焦点变化（Tab 建子/方向键导航/点击）不改 selected$——选区框
  // 经此驱动重画到焦点节点（单层化后焦点框是节点唯一选中视觉）
  sdk.treeService.focusChanged$.subscribe(() => sdk.selector?.refreshSelectionFrame());

  // 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：生命线服务在 editingService 之后构造
  // （标签 plain 内核）；'sequence' 模式由 SequenceService 唯一注册并转发，种类
  // 记忆走工具默认参数聚合表（与符号按钮同款）
  sdk.lifeline = new LifelineService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    sdk.editingService!,
  );
  sdk.lifeline.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  // tools = 激活条手势的写入面（创建 / 撤销边界 / 选中）+ 片段转发的容器工具
  // （sdk.frame 在交互装配里已建好）：'sequence' 模式仍由本服务唯一注册
  sdk.sequence = new SequenceService(sdk.viewport!, sdk.vmEngine!, sdk.lifeline, sdk.lineService!, {
    engine: sdk.engine!,
    history: sdk.history!,
    selector: sdk.selector!,
    frame: sdk.frame,
    onToolHint: sdk.lineService!.onToolHint,
  });
  sdk.sequence.initialize();
  // 并行生命线浮层（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9）：编辑/缩放/拖拽期隐显，
  // 手势插在容器泳道浮层之后、连线（激活条/端点）与容器命中之前
  sdk.sequence.lifelineOverlayBusyProbe = () =>
    Boolean(sdk.lifeline?.editingLabelId || sdk.rectEditor?.isResizing || sdk.selector?.isDragging);
  sdk.rectEditor?.resizeMove$.subscribe(() => sdk.sequence?.refreshLifelineOverlay());
  sdk.editingService?.session$.subscribe(() => sdk.sequence?.refreshLifelineOverlay());
  const innerLineGestureHook = sdk.selector!.lineGestureHook ?? (() => false);
  sdk.selector!.lineGestureHook = (world) =>
    (sdk.sequence?.handleLifelineGestureDown(world) ?? false) || innerLineGestureHook(world);
  // 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子。selector /
  // layer（交互装配）/ clipboard（上方）的惰性 getter 与命令宿主的 cascade 都在调用时
  // 才读它——这里合成晚于它们的构造，但早于任何用户操作
  sdk.cascade = sdk.frame ? composeCascadeLookup(sdk.frame, sdk.sequence) : null;
  // VM 只读查询（docs/04-widgets-and-diagrams/sequence-diagram.md）：注册晚绑定门面而非服务本体——
  // registry 缓存单例并在 dispose 时逐个 dispose，注册本体会让服务被二次 dispose
  sdk.registry.registerSingleton(Tokens.SequenceLookup, () => ({
    axisOf: (id) => sdk.sequence?.axisOf(id) ?? null,
    barsOf: (id) => sdk.sequence?.barsOf(id) ?? [],
  }));
  sdk.sequence.kind$.subscribe((v) => sdk.syncToolOption('sequence', 'kind', v));

  // UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：在 sequence 之后构造，包装其 drawPolicyProbe
  // 以保留时序消息策略；本服务是 'uml' 模式的唯一注册者
  sdk.uml = new UmlService(
    sdk.viewport!,
    sdk.engine!,
    sdk.history!,
    sdk.selector!,
    sdk.compartment!,
    sdk.frame,
    sdk.lineService!,
  );
  sdk.uml.initialize();
  sdk.uml.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.uml.kind$.subscribe((v) => sdk.syncToolOption('uml', 'kind', v));

  // BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：在 UML 之后构造，包装其 drawPolicyProbe
  // 以保留 UML/时序策略；本服务是 'bpmn' 模式的唯一注册者 + 可选校验
  sdk.bpmn = new BpmnService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.history!,
    sdk.selector!,
    sdk.symbolService!,
    sdk.frame,
    sdk.lineService!,
    sdk.widgetsChanged$,
  );
  sdk.bpmn.initialize();
  sdk.bpmn.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.bpmn.kind$.subscribe((v) => sdk.syncToolOption('bpmn', 'kind', v));
  sdk.bpmn.validation$.subscribe((v) => sdk.syncToolOption('bpmn', 'validation', v));

  // awareness（docs/01-architecture/collaboration-boundary.md）：仅协同模式（wsProvider 存在）；本地模式零开销。
  // 动态 import 让协同模块不进入单机主 bundle；解析完成前 dispose 则放弃挂载。
  const wsProvider = sdk.engine!.wsProvider;
  if (wsProvider) {
    void Promise.all([
      import('../../platform/awareness/awarenessService'),
      import('../../platform/awareness/awarenessVm'),
    ])
      .then(([{ AwarenessService }, { AwarenessVm }]) => {
        if (sdk.disposed) return;
        const awareness = new AwarenessService(
          wsProvider.awareness,
          sdk.viewport!,
          sdk.selector!,
          config.userName ?? '匿名',
        );
        sdk.awareness = awareness;
        sdk.awarenessVm = new AwarenessVm(
          sdk.viewport!.optionLayer,
          sdk.viewport!.renderer!,
          awareness,
          sdk.viewport!,
          (id) => {
            const vm = sdk.vmEngine?.getVmById(id);
            const b = vm?.getBounds();
            return b ? new Rectangle(b.x, b.y, b.width, b.height) : null;
          },
        );
        // 4.9 节点级选中上报：图 id 在 selectedWidgetIds（既有），节点 id 单独字段
        // （focusChanged$ 随 TreeService dispose complete，订阅随之终结）
        sdk.treeService!.focusChanged$.subscribe(() => {
          awareness.setMindNodeId(sdk.treeService?.focusedNodeId ?? null);
        });
      })
      .catch((err) => console.warn('[spinth:awareness] load failed', err));
  }
}
