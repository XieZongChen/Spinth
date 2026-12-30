import type { Observable } from 'rxjs';
import { HistoryService } from '../../platform/history/historyService';
import { SelectorService } from '../../platform/selector/selectorService';
import { EditRouterService } from '../../platform/interaction/editRouterService';
import { GestureArbiterService } from '../../platform/interaction/gestureArbiterService';
import { InteractionStateService } from '../../platform/interaction/interactionStateService';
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
import { isWidgetLocked } from '../../platform/selector/lockOps';
import { HoverController } from '../../platform/hover/hoverController';
import { delegatedAnchorHostsOf, resolveAnchorFollowHosts } from '../../traits/anchorDelegateTrait';
import { isAxisMessage, isConnector } from '../../traits/connectorTrait';
import type { BoardSDK } from '../boardSdk';
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardOutputs } from '../api/boardStreams';
import { ownService, type ICoreServices } from './boardAssemblyCore';

/** 阶段 9 装配产出的非空交互服务包（供工具装配阶段强类型消费，避免 sdk.xxx! 断言） */
export interface IInteractionServices {
  readonly history: HistoryService;
  readonly gridSnap: GridSnapService;
  readonly gestureArbiter: GestureArbiterService;
  readonly selector: SelectorService;
  readonly interactionState: InteractionStateService;
  readonly symbolService: SymbolService;
  readonly rectEditor: RectEditorService;
  readonly editingService: EditingService;
  readonly frame: FrameService;
  readonly compartment: CompartmentService;
  readonly textService: TextService;
  readonly editRouter: EditRouterService;
  readonly lineService: LineService;
  readonly emitToolHint: (message: string) => void;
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
  rectEditor: Pick<RectEditorService, 'resizeMove$' | 'isRotating' | 'rotatePreview$'>;
  lineService: Pick<LineService, 'previewFollow' | 'followQuickDots'> | null;
}): () => void {
  // 拖拽继续走原 selector.dragMove$；缩放松手/旋转只汇入 outputs，不回灌 selector（RectEditor 订阅它用于自身跟随）
  const dragSub = selector.dragMove$.subscribe(() => outputs.notifyGestureMove());
  const resizeSub = rectEditor.resizeMove$.subscribe(() => outputs.notifyGestureMove());
  const rotatePreviewSub = rectEditor.rotatePreview$.subscribe(() => {
    lineService?.previewFollow();
    lineService?.followQuickDots();
    if (rectEditor.isRotating) outputs.notifyGestureMove();
  });
  return () => {
    dragSub.unsubscribe();
    resizeSub.unsubscribe();
    rotatePreviewSub.unsubscribe();
  };
}

