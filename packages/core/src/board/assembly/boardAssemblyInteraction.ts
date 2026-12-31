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
import { GroupService, createGroupLookup } from '../../platform/selector/groupService';
import { ShapeService } from '../../widgets/shape/shapeService';
import { SymbolService } from '../../widgets/symbol/symbolService';
import { FrameService } from '../../widgets/frame/frameService';
import { CompartmentService } from '../../widgets/compartment/compartmentService';
import { TextService } from '../../widgets/text/textService';
import { EditingService } from '../../platform/textEngine/editingService';
import { LineService } from '../../widgets/line/lineService';
import { LineAnchorFollowService } from '../../widgets/line/anchor/lineAnchorFollowService';
import { CullingService } from '../../platform/spatial/cullingService';
import { EdgeAutoScrollService } from '../../platform/viewport/edgeAutoScrollService';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import { HoverController } from '../../platform/hover/hoverController';
import type { BoardSDK } from '../boardSdk';
import type { IBoardConfig } from '../api/boardConfig';
import { ownService, type ICoreServices } from './boardAssemblyCore';
import { createDeferredFrameLookup, type IDeferredFrameLookup } from './widgetRuntime';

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
  readonly frameLookup: IDeferredFrameLookup;
  readonly compartment: CompartmentService;
  readonly textService: TextService;
  readonly editRouter: EditRouterService;
  readonly lineService: LineService;
  readonly lineAnchorFollow: LineAnchorFollowService;
  readonly emitToolHint: (message: string) => void;
}

/** 工具默认参数流批量绑定助手（供交互与工具装配阶段复用） */
export function bindToolOptions(
  sdk: BoardSDK,
  list: ReadonlyArray<readonly [Observable<string | number>, string, string]>,
): void {
  for (const [stream, tool, key] of list) {
    sdk.scope.add(stream.subscribe((v) => sdk.syncToolOption(tool, key, String(v))));
  }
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
    engine.onModelRemoved$.subscribe((ids) => {
      culling.forget(ids);
      sdk.widgetsChanged$.next();
    }),
  );

  const history = ownService(sdk, 'history', new HistoryService(engine));
  history.initialize();

  const refLine = ownService(sdk, 'refLine', new RefLineService(viewport, vmEngine, engine));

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
  const groupLookup = createGroupLookup(engine, vmEngine);
  const frameLookup = createDeferredFrameLookup();

  const selector = ownService(
    sdk,
    'selector',
    new SelectorService(
      { viewport, vmEngine, engine, history },
      { refLine, groups: groupLookup, frames: frameLookup, edgeScroll, gestureArbiter, gridSnapOn },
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
    new RectEditorService(
      { viewport, vmEngine, selector, engine, history },
      { refLine, interaction: interactionState, gridSnapOn },
    ),
  );
  rectEditor.initialize();
  // 锁定/解锁/undo 不改变选区：widgetsChanged$ 驱动手柄与旋转热区实时重算。
  sdk.scope.add(
    sdk.widgetsChanged$.subscribe(() => {
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
    }),
  );

  ownService(sdk, 'layer', new LayerService(engine, vmEngine, selector, history, frameLookup));

  // 统一编辑会话（docs/03-render-and-interaction/text-and-editing.md）
  const editingService = ownService(
    sdk,
    'editingService',
    new EditingService(viewport, engine, selector, history),
  );
  editingService.initialize({ editable: config.editable !== false });
  interactionState.bind({ selector, rectEditor, editingService });
  // 编辑会话进入/退出：停滚屏并即时收起或恢复选框/旋转/快捷连接点装饰及泳道浮层
  sdk.scope.add(
    editingService.session$.subscribe(() => {
      edgeScroll.stop();
      rectEditor.refreshSelection();
      sdk.lineService?.refreshOverlay();
      sdk.frame?.refreshLaneOverlay();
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
    new EditRouterService({ viewport, engine, vmEngine, selector }, { rectEditor, editingService }),
  );

  // 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：editingService 之后
  const frame = ownService(
    sdk,
    'frame',
    new FrameService(
      { viewport, engine, vmEngine, selector, history },
      { editingService, editRouter, gestureArbiter, interaction: interactionState },
    ),
  );
  frameLookup.bind(frame);

  // 分栏控件（docs/04-widgets-and-diagrams/uml-class-and-er.md）：逐栏 plain 会话，editingService 之后构造
  const compartment = ownService(
    sdk,
    'compartment',
    new CompartmentService(
      { viewport, engine, vmEngine, history },
      { editing: editingService, editRouter },
    ),
  );

  const textService = ownService(
    sdk,
    'textService',
    new TextService(
      { viewport, engine, vmEngine, selector, history },
      { editing: editingService, editRouter },
    ),
  );

  const enterTextEdit = (id: string): void => textService.enterEdit(id);

  const shapeService = ownService(
    sdk,
    'shapeService',
    new ShapeService({ viewport, engine, history, selector }, { editRouter, enterTextEdit }),
  );

  // 符号工具（docs/04-widgets-and-diagrams/symbols-and-network.md）：同基类 DragCreateTrait
  const symbolService = ownService(
    sdk,
    'symbolService',
    new SymbolService({ viewport, engine, history, selector }, { editRouter, enterTextEdit }),
  );
  for (const s of [frame, textService, shapeService, symbolService]) s.initialize();

  const lineAnchorFollow = new LineAnchorFollowService(engine, vmEngine, selector);
  const lineService = ownService(
    sdk,
    'lineService',
    new LineService(
      { viewport, engine, vmEngine, selector, history },
      {
        editing: editingService,
        gestureArbiter,
        interaction: interactionState,
        gridSnapOn,
        anchorFollow: lineAnchorFollow,
        quickAdd: {
          defaultShapeType: () => shapeService.defaultShapeType,
          parentOf: (id) => frame.liveFrameOf(id),
          adopt: (parentId, childId, rect) => frame.adoptQuickAddChild(parentId, childId, rect),
        },
      },
    ),
  );
  lineService.initialize();
  // 晚于 lineService 登记：LIFO 下先停止锚定跟随订阅，再销毁连线服务本身
  ownService(sdk, 'lineAnchorFollow', lineAnchorFollow);
  lineAnchorFollow.initialize({ lineService, rectEditor, outputs: sdk.outputs });

  for (const s of [editRouter.hint$, selector.hint$, textService.hint$, lineService.hint$]) {
    sdk.scope.add(s.subscribe(emitToolHint));
  }
  for (const t of [shapeService, symbolService, frame]) t.bindGridSnap(gridSnapOn);

  bindToolOptions(sdk, [
    [textService.defaultFontSize$, 'text', 'fontSize'],
    [shapeService.defaultShapeType$, 'shape', 'type'],
    [symbolService.defaultSymbol$, 'symbol', 'kind'],
    [lineService.defaultLineType$, 'line', 'type'],
    [lineService.defaultStrokeWidth$, 'line', 'width'],
  ]);

  // 缩放态变化同步刷新泳道浮层可见性
  sdk.scope.add(rectEditor.resizeMove$.subscribe(() => frame.refreshLaneOverlay()));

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
    frameLookup,
    compartment,
    textService,
    editRouter,
    lineService,
    lineAnchorFollow,
    emitToolHint,
  };
}
