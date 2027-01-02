import { Rectangle } from 'pixi.js';
import { KeyboardService } from '../../platform/keyboard/keyboardService';
import { ClipboardService } from '../../platform/clipboard/clipboardService';
import { BoardStyleBrush } from '../api/boardStyleBrush';
import { allLockedInSelection } from '../../platform/selector/lockOps';
import { DuplicateService } from '../../platform/clipboard/duplicateService';
import { ContextMenuService } from '../../platform/contextMenu/contextMenuService';
import { NetworkService } from '../../platform/collab/networkService';
import { PenService } from '../../widgets/pen/penService';
import { EraserService } from '../../tools/eraser/eraserService';
import { StickyService } from '../../widgets/sticky/stickyService';
import { ImageService } from '../../widgets/image/imageService';
import { TreeService } from '../../widgets/tree/treeService';
import { LifelineService } from '../../widgets/sequence/lifelineService';
import { SequenceService } from '../../widgets/sequence/sequenceService';
import { UmlService } from '../../tools/uml/umlService';
import { BpmnService } from '../../tools/bpmn/bpmnService';
import { composeCascadeLookup } from '../../widgets/sequence/sequenceCascade';
import { countDanglingLines } from '../../widgets/line/linePrune';
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../boardSdk';
import type { ICoreServices } from './boardAssemblyCore';
import { bindToolOptions, type IInteractionServices } from './boardAssemblyInteraction';
import type { IFrameLookup } from '../../types';
import type { AwarenessService } from '../../platform/collab/awarenessService';
import type { AwarenessVm } from '../../platform/collab/awarenessVm';

/** 阶段 10 装配产出的非空工具服务包；协同懒加载字段在异步解析完成后回填 */
export interface IToolServices {
  readonly styleBrush: BoardStyleBrush;
  readonly penService: PenService;
  readonly eraserService: EraserService;
  readonly stickyService: StickyService;
  readonly imageService: ImageService;
  readonly contextMenu: ContextMenuService;
  readonly network: NetworkService;
  readonly keyboard: KeyboardService;
  readonly clipboard: ClipboardService;
  readonly duplicate: DuplicateService;
  readonly treeService: TreeService;
  readonly lifeline: LifelineService;
  readonly sequence: SequenceService;
  readonly cascade: IFrameLookup;
  readonly uml: UmlService;
  readonly bpmn: BpmnService;
  awareness: AwarenessService | null;
  awarenessVm: AwarenessVm | null;
}

/**
 * 装配阶段 10：工具与外围服务（docs/01-architecture/conventions.md 顺序契约步骤 10）。
 * contextMenu 先于 keyboard；tree 先于 awareness；sequence → uml → bpmn 依次包装 drawPolicyProbe。
 */
