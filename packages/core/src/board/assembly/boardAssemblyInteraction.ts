import { HistoryService } from '../../platform/history/historyService';
import { isTreeWidgetType } from '../../types';
import { SelectorService } from '../../platform/selector/selectorService';
import { SelectorDblClick } from '../../platform/selector/selectorDblClick';
import { RectEditorService } from '../../platform/rectEditor/rectEditorService';
import { GridSnapService } from '../../platform/viewport/gridSnapService';
import { RefLineService } from '../../platform/refLine/refLineService';
import { LayerService } from '../../platform/layer/layerService';
import { GroupService } from '../../platform/selector/groupService';
import { ShapeService } from '../../widgets/shape/shapeService';
import { SymbolService } from '../../widgets/symbol/symbolService';
import { FrameService } from '../../widgets/frame/frameService';
import { CompartmentService } from '../../widgets/compartment/compartmentService';
import { TextService } from '../../widgets/text/textService';
import { EditingService } from '../../platform/textEngine/editingService';
import { LineService } from '../../widgets/line/lineService';
import { rewirePortsAfterResize } from '../../widgets/line/anchor/lineAxisResize';
import { CullingService } from '../../platform/spatial/cullingService';
import { EdgeAutoScrollService } from '../../platform/viewport/edgeAutoScrollService';
import { isWidgetLocked, LOCKED_HINT_CODE } from '../../platform/selector/lockOps';
import { HoverController } from '../../platform/hover/hoverController';
import { delegatedAnchorHostsOf, resolveAnchorFollowHosts } from '../../traits/anchorDelegateTrait';
import { isAxisMessage, isConnector } from '../../traits/connectorTrait';
import type { BoardSDK } from '../boardSdk';
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardOutputs } from '../api/boardStreams';
import type { ICoreServices } from './boardAssemblyCore';

/** 阶段 9 装配产出的非空交互服务包（供工具装配阶段强类型消费，避免 sdk.xxx! 断言） */
export interface IInteractionServices {
  readonly culling: CullingService;
  readonly history: HistoryService;
  readonly refLine: RefLineService;
  readonly gridSnap: GridSnapService;
  readonly edgeScroll: EdgeAutoScrollService;
  readonly selector: SelectorService;
  readonly group: GroupService;
  readonly shapeService: ShapeService;
  readonly symbolService: SymbolService;
  readonly rectEditor: RectEditorService;
  readonly layer: LayerService;
  readonly editingService: EditingService;
  readonly hover: HoverController;
  readonly frame: FrameService;
  readonly compartment: CompartmentService;
  readonly textService: TextService;
  readonly selectorDblClick: SelectorDblClick;
  readonly lineService: LineService;
}

/** 手势预览汇聚接线（导出供单测直测三路来源；不进包入口/公开面） */
export function wireGestureMoveStreams({
  outputs,
  selector,
  rectEditor,
  lineService,
}: {
  outputs: Pick<BoardOutputs, 'notifyGestureMove'>;
  selector: Pick<SelectorService, 'dragMove$'>;
  rectEditor: Pick<RectEditorService, 'resizeMove$' | 'isRotating' | 'onRotatePreview'>;
  lineService: Pick<LineService, 'previewFollow' | 'followQuickDots'> | null;
}): () => void {
  // 拖拽继续走原 selector.dragMove$；缩放松手/旋转只汇入 outputs，不回灌 selector（RectEditor 订阅它用于自身跟随）
  const dragSub = selector.dragMove$.subscribe(() => outputs.notifyGestureMove());
  const resizeSub = rectEditor.resizeMove$.subscribe(() => outputs.notifyGestureMove());
  rectEditor.onRotatePreview = () => {
    lineService?.previewFollow();
    lineService?.followQuickDots();
    if (rectEditor.isRotating) outputs.notifyGestureMove();
  };
  return () => {
    dragSub.unsubscribe();
    resizeSub.unsubscribe();
  };
}

/**
 * 装配阶段 9：交互服务（docs/01-architecture/conventions.md 顺序契约步骤 9）。
 * culling 先于恢复事件消费；lineService.initialize 后接 resizeMove$ 订阅——顺序不可重排。
 */
