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
import { ownService, type ICoreServices } from './boardAssemblyCore';
import { bindToolOption, type IInteractionServices } from './boardAssemblyInteraction';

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
    gestureArbiter,
    selector,
    interactionState,
    gridSnap,
    rectEditor,
    editingService,
    frame,
    compartment,
    textService,
    editRouter,
    symbolService,
    lineService,
    emitToolHint,
  } = ia;
  const gridSnapOn = () => gridSnap.enabled;

  const styleBrush = new BoardStyleBrush(engine, selector, viewport, history);
  sdk.styleBrush = styleBrush;

  const penService = ownService(sdk, 'penService', new PenService(viewport, engine, history));
  bindToolOption(sdk, penService.defaultColor$, 'pen', 'color');
  bindToolOption(sdk, penService.defaultStrokeWidth$, 'pen', 'width');
  penService.initialize();

  const eraserService = ownService(
    sdk,
    'eraserService',
    new EraserService(viewport, engine, vmEngine, history),
  );
  eraserService.initialize();
  bindToolOption(sdk, eraserService.radiusPx$, 'eraser', 'size');

  const stickyService = ownService(
    sdk,
    'stickyService',
    new StickyService(
      viewport,
      engine,
      history,
      selector,
      (id) => textService.enterEdit(id),
      editRouter,
    ),
  );
  stickyService.initialize();
  bindToolOption(sdk, stickyService.defaultColor$, 'sticky', 'color');

  // 资产层：贴图入库、文档只存 spinth-asset:<hash>；AssetStoreService 已在阶段 1 前置创建
  const imageService = ownService(
    sdk,
    'imageService',
    new ImageService(viewport, engine, history, selector, assetStore, vmEngine),
  );
  imageService.initialize();

  const contextMenu = ownService(
    sdk,
    'contextMenu',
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
  contextMenu.initialize();

  // 物理断网守卫（docs/01-architecture/collaboration-boundary.md）：blockOnOffline 仅协同模式开
  const network = ownService(
    sdk,
    'network',
    new NetworkService({ blockOnOffline: !!config.wsUrl }),
  );
  network.initialize();

  // UI 模态浮层快捷键闸门（docs/05-ui-and-platform/typography-and-a11y.md）：右键菜单或宿主浮层任一开着，hotkeys 全静默
  const isUiModalOpen = (): boolean =>
    contextMenu.options$.value.show || (config.isUiModalOpen?.() ?? false);
  const isEditBlocked = (): boolean => network.editBlocked$.value;
  const isEditInputPending = (): boolean => interactionState.isEditInputPending();

  const cmd = sdk.commands;
  const keyboard = ownService(
    sdk,
    'keyboard',
    new KeyboardService(
      viewport,
      {
        setCursorMode: (mode) => cmd.setCursorMode(mode),
        zoomIn: () => cmd.zoomIn(),
        zoomOut: () => cmd.zoomOut(),
        zoomTo100: () => cmd.setPageScale(1, undefined, true),
        zoomToFit: () => cmd.zoomToFit(),
        undo: () => cmd.undo(),
        redo: () => cmd.redo(),
        removeSelected: () => cmd.removeSelected(),
        selectAll: () => cmd.selectAll(),
        duplicateSelected: () => {
          cmd.duplicateSelected();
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
          cmd.setCursorMode('cursor');
        },
        bringForward: () => cmd.bringForward(),
        sendBackward: () => cmd.sendBackward(),
        bringToFront: () => cmd.bringToFront(),
        sendToBack: () => cmd.sendToBack(),
        groupSelection: () => cmd.groupSelection(),
        ungroupSelection: () => cmd.ungroupSelection(),
        nudge: (dx, dy, shift) => cmd.nudgeSelected(dx, dy, shift),
        eraserSize: (delta) => eraserService.adjustRadius(delta),
        mindAddChild: () => sdk.treeService?.addChild() ?? false,
        mindAddSibling: () => sdk.treeService?.addSibling() ?? false,
        enterEditSelection: () => editRouter.enterSelected(),
        // 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
        quickAddInDirection: (dir) => {
          if (viewport.cursorMode$.value !== 'cursor') return false;
          if (editingService.editingWidgetId) return false;
          return lineService.quickAddInDirection(dir);
        },
        mindNavigate: (key) => sdk.treeService?.navigate(key) ?? false,
        treeToggleCollapse: () => sdk.treeService?.toggleCollapseFocused(),
      },
      { isBlocked: isEditBlocked, isUiModalOpen, isEditInputPending },
    ),
  );
  sdk.scope.own(
    viewport.bindInputGates({
      isEditBlocked,
      isUiModalOpen,
      isEditInputPending,
      isInteractionBusy: () => interactionState.isCanvasGestureBusy(),
    }),
  );
  keyboard.initialize();

  const clipboard = ownService(
    sdk,
    'clipboard',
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
  clipboard.initialize();
  sdk.scope.add(
    clipboard.pasteImage$.subscribe((blob) => void imageService.pasteImage(blob)),
    clipboard.pastePlainText$.subscribe((text) => textService.pasteText(text)),
  );

  // Cmd+D 智能等距复写（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
  const duplicate = ownService(
    sdk,
    'duplicate',
    new DuplicateService(clipboard, selector, editingService),
  );
  duplicate.initialize();
  sdk.scope.add(
    selector.cloneDragCommitted$.subscribe(({ ids, dx, dy }) => {
      const newIds = clipboard.cloneByOffset(ids, dx, dy);
      if (newIds.length > 0) duplicate.recordExternalClone(newIds, dx, dy);
    }),
  );

  const treeService = ownService(
    sdk,
    'treeService',
    new TreeService(viewport, engine, vmEngine, selector, history, editingService, editRouter),
  );
  treeService.initialize();
  // 树控件族子元素交互委托注册（docs/04-widgets-and-diagrams/tree-diagrams.md）
  sdk.scope.own(selector.registerFamilyDelegate('tree', treeService));
  // 脑图焦点变化不改 selected$——选区框经此驱动重画到焦点节点
  sdk.scope.add(treeService.focusChanged$.subscribe(() => selector.refreshSelectionFrame()));

  // 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：'sequence' 模式由 SequenceService 唯一注册
  const lifeline = ownService(
    sdk,
    'lifeline',
    new LifelineService(viewport, engine, vmEngine, selector, history, editingService, editRouter),
  );
  const sequence = ownService(
    sdk,
    'sequence',
    new SequenceService(viewport, vmEngine, lifeline, lineService, {
      engine,
      history,
      selector,
      frame,
      gestureArbiter,
      interaction: interactionState,
    }),
  );
  sequence.initialize();
  const refreshLifeline = (): void => sequence.refreshLifelineOverlay();
  sdk.scope.add(
    sequence.hint$.subscribe(emitToolHint),
    rectEditor.resizeMove$.subscribe(refreshLifeline),
    editingService.session$.subscribe(refreshLifeline),
  );
  // 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子
  sdk.cascade = composeCascadeLookup(frame, sequence);
  // VM 只读查询（docs/04-widgets-and-diagrams/sequence-diagram.md）：SequenceService 构造后显式单次绑定
  core.sequenceLookup.bind({
    axisOf: (id) => sequence.axisOf(id),
    barsOf: (id) => sequence.barsOf(id),
  });
  bindToolOption(sdk, sequence.kind$, 'sequence', 'kind');

  // UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：在 sequence 之后构造
  const uml = ownService(
    sdk,
    'uml',
    new UmlService(viewport, engine, history, selector, compartment, frame, lineService),
  );
  uml.initialize();
  bindToolOption(sdk, uml.kind$, 'uml', 'kind');

  // BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：在 UML 之后构造
  const bpmn = ownService(
    sdk,
    'bpmn',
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
  bpmn.initialize();
  for (const t of [stickyService, lifeline, uml, bpmn]) t.bindGridSnap(gridSnapOn);
  bindToolOption(sdk, bpmn.kind$, 'bpmn', 'kind');
  bindToolOption(sdk, bpmn.validation$, 'bpmn', 'validation');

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
