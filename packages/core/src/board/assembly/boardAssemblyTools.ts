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
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../boardSdk';
import type { ICoreServices } from './boardAssemblyCore';
import type { IInteractionServices } from './boardAssemblyInteraction';

/**
 * 装配阶段 10：工具与外围服务（docs/01-architecture/conventions.md 顺序契约步骤 10）。
 * contextMenu 先于 keyboard；tree 先于 awareness；sequence → uml → bpmn 依次包装 drawPolicyProbe。
 */
export function assembleTools(
  sdk: BoardSDK,
  core: ICoreServices,
  ia: IInteractionServices,
  config: IBoardConfig,
): void {
  const { engine, viewport, vmEngine, assetStore } = core;
  const {
    history,
    selector,
    gridSnap,
    rectEditor,
    editingService,
    frame,
    compartment,
    textService,
    symbolService,
    lineService,
  } = ia;
  const gridSnapOn = () => gridSnap.enabled;

  const styleBrush = new BoardStyleBrush(engine, selector, viewport, history);
  sdk.styleBrush = styleBrush;

  const penService = sdk.scope.own(new PenService(viewport, engine, history));
  sdk.penService = penService;
  sdk.scope.add(
    penService.defaultColor$.subscribe((v) => sdk.syncToolOption('pen', 'color', v)),
    penService.defaultStrokeWidth$.subscribe((v) => sdk.syncToolOption('pen', 'width', String(v))),
  );
  penService.initialize();

  const eraserService = sdk.scope.own(new EraserService(viewport, engine, vmEngine, history));
  sdk.eraserService = eraserService;
  eraserService.initialize();
  sdk.scope.add(
    eraserService.radiusPx$.subscribe((v) => sdk.syncToolOption('eraser', 'size', String(v))),
  );

  const stickyService = sdk.scope.own(
    new StickyService(viewport, engine, history, selector, (id) => textService.enterEdit(id)),
  );
  sdk.stickyService = stickyService;
  stickyService.initialize();
  stickyService.bindGridSnap(gridSnapOn);
  sdk.scope.add(
    stickyService.defaultColor$.subscribe((v) => sdk.syncToolOption('sticky', 'color', v)),
  );

  // 资产层：贴图入库、文档只存 spinth-asset:<hash>；AssetStoreService 已在阶段 1 前置创建
  const imageService = sdk.scope.own(
    new ImageService(viewport, engine, history, selector, assetStore, vmEngine),
  );
  sdk.imageService = imageService;
  imageService.initialize();

  const contextMenu = sdk.scope.own(
    new ContextMenuService(
      viewport,
      selector,
      vmEngine,
      () => sdk.clipboard !== null && sdk.clipboard.hasBuffer,
      () => viewport.cursorMode$.value,
      () => editingService.exitActive(),
      // 断头线计数（docs/04-widgets-and-diagrams/flowchart.md）：右键菜单「清理悬空连线」禁用态
      () =>
        countDanglingLines({
          getAllVms: () => vmEngine.getAllVms(),
          getModelById: (id) => engine.getModelById(id),
        }),
      // 「移出容器」可用判定（docs/04-widgets-and-diagrams/containers-and-frames.md）
      () => frame.canDetachSelection(),
      () => allLockedInSelection(engine, selector.selected$.value),
      () => styleBrush.hasStyleBrush,
    ),
  );
  sdk.contextMenu = contextMenu;
  contextMenu.initialize();

  // 物理断网守卫（docs/01-architecture/collaboration-boundary.md）：blockOnOffline 仅协同模式开
  const network = sdk.scope.own(new NetworkService({ blockOnOffline: !!config.wsUrl }));
  sdk.network = network;
  network.initialize();

  const keyboard = sdk.scope.own(
    new KeyboardService(
      viewport,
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
          if (editingService.richAttachPending) {
            editingService.exitActive();
            return;
          }
          selector.setSelected([]);
          sdk.commands.setCursorMode('cursor');
        },
        bringForward: () => sdk.commands.bringForward(),
        sendBackward: () => sdk.commands.sendBackward(),
        bringToFront: () => sdk.commands.bringToFront(),
        sendToBack: () => sdk.commands.sendToBack(),
        groupSelection: () => sdk.commands.groupSelection(),
        ungroupSelection: () => sdk.commands.ungroupSelection(),
        nudge: (dx, dy, shift) => sdk.commands.nudgeSelected(dx, dy, shift),
        eraserSize: (delta) => eraserService.adjustRadius(delta),
        mindAddChild: () => sdk.treeService?.addChild() ?? false,
        mindAddSibling: () => sdk.treeService?.addSibling() ?? false,
        enterEditSelection: () => {
          if (viewport.cursorMode$.value !== 'cursor') return false;
          if (editingService.editingWidgetId) return false;
          const ids = selector.selected$.value;
          if (ids.length !== 1) return false;
          const id = ids[0]!;
          const type = vmEngine.getVmById(id)?.type;
          if (type !== 'TEXT' && type !== 'STICKY' && type !== 'SHAPE') return false;
          textService.enterEdit(id);
          return true;
        },
        // 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
        quickAddInDirection: (dir) => {
          if (viewport.cursorMode$.value !== 'cursor') return false;
          if (editingService.editingWidgetId) return false;
          return lineService.quickAddInDirection(dir);
        },
        mindNavigate: (key) => sdk.treeService?.navigate(key) ?? false,
        treeToggleCollapse: () => sdk.treeService?.toggleCollapseFocused(),
      },
      () => editingService.richAttachPending,
    ),
  );
  sdk.keyboard = keyboard;
  keyboard.isBlocked = () => network.editBlocked$.value;
  // UI 模态浮层快捷键闸门（docs/05-ui-and-platform/typography-and-a11y.md）：右键菜单或宿主浮层任一开着，hotkeys 全静默
  const isUiModalOpen = (): boolean =>
    contextMenu.options$.value.show || (config.isUiModalOpen?.() ?? false);
  keyboard.isUiModalOpen = isUiModalOpen;
  viewport.isEditBlocked = () => network.editBlocked$.value;
  // 空格临时抓手闸门（与键盘同源）：输入态/模态浮层/在途手势期不切视口平移
  viewport.isUiModalOpen = isUiModalOpen;
  viewport.isEditInputPending = () => editingService.richAttachPending;
  viewport.isInteractionBusy = () => Boolean(selector.isDragging || rectEditor.isResizing);
  keyboard.initialize();

  const clipboard = sdk.scope.own(
    new ClipboardService(
      engine,
      vmEngine,
      selector,
      viewport,
      history,
      // 容器复制带子 / 粘贴重映射惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）；
      // 级联复合查找在下方时序图装配段合成，未合成时回落 frame
      () => sdk.cascade ?? frame,
      () => editingService.richAttachPending,
    ),
  );
  sdk.clipboard = clipboard;
  clipboard.initialize();
  clipboard.onPasteImage = (blob) => imageService.pasteImage(blob);
  clipboard.onPastePlainText = (text) => textService.pasteText(text);

  // Cmd+D 智能等距复写（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
  const duplicate = sdk.scope.own(new DuplicateService(clipboard, selector, editingService));
  sdk.duplicate = duplicate;
  duplicate.initialize();
  selector.onCloneDragCommitted = (ids, dx, dy) => {
    const newIds = clipboard.cloneByOffset(ids, dx, dy);
    if (newIds.length > 0) duplicate.recordExternalClone(newIds, dx, dy);
  };

  const treeService = sdk.scope.own(
    new TreeService(viewport, engine, vmEngine, selector, history, editingService),
  );
  sdk.treeService = treeService;
  treeService.initialize();
  // 脑图节点级拖拽接线（docs/04-widgets-and-diagrams/tree-diagrams.md）
  selector.treeDragDelegate = treeService;
  // 脑图焦点变化不改 selected$——选区框经此驱动重画到焦点节点
  sdk.scope.add(treeService.focusChanged$.subscribe(() => selector.refreshSelectionFrame()));

  // 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：'sequence' 模式由 SequenceService 唯一注册
  const lifeline = sdk.scope.own(
    new LifelineService(viewport, engine, vmEngine, selector, history, editingService),
  );
  sdk.lifeline = lifeline;
  lifeline.bindGridSnap(gridSnapOn);
  const sequence = sdk.scope.own(
    new SequenceService(viewport, vmEngine, lifeline, lineService, {
      engine,
      history,
      selector,
      frame,
      onToolHint: lineService.onToolHint,
    }),
  );
  sdk.sequence = sequence;
  sequence.initialize();
  // 并行生命线浮层（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9）
  sequence.lifelineOverlayBusyProbe = () =>
    Boolean(lifeline.editingLabelId || rectEditor.isResizing || selector.isDragging);
  sdk.scope.add(
    rectEditor.resizeMove$.subscribe(() => sequence.refreshLifelineOverlay()),
    editingService.session$.subscribe(() => sequence.refreshLifelineOverlay()),
  );
  const innerLineGestureHook = selector.lineGestureHook ?? (() => false);
  selector.lineGestureHook = (world) =>
    sequence.handleLifelineGestureDown(world) || innerLineGestureHook(world);
  // 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子
  sdk.cascade = composeCascadeLookup(frame, sequence);
  // VM 只读查询（docs/04-widgets-and-diagrams/sequence-diagram.md）：SequenceService 构造后显式单次绑定
  core.sequenceLookup.bind({
    axisOf: (id) => sequence.axisOf(id),
    barsOf: (id) => sequence.barsOf(id),
  });
  sdk.scope.add(sequence.kind$.subscribe((v) => sdk.syncToolOption('sequence', 'kind', v)));

  // UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：在 sequence 之后构造，包装其 drawPolicyProbe
  const uml = sdk.scope.own(
    new UmlService(viewport, engine, history, selector, compartment, frame, lineService),
  );
  sdk.uml = uml;
  uml.initialize();
  uml.bindGridSnap(gridSnapOn);
  sdk.scope.add(uml.kind$.subscribe((v) => sdk.syncToolOption('uml', 'kind', v)));

  // BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：在 UML 之后构造，包装其 drawPolicyProbe
  const bpmn = sdk.scope.own(
    new BpmnService(
      viewport,
      engine,
      vmEngine,
      history,
      selector,
      symbolService,
      frame,
      lineService,
      sdk.widgetsChanged$,
    ),
  );
  sdk.bpmn = bpmn;
  bpmn.initialize();
  bpmn.bindGridSnap(gridSnapOn);
  sdk.scope.add(
    bpmn.kind$.subscribe((v) => sdk.syncToolOption('bpmn', 'kind', v)),
    bpmn.validation$.subscribe((v) => sdk.syncToolOption('bpmn', 'validation', v)),
  );

  // awareness（docs/01-architecture/collaboration-boundary.md）：仅协同模式（wsProvider 存在）；本地模式零开销
  const wsProvider = engine.wsProvider;
  if (wsProvider) {
    void Promise.all([
      import('../../platform/awareness/awarenessService'),
      import('../../platform/awareness/awarenessVm'),
    ])
      .then(([{ AwarenessService }, { AwarenessVm }]) => {
        if (sdk.disposed) return;
        const awareness = sdk.scope.own(
          new AwarenessService(wsProvider.awareness, viewport, selector, config.userName ?? '匿名'),
        );
        sdk.awareness = awareness;
        sdk.awarenessVm = sdk.scope.own(
          new AwarenessVm(viewport.optionLayer, viewport.renderer!, awareness, viewport, (id) => {
            const vm = vmEngine.getVmById(id);
            const b = vm?.getBounds();
            return b ? new Rectangle(b.x, b.y, b.width, b.height) : null;
          }),
        );
        sdk.scope.add(
          treeService.focusChanged$.subscribe(() => {
            awareness.setMindNodeId(treeService.focusedNodeId);
          }),
        );
      })
      .catch((err) => console.warn('[spinth:awareness] load failed', err));
  }
}