export function assembleInteraction(
  sdk: BoardSDK,
  core: ICoreServices,
  config: IBoardConfig,
): IInteractionServices {
  const { engine, viewport, vmEngine, spatial } = core;

  // 视口 culling（docs/03-render-and-interaction/performance.md）：vpBounds/数据/创建变化 → renderable 翻转
  // （装配晚于 IndexedDB 恢复，initialize 内立即全量一次）；预览 id 闭包晚绑定
  // selector（构造顺序 culling 先于 selector，首帧取空、不改变初始行为）
  const culling = sdk.scope.own(
    new CullingService(
      viewport,
      vmEngine,
      spatial,
      [sdk.widgetsChanged$, vmEngine.onVmCreated$],
      () => sdk.selector?.previewIds ?? [],
    ),
  );
  sdk.culling = culling;
  culling.initialize();
  // 已删件出册：culled 集合死 id 清理；删除也是文档集合变化，统一驱动 widgetsChanged$
  sdk.scope.add(
    engine.onModelRemoved$.subscribe((ids) => culling.forget(ids)),
    engine.onModelRemoved$.subscribe(() => sdk.widgetsChanged$.next()),
  );

  const history = sdk.scope.own(new HistoryService(engine));
  sdk.history = history;
  history.initialize();

  // refLine 与 selector 相互依赖，通过闭包延迟读取解环
  const refLine = sdk.scope.own(
    new RefLineService(viewport, vmEngine, () => sdk.selector!, engine),
  );
  sdk.refLine = refLine;

  // 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好——会话态 +
  // localStorage；浏览器环境直连 localStorage（SSR/测试注入 null 走缺省关）
  const gridSnap = sdk.scope.own(
    new GridSnapService(typeof localStorage !== 'undefined' ? localStorage : null),
  );
  sdk.gridSnap = gridSnap;
  if (typeof localStorage !== 'undefined') {
    sdk.scope.add(gridSnap.gridSnap$.subscribe(() => gridSnap.persist(localStorage)));
  }

  // 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md）：先于 selector 构造
  const edgeScroll = new EdgeAutoScrollService(viewport);
  sdk.edgeScroll = edgeScroll;

  const selector = sdk.scope.own(
    new SelectorService(
      viewport,
      vmEngine,
      engine,
      history,
      () => refLine,
      () => sdk.group!,
      edgeScroll,
      // 容器归属惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）：frame 在下方构造，
      // cascade（容器 ∪ 激活条随行）在工具装配阶段合成——未合成时回落 frame
      () => sdk.cascade ?? sdk.frame,
    ),
  );
  // 滚屏 rAF 须先于其上报方 selector 停止：晚于 selector 登记以保证 LIFO 先释放 edgeScroll
  sdk.scope.own(edgeScroll);
  sdk.selector = selector;

  // 编组（docs/03-render-and-interaction/selection-and-transform.md）：选择聚合层服务
  const group = sdk.scope.own(new GroupService(engine, vmEngine, selector, history));
  sdk.group = group;
  refLine.initialize();
  selector.initialize();

  const shapeService = sdk.scope.own(new ShapeService(viewport, engine, history, selector));
  sdk.shapeService = shapeService;
  shapeService.initialize();
  // 工具默认参数聚合流（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节）
  sdk.scope.add(
    shapeService.defaultShapeType$.subscribe((v) => sdk.syncToolOption('shape', 'type', v)),
  );

  // 符号工具（docs/04-widgets-and-diagrams/symbols-and-network.md）：同基类 DragCreateTrait
  const symbolService = sdk.scope.own(new SymbolService(viewport, engine, history, selector));
  sdk.symbolService = symbolService;
  symbolService.initialize();
  sdk.scope.add(
    symbolService.defaultSymbol$.subscribe((v) => sdk.syncToolOption('symbol', 'kind', v)),
  );

  const rectEditor = sdk.scope.own(
    new RectEditorService(viewport, vmEngine, selector, engine, history, refLine),
  );
  sdk.rectEditor = rectEditor;
  rectEditor.initialize();
  // 锁定/解锁/undo 不改变选区：widgetsChanged$ 驱动手柄与旋转热区实时重算。
  sdk.scope.add(
    sdk.widgetsChanged$.subscribe(() => {
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
    }),
  );

  const layer = sdk.scope.own(
    new LayerService(
      engine,
      vmEngine,
      selector,
      history,
      // 容器钳制惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）：frame 后构造
      () => sdk.cascade ?? sdk.frame,
    ),
  );
  sdk.layer = layer;

  // 统一编辑会话（docs/03-render-and-interaction/text-and-editing.md）
  const editingService = sdk.scope.own(new EditingService(viewport, engine, selector, history));
  sdk.editingService = editingService;
  editingService.initialize({ editable: config.editable !== false });
  // 编辑会话进入/退出：停滚屏并即时收起或恢复选框/旋转/快捷连接点装饰
  sdk.scope.add(
    editingService.session$.subscribe(() => {
      edgeScroll.stop();
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
    }),
  );

  // 悬停轮廓（未选中图元，docs/03-render-and-interaction/selection-and-transform.md）：挂在 optionLayer 最低层
  const hover = sdk.scope.own(
    new HoverController({
      viewport,
      vmEngine,
      selector,
      editingService,
      isViewportPanning: () => viewport.isPanning,
      isInteractionBusy: () => rectEditor.isResizing,
      isLocked: (id) => isWidgetLocked(engine, id),
    }),
  );
  sdk.hover = hover;
  hover.initialize();

  // 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：editingService 之后
  const frame = sdk.scope.own(
    new FrameService(viewport, engine, vmEngine, selector, history, editingService),
  );
  sdk.frame = frame;
  frame.initialize();

  // 分栏控件（docs/04-widgets-and-diagrams/uml-class-and-er.md）：逐栏 plain 会话，editingService 之后构造
  const compartment = sdk.scope.own(
    new CompartmentService(viewport, engine, vmEngine, history, editingService),
  );
  sdk.compartment = compartment;

  const textService = sdk.scope.own(
    new TextService(viewport, engine, vmEngine, selector, history, editingService),
  );
  sdk.textService = textService;
  textService.initialize();

  const selectorDblClick = sdk.scope.own(
    new SelectorDblClick(viewport, vmEngine, selector, rectEditor, editingService, textService),
  );
  sdk.selectorDblClick = selectorDblClick;
  sdk.scope.add(
    textService.defaultFontSize$.subscribe((v) =>
      sdk.syncToolOption('text', 'fontSize', String(v)),
    ),
  );

  const emitToolHint = (message: string): void =>
    sdk.syncToolOption('_hint', 'payload', JSON.stringify({ text: message, at: Date.now() }));
  selector.onLockedHint = emitToolHint;
  textService.onLockedHint = emitToolHint;
  // 单击已选中：TEXT/STICKY/SHAPE 不再进编辑（双击/Enter 入口见 selectorDblClick + keyboard）；
  // 保留 SYMBOL 与容器/分栏/生命线/树族既有激活语义。LINE 不走单击激活。
  selector.onActivate = (id, type, world) => {
    if (isWidgetLocked(engine, id)) {
      emitToolHint(LOCKED_HINT_CODE);
      return;
    }
    if (type === 'SYMBOL') textService.enterEdit(id);
    else if (type === 'FRAME') frame.enterTitleEdit(id, world);
    else if (type === 'COMPARTMENT' && world) compartment.enterEditAt(id, world);
    else if (type === 'LIFELINE' && world) sdk.lifeline?.enterLabelEdit(id, world);
    else if (isTreeWidgetType(type) && world) sdk.treeService?.enterNodeEditAt(id, world);
  };

  const lineService = sdk.scope.own(
    new LineService(viewport, engine, vmEngine, selector, history, editingService),
  );
  sdk.lineService = lineService;
  // 任一图元编辑中：两个选区装饰服务共用同一探针
  const editingProbe = () => Boolean(editingService.editingWidgetId);
  rectEditor.editingProbe = editingProbe;
  lineService.editingProbe = editingProbe;
  lineService.onToolHint = emitToolHint;
  // 网格吸附探针接线（docs/04-widgets-and-diagrams/flowchart.md：落库量化共用同一开关）
  const gridSnapOn = () => gridSnap.enabled;
  selector.gridSnapOn = gridSnapOn;
  rectEditor.gridSnapOn = gridSnapOn;
  shapeService.bindGridSnap(gridSnapOn);
  symbolService.bindGridSnap(gridSnapOn);
  frame.bindGridSnap(gridSnapOn);
  lineService.gridSnapOn = gridSnapOn;

  sdk.scope.add(
    lineService.defaultLineType$.subscribe((v) => sdk.syncToolOption('line', 'type', v)),
    lineService.defaultStrokeWidth$.subscribe((v) =>
      sdk.syncToolOption('line', 'width', String(v)),
    ),
  );
  lineService.quickAddShapeTypeProbe = () => shapeService.defaultShapeType;
  // 容器内 quick-add（docs/04-widgets-and-diagrams/containers-and-frames.md）：新件继承父容器归属，
  // 超出内容区时同捕获窗撑大父容器
  lineService.quickAddParentProbe = (id) => frame.liveFrameOf(id);
  lineService.quickAddAdoptProbe = (parentId, childId, rect) =>
    frame.adoptQuickAddChild(parentId, childId, rect);

  // 画布内泳道浮层忙态（编辑 / 缩放 / 拖拽中隐藏）+ 手势下探
  frame.laneOverlayBusyProbe = () =>
    Boolean(editingService.editingWidgetId || rectEditor.isResizing || selector.isDragging);
  sdk.scope.add(
    rectEditor.resizeMove$.subscribe(() => frame.refreshLaneOverlay()),
    editingService.session$.subscribe(() => frame.refreshLaneOverlay()),
  );

  // 连线手势下探（端点手柄抓取）+ 泳道浮层手势（按钮 / 分隔线拖拽）；浮层命中优先
  selector.lineGestureHook = (world) =>
    frame.handleLaneGestureDown(world) || lineService.handleGestureDown(world);

  // 拖拽松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）
  selector.onDragCommitted = (ids, dx, dy) => {
    // 智能等距记忆必须在零位移早退之前判定（拖回原位的非副本拖拽也要重置）
    sdk.duplicate?.onDragCommitted(ids, dx, dy);
    if (dx === 0 && dy === 0) return;
    for (const id of ids) {
      const vm = vmEngine.getVmById(id);
      if (!vm) continue;
      if (isConnector(vm)) {
        if (isAxisMessage(vm)) lineService.refreshLine(id);
        continue;
      }
      for (const host of resolveAnchorFollowHosts(vm)) {
        const hostVm = host === id ? vm : vmEngine.getVmById(host);
        if (hostVm) lineService.reattach(host, hostVm.getHostGeom());
      }
    }
  };

  // 缩放松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）
  rectEditor.onResizeCommitted = (id, next, start) => {
    sdk.duplicate?.reset();
    const vm = vmEngine.getVmById(id);
    const rotation = vm?.getRotation() ?? 0;
    // 加长保高度（docs/04-widgets-and-diagrams/sequence-diagram.md）：轴宿主缩放后先重写锚定端端口，再重路由
    rewirePortsAfterResize(
      id,
      { rect: start, rotation },
      { rect: next, rotation },
      { engine, vmEngine },
    );
    lineService.reattach(id, { rect: next, rotation });
    for (const host of delegatedAnchorHostsOf(vm)) {
      if (host === id) continue;
      const hostVm = vmEngine.getVmById(host);
      if (hostVm) lineService.reattach(host, hostVm.getHostGeom());
    }
  };

  // 旋转手势（docs/03-render-and-interaction/selection-and-transform.md）：拖拽中锚定线实时跟随；松手急切重路由
  sdk.scope.add(
    wireGestureMoveStreams({
      outputs: sdk.outputs,
      selector,
      rectEditor,
      lineService,
    }),
  );
  rectEditor.onRotateCommitted = (id, theta) => {
    sdk.duplicate?.reset();
    const vm = vmEngine.getVmById(id);
    if (!vm) return;
    // θ 用手势参数而非 vm.getRotation()——state 投影是微任务合批，transact 内同步读是旧值
    lineService.reattach(id, { rect: vm.getLocalRect(), rotation: theta });
  };
  lineService.busyProbe = () => Boolean(rectEditor.isResizing || rectEditor.isRotating);
  lineService.initialize();

  // 缩放手势期间四向连接点跟随与锚定线实时跟随
  sdk.scope.add(
    rectEditor.resizeMove$.subscribe(() => {
      lineService.followQuickDots();
      if (selector.selected$.value.length >= 1) lineService.previewFollow();
    }),
  );

  return {
    culling,
    history,
    refLine,
    gridSnap,
    edgeScroll,
    selector,
    group,
    shapeService,
    symbolService,
    rectEditor,
    layer,
    editingService,
    hover,
    frame,
    compartment,
    textService,
    selectorDblClick,
    lineService,
  };
}