export function assembleTools(
  sdk: BoardSDK,
  core: ICoreServices,
  ia: IInteractionServices,
  config: IBoardConfig,
): IToolServices {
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
    frameLookup,
    compartment,
    textService,
    editRouter,
    symbolService,
    lineService,
    emitToolHint,
  } = ia;
  const gridSnapOn = () => gridSnap.enabled;

  const styleBrush = new BoardStyleBrush(engine, selector, viewport, history);

  const penService = sdk.scope.own(new PenService(viewport, engine, history));
  const eraserService = sdk.scope.own(new EraserService(viewport, engine, vmEngine, history));
  const stickyService = sdk.scope.own(
    new StickyService(
      { viewport, engine, history, selector },
      { onClickCreatedEdit: (id) => textService.enterEdit(id), editRouter },
    ),
  );
  // 资产层：贴图入库、文档只存 spinth-asset:<hash>；AssetStoreService 已在阶段 1 前置创建
  const imageService = sdk.scope.own(
    new ImageService({ viewport, engine, vmEngine, history, selector }, { assetStore }),
  );
  for (const s of [penService, eraserService, stickyService, imageService]) s.initialize();

  // 剪贴板构造先于右键菜单以支撑 hasClipboard 查询；scope 登记仍保持原顺序（keyboard 之后）
  const clipboard = new ClipboardService(
    { engine, vmEngine, selector, viewport, history },
    {
      frames: frameLookup,
      isEditInputPending: () => editingService.richAttachPending,
    },
  );
  const contextMenu = sdk.scope.own(
    new ContextMenuService(
      { viewport, selector, vmEngine },
      {
        hasClipboard: () => clipboard.hasBuffer,
        modeGuard: () => viewport.cursorMode$.value,
        exitEdit: () => editingService.exitActive(),
        // 断头线计数（docs/04-widgets-and-diagrams/flowchart.md）：右键菜单「清理悬空连线」禁用态
        countDangling: () =>
          countDanglingLines({
            getAllVms: () => vmEngine.getAllVms(),
            getModelById: (id) => engine.getModelById(id),
          }),
        // 「移出容器」可用判定（docs/04-widgets-and-diagrams/containers-and-frames.md）
        canDetachSelection: () => frame.canDetachSelection(),
        isAllLocked: () => allLockedInSelection(engine, selector.selected$.value),
        hasStyleBrush: () => styleBrush.hasStyleBrush,
      },
    ),
  );
  contextMenu.initialize();

  // 物理断网守卫（docs/01-architecture/collaboration-boundary.md）：blockOnOffline 仅协同模式开
  const network = sdk.scope.own(new NetworkService({ blockOnOffline: !!config.wsUrl }));
  network.initialize();

  // 树服务构造先于快捷键绑定以支撑 tree* 命令直读；scope 登记仍在 duplicate 之后
  const treeService = new TreeService(
    { viewport, engine, vmEngine, selector, history },
    { editing: editingService, editRouter },
  );

  // UI 模态浮层快捷键闸门（docs/05-ui-and-platform/typography-and-a11y.md）：右键菜单或宿主浮层任一开着，hotkeys 全静默
  const isUiModalOpen = (): boolean =>
    contextMenu.options$.value.show || (config.isUiModalOpen?.() ?? false);
  const isEditBlocked = (): boolean => network.editBlocked$.value;
  const isEditInputPending = (): boolean => interactionState.isEditInputPending();

  const cmd = sdk.commands;
  const forwardKeys = [
    'zoomIn',
    'zoomOut',
    'zoomToFit',
    'undo',
    'redo',
    'removeSelected',
    'selectAll',
    'bringForward',
    'sendBackward',
    'bringToFront',
    'sendToBack',
    'groupSelection',
    'ungroupSelection',
  ] as const;
  const forwarded = Object.fromEntries(forwardKeys.map((k) => [k, () => cmd[k]()])) as Record<
    (typeof forwardKeys)[number],
    () => void
  >;
  const keyboard = sdk.scope.own(
    new KeyboardService(
      viewport,
      {
        ...forwarded,
        setCursorMode: (mode) => cmd.setCursorMode(mode),
        zoomTo100: () => cmd.setPageScale(1, undefined, true),
        duplicateSelected: () => void cmd.duplicateSelected(),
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
        nudge: (dx, dy, shift) => cmd.nudgeSelected(dx, dy, shift),
        eraserSize: (delta) => eraserService.adjustRadius(delta),
        treeAddChild: () => treeService.addChild(),
        treeAddSibling: () => treeService.addSibling(),
        enterEditSelection: () => editRouter.enterSelected(),
        // 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
        quickAddInDirection: (dir) => {
          if (viewport.cursorMode$.value !== 'cursor') return false;
          if (editingService.editingWidgetId) return false;
          return lineService.quickAddInDirection(dir);
        },
        treeNavigate: (key) => treeService.navigate(key),
        treeToggleCollapse: () => treeService.toggleCollapseFocused(),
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

  sdk.scope.own(clipboard);
  clipboard.initialize();

  // Cmd+D 智能等距复写（docs/03-render-and-interaction/clipboard-and-shortcuts.md）
  const duplicate = sdk.scope.own(
    new DuplicateService(clipboard, selector, editingService, rectEditor),
  );
  duplicate.initialize();

  sdk.scope.own(treeService);
  treeService.initialize();
  // 树控件族子元素交互委托注册（docs/04-widgets-and-diagrams/tree-diagrams.md）
  sdk.scope.own(selector.registerFamilyDelegate('tree', treeService));

  // 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：'sequence' 模式由 SequenceService 唯一注册
  const lifeline = sdk.scope.own(
    new LifelineService(
      { viewport, engine, vmEngine, selector, history },
      { editingService, editRouter },
    ),
  );
  const sequence = sdk.scope.own(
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
    clipboard.pasteImage$.subscribe((blob) => void imageService.pasteImage(blob)),
    clipboard.pastePlainText$.subscribe((text) => textService.pasteText(text)),
    selector.cloneDragCommitted$.subscribe(({ ids, dx, dy }) => {
      const newIds = clipboard.cloneByOffset(ids, dx, dy);
      if (newIds.length > 0) duplicate.recordExternalClone(newIds, dx, dy);
    }),
    // 脑图焦点变化不改 selected$——选区框经此驱动重画到焦点节点
    treeService.focusChanged$.subscribe(() => selector.refreshSelectionFrame()),
    sequence.hint$.subscribe(emitToolHint),
    rectEditor.resizeMove$.subscribe(refreshLifeline),
    editingService.session$.subscribe(refreshLifeline),
  );
  // 级联复合查找（docs/04-widgets-and-diagrams/sequence-diagram.md）：容器钩子 ∪ 激活条随行钩子
  const cascade = composeCascadeLookup(frame, sequence);
  frameLookup.bind(cascade);
  // VM 只读查询（docs/04-widgets-and-diagrams/sequence-diagram.md）：SequenceService 构造后显式单次绑定
  core.sequenceLookup.bind({
    axisOf: (id) => sequence.axisOf(id),
    barsOf: (id) => sequence.barsOf(id),
  });

  // UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：在 sequence 之后构造
  const uml = sdk.scope.own(
    new UmlService(
      { viewport, engine, history, selector },
      { compartment, frame, line: lineService },
    ),
  );
  uml.initialize();

  // BPMN 工具（docs/04-widgets-and-diagrams/bpmn.md）：在 UML 之后构造
  const bpmn = sdk.scope.own(
    new BpmnService(
      { viewport, engine, vmEngine, history, selector },
      { symbolService, frame, line: lineService, widgetsChanged$: sdk.widgetsChanged$ },
    ),
  );
  bpmn.initialize();
  for (const t of [stickyService, lifeline, uml, bpmn]) t.bindGridSnap(gridSnapOn);
  bindToolOptions(sdk, [
    [penService.defaultColor$, 'pen', 'color'],
    [penService.defaultStrokeWidth$, 'pen', 'width'],
    [eraserService.radiusPx$, 'eraser', 'size'],
    [stickyService.defaultColor$, 'sticky', 'color'],
    [sequence.kind$, 'sequence', 'kind'],
    [uml.kind$, 'uml', 'kind'],
    [bpmn.kind$, 'bpmn', 'kind'],
    [bpmn.validation$, 'bpmn', 'validation'],
  ]);

  // awareness（docs/01-architecture/collaboration-boundary.md）：仅协同模式（wsProvider 存在）；本地模式零开销
  const tools: IToolServices = {
    styleBrush,
    penService,
    eraserService,
    stickyService,
    imageService,
    contextMenu,
    network,
    keyboard,
    clipboard,
    duplicate,
    treeService,
    lifeline,
    sequence,
    cascade,
    uml,
    bpmn,
    awareness: null,
    awarenessVm: null,
  };

  const wsProvider = engine.wsProvider;
  if (wsProvider) {
    void Promise.all([
      import('../../platform/collab/awarenessService'),
      import('../../platform/collab/awarenessVm'),
    ])
      .then(([{ AwarenessService }, { AwarenessVm }]) => {
        if (sdk.disposed) return;
        const awareness = sdk.scope.own(
          new AwarenessService(wsProvider.awareness, viewport, selector, config.userName ?? '匿名'),
        );
        const awarenessVm = sdk.scope.own(
          new AwarenessVm(viewport.optionLayer, viewport.renderer!, awareness, viewport, (id) => {
            const vm = vmEngine.getVmById(id);
            const b = vm?.getBounds();
            return b ? new Rectangle(b.x, b.y, b.width, b.height) : null;
          }),
        );
        tools.awareness = awareness;
        tools.awarenessVm = awarenessVm;
        if (sdk.services) {
          sdk.services.awareness = awareness;
          sdk.services.awarenessVm = awarenessVm;
        }
        sdk.scope.add(
          treeService.focusChanged$.subscribe(() => {
            awareness.setMindNodeId(treeService.focusedNodeId);
          }),
        );
      })
      .catch((err) => console.warn('[spinth:awareness] load failed', err));
  }
  return tools;
}