/** 工具默认参数流绑定助手（供交互与工具装配阶段复用） */
export function bindToolOption(
  sdk: BoardSDK,
  stream: Observable<string | number>,
  tool: string,
  key: string,
): void {
  sdk.scope.add(stream.subscribe((v) => sdk.syncToolOption(tool, key, String(v))));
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
  const culling = ownService(
    sdk,
    'culling',
    new CullingService(
      viewport,
      vmEngine,
      spatial,
      [sdk.widgetsChanged$, vmEngine.onVmCreated$],
      () => sdk.selector?.previewIds ?? [],
    ),
  );
  culling.initialize();
  // 已删件出册：culled 集合死 id 清理；删除也是文档集合变化，统一驱动 widgetsChanged$
  sdk.scope.add(
    engine.onModelRemoved$.subscribe((ids) => culling.forget(ids)),
    engine.onModelRemoved$.subscribe(() => sdk.widgetsChanged$.next()),
  );

  const history = ownService(sdk, 'history', new HistoryService(engine));
  history.initialize();

  // refLine 与 selector 相互依赖，通过闭包延迟读取解环
  const refLine = ownService(
    sdk,
    'refLine',
    new RefLineService(viewport, vmEngine, () => sdk.selector!, engine),
  );

  // 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好——会话态 +
  // localStorage；浏览器环境直连 localStorage（SSR/测试注入 null 走缺省关）
  const gridSnap = ownService(
    sdk,
    'gridSnap',
    new GridSnapService(typeof localStorage !== 'undefined' ? localStorage : null),
  );
  if (typeof localStorage !== 'undefined') {
    sdk.scope.add(gridSnap.gridSnap$.subscribe(() => gridSnap.persist(localStorage)));
  }

  // 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md）：先于 selector 构造
  const edgeScroll = new EdgeAutoScrollService(viewport);
  sdk.edgeScroll = edgeScroll;

  const gridSnapOn = () => gridSnap.enabled;
  const gestureArbiter = ownService(sdk, 'gestureArbiter', new GestureArbiterService());

  const selector = ownService(
    sdk,
    'selector',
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
      { gestureArbiter, gridSnapOn },
    ),
  );
  // 滚屏 rAF 须先于其上报方 selector 停止：晚于 selector 登记以保证 LIFO 先释放 edgeScroll
  sdk.scope.own(edgeScroll);

  // 编组（docs/03-render-and-interaction/selection-and-transform.md）：选择聚合层服务
  ownService(sdk, 'group', new GroupService(engine, vmEngine, selector, history));
  refLine.initialize();
  selector.initialize();

  const interactionState = ownService(sdk, 'interactionState', new InteractionStateService());

  const rectEditor = ownService(
    sdk,
    'rectEditor',
    new RectEditorService(viewport, vmEngine, selector, engine, history, refLine, {
      interaction: interactionState,
      gridSnapOn,
    }),
  );
  rectEditor.initialize();
  // 锁定/解锁/undo 不改变选区：widgetsChanged$ 驱动手柄与旋转热区实时重算。
  sdk.scope.add(
    sdk.widgetsChanged$.subscribe(() => {
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
    }),
  );

  ownService(
    sdk,
    'layer',
    new LayerService(
      engine,
      vmEngine,
      selector,
      history,
      // 容器钳制惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）：frame 后构造
      () => sdk.cascade ?? sdk.frame,
    ),
  );

  // 统一编辑会话（docs/03-render-and-interaction/text-and-editing.md）
  const editingService = ownService(
    sdk,
    'editingService',
    new EditingService(viewport, engine, selector, history),
  );
  editingService.initialize({ editable: config.editable !== false });
  interactionState.bind({ selector, rectEditor, editingService });
  // 编辑会话进入/退出：停滚屏并即时收起或恢复选框/旋转/快捷连接点装饰
  sdk.scope.add(
    editingService.session$.subscribe(() => {
      edgeScroll.stop();
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
    }),
  );

  // 悬停轮廓（未选中图元，docs/03-render-and-interaction/selection-and-transform.md）：挂在 optionLayer 最低层
  const hover = ownService(
    sdk,
    'hover',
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
  hover.initialize();

  const emitToolHint = (message: string): void =>
    sdk.syncToolOption('_hint', 'payload', JSON.stringify({ text: message, at: Date.now() }));

  // 统一编辑入口路由（双击 / 选中态激活 / Enter 三通道；各控件服务自行注册）
  const editRouter = ownService(
    sdk,
    'editRouter',
    new EditRouterService(viewport, engine, vmEngine, selector, rectEditor, editingService),
  );

  // 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：editingService 之后
  const frame = ownService(
    sdk,
    'frame',
    new FrameService(viewport, engine, vmEngine, selector, history, editingService, editRouter, {
      gestureArbiter,
      interaction: interactionState,
    }),
  );
  frame.initialize();

  // 分栏控件（docs/04-widgets-and-diagrams/uml-class-and-er.md）：逐栏 plain 会话，editingService 之后构造
  const compartment = ownService(
    sdk,
    'compartment',
    new CompartmentService(viewport, engine, vmEngine, history, editingService, editRouter),
  );

  const textService = ownService(
    sdk,
    'textService',
    new TextService(viewport, engine, vmEngine, selector, history, editingService, editRouter),
  );
  textService.initialize();
  bindToolOption(sdk, textService.defaultFontSize$, 'text', 'fontSize');

  const enterTextEdit = (id: string): void => textService.enterEdit(id);

  const shapeService = ownService(
    sdk,
    'shapeService',
    new ShapeService(viewport, engine, history, selector, editRouter, enterTextEdit),
  );
  shapeService.initialize();
  bindToolOption(sdk, shapeService.defaultShapeType$, 'shape', 'type');

  // 符号工具（docs/04-widgets-and-diagrams/symbols-and-network.md）：同基类 DragCreateTrait
  const symbolService = ownService(
    sdk,
    'symbolService',
    new SymbolService(viewport, engine, history, selector, editRouter, enterTextEdit),
  );
  symbolService.initialize();
  bindToolOption(sdk, symbolService.defaultSymbol$, 'symbol', 'kind');

  const lineService = ownService(
    sdk,
    'lineService',
    new LineService(viewport, engine, vmEngine, selector, history, editingService, {
      gestureArbiter,
      interaction: interactionState,
      gridSnapOn,
      quickAdd: {
        defaultShapeType: () => shapeService.defaultShapeType,
        parentOf: (id) => frame.liveFrameOf(id),
        adopt: (parentId, childId, rect) => frame.adoptQuickAddChild(parentId, childId, rect),
      },
    }),
  );
  for (const s of [editRouter.hint$, selector.hint$, textService.hint$, lineService.hint$]) {
    sdk.scope.add(s.subscribe(emitToolHint));
  }
  for (const t of [shapeService, symbolService, frame]) t.bindGridSnap(gridSnapOn);

  bindToolOption(sdk, lineService.defaultLineType$, 'line', 'type');
  bindToolOption(sdk, lineService.defaultStrokeWidth$, 'line', 'width');

  // 缩放 / 编辑态变化同步刷新泳道浮层可见性
  const refreshLane = (): void => frame.refreshLaneOverlay();
  sdk.scope.add(
    rectEditor.resizeMove$.subscribe(refreshLane),
    editingService.session$.subscribe(refreshLane),
  );

  // 拖拽松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）
  sdk.scope.add(
    selector.dragCommitted$.subscribe(({ ids, dx, dy }) => {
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
    }),
  );

  // 缩放松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）
  sdk.scope.add(
    rectEditor.resizeCommitted$.subscribe(({ id, next, start }) => {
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
    }),
  );

  // 旋转手势（docs/03-render-and-interaction/selection-and-transform.md）：拖拽中锚定线实时跟随；松手急切重路由
  sdk.scope.add(
    wireGestureMoveStreams({
      outputs: sdk.outputs,
      selector,
      rectEditor,
      lineService,
    }),
    rectEditor.rotateCommitted$.subscribe(({ id, theta }) => {
      sdk.duplicate?.reset();
      const vm = vmEngine.getVmById(id);
      if (!vm) return;
      // θ 用手势参数而非 vm.getRotation()——state 投影是微任务合批，transact 内同步读是旧值
      lineService.reattach(id, { rect: vm.getLocalRect(), rotation: theta });
    }),
  );
  lineService.initialize();

  // 缩放手势期间四向连接点跟随与锚定线实时跟随
  sdk.scope.add(
    rectEditor.resizeMove$.subscribe(() => {
      lineService.followQuickDots();
      if (selector.selected$.value.length >= 1) lineService.previewFollow();
    }),
  );

  return {
    history,
    gridSnap,
    gestureArbiter,
    selector,
    interactionState,
    symbolService,
    rectEditor,
    editingService,
    frame,
    compartment,
    textService,
    editRouter,
    lineService,
    emitToolHint,
  };
}
