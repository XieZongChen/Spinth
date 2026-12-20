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
import { ViewportService } from '../../platform/viewport/viewportService';
import { isWidgetLocked, LOCKED_HINT_CODE } from '../../platform/selector/lockOps';
import { HoverController } from '../../platform/selection/hoverController';
import type { BoardSDK } from '../boardSdk';
import type { IBoardConfig } from '../api/boardConfig';
import type { BoardOutputs } from '../api/boardStreams';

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
 * 装配阶段 9：交互服务（docs/01-architecture/conventions.md 顺序契约步骤 9，
 * 原位置 181–299）。culling 先于恢复事件消费；lineService.initialize 后接
 * resizeMove$ 订阅——顺序不可重排。
 */
export function assembleInteraction(sdk: BoardSDK, config: IBoardConfig): void {
  // 交互服务（refLine 与 selector 相互依赖，getter 解环）
  // 视口 culling（docs/03-render-and-interaction/performance.md）：vpBounds/数据/创建变化 → renderable 翻转
  // （装配晚于 IndexedDB 恢复，initialize 内立即全量一次）；预览 id 闭包晚绑定
  // selector（构造顺序 culling 先于 selector，首帧取空、不改变初始行为）
  sdk.culling = new CullingService(
    sdk.viewport!,
    sdk.vmEngine!,
    sdk.spatial!,
    [sdk.widgetsChanged$, sdk.vmEngine!.onVmCreated$],
    () => sdk.selector?.previewIds ?? [],
  );
  sdk.culling.initialize();
  // 已删件出册：culled 集合死 id 清理（BoardSDK 无 Disposable
  // 基类——dispose() 里显式退订）
  sdk.cullingForgetSub = sdk.engine!.onModelRemoved$.subscribe((ids) => sdk.culling?.forget(ids));
  // 删除也是「文档集合变化」（P0 修复）：widgetsChanged$ 此前只在状态更新时
  // 广播——删件后空态引导不回（bridge 的 modelCount 镜像停在旧值）、ActionBar
  // schema 缓存不失效。invalidate 面统统一走本流
  sdk.engine!.onModelRemoved$.subscribe(() => sdk.widgetsChanged$.next());
  sdk.history = new HistoryService(sdk.engine!);
  sdk.history.initialize();
  sdk.refLine = new RefLineService(sdk.viewport!, sdk.vmEngine!, () => sdk.selector!, sdk.engine!);
  // 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md，docs/03-render-and-interaction/selection-and-transform.md）：先于 selector
  // 构造（selector 上报指针位置与起停，服务独占 rAF 与热区数学）
  // 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好——会话态 +
  // localStorage；浏览器环境直连 localStorage（SSR/测试注入 null 走缺省关）
  sdk.gridSnap = new GridSnapService(typeof localStorage !== 'undefined' ? localStorage : null);
  if (typeof localStorage !== 'undefined') {
    // 订阅句柄存字段（disposeBoard 退订——销毁序列唯一真源，boardTeardown）
    sdk.gridSnapPersistSub = sdk.gridSnap.gridSnap$.subscribe(() =>
      sdk.gridSnap?.persist(localStorage),
    );
  }
  sdk.edgeScroll = new EdgeAutoScrollService(sdk.viewport!);
  const selector = new SelectorService(
    sdk.viewport!,
    sdk.vmEngine!,
    sdk.engine!,
    sdk.history!,
    () => sdk.refLine!,
    () => sdk.group!,
    sdk.edgeScroll,
    // 容器归属惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md，getGroups 同款）：sdk.frame
    // 在下方 editingService 之后才构造，调用时已就绪；sdk.cascade（容器 ∪ 激活条
    // 随行，docs/04-widgets-and-diagrams/sequence-diagram.md）在工具装配阶段才合成——未合成时回落 frame
    () => sdk.cascade ?? sdk.frame,
  );
  sdk.selector = selector;
  // 编组（docs/03-render-and-interaction/selection-and-transform.md）：选择聚合层服务——点击扩展/框选口径/建组解组命令
  sdk.group = new GroupService(sdk.engine!, sdk.vmEngine!, sdk.selector!, sdk.history!);
  sdk.refLine.initialize();
  sdk.selector.initialize();
  sdk.shapeService = new ShapeService(sdk.viewport!, sdk.engine!, sdk.history!, sdk.selector!);
  sdk.shapeService.initialize();
  // 工具默认参数聚合流（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节）：各 service 流 → 单表
  // （react 单字段镜像 + Toolbar 按 mode 查表——避免 per-tool ×N 样板）
  sdk.shapeService.defaultShapeType$.subscribe((v) => sdk.syncToolOption('shape', 'type', v));
  // 符号工具（docs/04-widgets-and-diagrams/symbols-and-network.md）：同基类 DragCreateServiceBase，
  // 顺序在 selector 之后（与 shapeService 同段）；种类记忆走同一聚合表
  sdk.symbolService = new SymbolService(sdk.viewport!, sdk.engine!, sdk.history!, sdk.selector!);
  sdk.symbolService.initialize();
  sdk.symbolService.defaultSymbol$.subscribe((v) => sdk.syncToolOption('symbol', 'kind', v));
  const rectEditor = new RectEditorService(
    sdk.viewport!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.engine!,
    sdk.history!,
    sdk.refLine!,
  );
  sdk.rectEditor = rectEditor;
  rectEditor.initialize();
  // 锁定/解锁/undo 不改变选区：widgetsChanged$ 驱动手柄与旋转热区实时重算。
  sdk.widgetsChanged$.subscribe(() => {
    sdk.rectEditor?.refreshSelection();
    sdk.lineService?.refreshOverlay();
  });
  sdk.layer = new LayerService(
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    // 容器钳制惰性解环（docs/04-widgets-and-diagrams/containers-and-frames.md）：sdk.frame 后构造
    () => sdk.cascade ?? sdk.frame,
  );
  // 统一编辑会话（docs/03-render-and-interaction/text-and-editing.md：TEXT/STICKY 先接入；LINE、mind）
  sdk.editingService = new EditingService(sdk.viewport!, sdk.engine!, sdk.selector!, sdk.history!);
  // 内核预取订阅（选区 / 工具变化幂等预取，docs/03-render-and-interaction/text-and-editing.md）；只读标签不订阅
  sdk.editingService.initialize({ editable: config.editable !== false });
  // 编辑会话闸门（docs/03-render-and-interaction/selection-and-transform.md S7）：进会话即停滚屏（订阅随服务
  // 生命周期，同下方 toolOption/resizeMove 订阅先例）
  // 文本编辑会话进入/退出：即时收起或恢复选框/旋转/快捷连接点装饰
  sdk.editingService.session$.subscribe(() => {
    sdk.edgeScroll?.stop();
    sdk.rectEditor?.refreshSelection();
    sdk.lineService?.refreshOverlay();
  });
  // 悬停轮廓（未选中图元，docs/03-render-and-interaction/selection-and-transform.md）：挂在 optionLayer 最低层，
  // 只读指针观察流；构造晚于 selector/editingService，早于任何用户操作
  sdk.hover = new HoverController({
    viewport: sdk.viewport!,
    vmEngine: sdk.vmEngine!,
    selector: sdk.selector!,
    editingService: sdk.editingService!,
    isViewportPanning: () => (sdk.viewport as ViewportService).isPanning,
    isInteractionBusy: () => !!sdk.rectEditor?.isResizing,
    isLocked: (id) => isWidgetLocked(sdk.engine, id),
  });
  sdk.hover.initialize();
  // 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：editingService 之后
  // （标题 plain 内核）；onModelCreated$ 订阅建在 initialize——晚于
  // engine.initialize（恢复的存量件不触发创建即归属，§4.2 注）
  sdk.frame = new FrameService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    sdk.editingService!,
  );
  sdk.frame.initialize();
  // 分栏控件（docs/04-widgets-and-diagrams/uml-class-and-er.md）：逐栏 plain 会话，editingService 之后构造
  sdk.compartment = new CompartmentService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.history!,
    sdk.editingService!,
  );
  sdk.textService = new TextService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    sdk.editingService!,
  );
  sdk.textService.initialize();
  sdk.selectorDblClick = new SelectorDblClick(
    sdk.viewport!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.rectEditor!,
    sdk.editingService!,
    sdk.textService,
  );
  sdk.textService.defaultFontSize$.subscribe((v) =>
    sdk.syncToolOption('text', 'fontSize', String(v)),
  );
  const emitToolHint = (message: string): void =>
    sdk.syncToolOption('_hint', 'payload', JSON.stringify({ text: message, at: Date.now() }));
  sdk.selector.onLockedHint = emitToolHint;
  sdk.textService.onLockedHint = emitToolHint;
  // 单击已选中：TEXT/STICKY/SHAPE 不再进编辑（双击/Enter 入口见
  // selectorDblClick + keyboard）；保留 SYMBOL 与容器/分栏/生命线/树族既有激活语义。
  // LINE **不走单击激活**（双击连线才进文字编辑——lineService.onLineDblClick）。
  sdk.selector.onActivate = (id, type, world) => {
    if (isWidgetLocked(sdk.engine, id)) {
      emitToolHint(LOCKED_HINT_CODE);
      return;
    }
    if (type === 'SYMBOL') sdk.textService?.enterEdit(id);
    // 容器：再点一次已选中（点标题带）→ 进标题 plain 编辑
    //（docs/04-widgets-and-diagrams/containers-and-frames.md——不走 TYPES_WHERE('editable') 富文本通道）
    else if (type === 'FRAME') sdk.frame?.enterTitleEdit(id, world);
    // 分栏：再点一次已选中 → 按点击位置命中的标题/栏进 plain 编辑
    else if (type === 'COMPARTMENT' && world) sdk.compartment?.enterEditAt(id, world);
    // 生命线：再点一次已选中（点头框）→ 进标签 plain 编辑（点轴不算，按 world 判）
    else if (type === 'LIFELINE' && world) sdk.lifeline?.enterLabelEdit(id, world);
    // 脑图：再点一次已选中 → 按点击位置命中节点进节点编辑（既有设计同款）
    else if (isTreeWidgetType(type) && world) sdk.treeService?.enterNodeEditAt(id, world);
  };
  sdk.lineService = new LineService(
    sdk.viewport!,
    sdk.engine!,
    sdk.vmEngine!,
    sdk.selector!,
    sdk.history!,
    sdk.editingService!,
  );
  // 任一图元编辑中：两个选区装饰服务共用同一探针
  const editingProbe = () => Boolean(sdk.editingService?.editingWidgetId);
  sdk.rectEditor.editingProbe = editingProbe;
  sdk.lineService.editingProbe = editingProbe;
  sdk.lineService.onToolHint = emitToolHint;
  // 网格吸附探针接线（docs/04-widgets-and-diagrams/flowchart.md：四处落库量化共用同一开关）
  sdk.selector.gridSnapOn = () => sdk.gridSnap?.enabled ?? false;
  sdk.rectEditor.gridSnapOn = () => sdk.gridSnap?.enabled ?? false;
  sdk.shapeService.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.symbolService.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.frame?.bindGridSnap(() => sdk.gridSnap?.enabled ?? false);
  sdk.lineService.gridSnapOn = () => sdk.gridSnap?.enabled ?? false;

  sdk.lineService.defaultLineType$.subscribe((v) => sdk.syncToolOption('line', 'type', v));
  sdk.lineService.defaultStrokeWidth$.subscribe((v) =>
    sdk.syncToolOption('line', 'width', String(v)),
  );
  sdk.lineService.quickAddShapeTypeProbe = () => sdk.shapeService?.defaultShapeType ?? 'round-rect';
  // 容器内 quick-add（docs/04-widgets-and-diagrams/containers-and-frames.md）：新件继承父容器归属，
  // 超出内容区时同捕获窗撑大父容器（FrameService 单层归属 + I3 层级钳制）
  sdk.lineService.quickAddParentProbe = (id) => sdk.frame?.liveFrameOf(id) ?? null;
  sdk.lineService.quickAddAdoptProbe = (parentId, childId, rect) =>
    sdk.frame?.adoptQuickAddChild(parentId, childId, rect);
  // 画布内泳道浮层忙态（编辑 / 缩放 / 拖拽中隐藏）+ 手势下探（先于容器命中；
  // RectEditor 四角/边热区是可交互 PIXI 对象，会先 stopPropagation，天然不冲突）
  if (sdk.frame) {
    sdk.frame.laneOverlayBusyProbe = () =>
      Boolean(
        sdk.editingService?.editingWidgetId ||
        sdk.rectEditor?.isResizing ||
        sdk.selector?.isDragging,
      );
    // 缩放 / 编辑会话进出不一定伴随指针移动：显式通知浮层即时隐显（指针不动也不残留）
    sdk.rectEditor?.resizeMove$.subscribe(() => sdk.frame?.refreshLaneOverlay());
    sdk.editingService?.session$.subscribe(() => sdk.frame?.refreshLaneOverlay());
  }
  // 连线手势下探（端点手柄抓取）+ 泳道浮层手势（按钮 / 分隔线拖拽）；浮层命中优先
  sdk.selector.lineGestureHook = (world) =>
    (sdk.frame?.handleLaneGestureDown(world) ?? false) ||
    (sdk.lineService?.handleGestureDown(world) ?? false);
  // 拖拽松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）：此时 root 仍携带末帧预览位移
  // = 提交后位置，getBounds 直接可用（覆盖 MIND_MAP 宿主——线可锚定整图）；
  // 微任务相（onStateChanged$）的重复 reattach 被 samePoints 同值跳过拦下
  sdk.selector.onDragCommitted = (ids, dx, dy) => {
    // 智能等距记忆必须在零位移早退之前判定（拖回原位的非副本拖拽也要重置）
    sdk.duplicate?.onDragCommitted(ids, dx, dy);
    if (dx === 0 && dy === 0) return;
    for (const id of ids) {
      const vm = sdk.vmEngine?.getVmById(id);
      if (!vm) continue;
      if (vm.type === 'LINE') {
        // 线自身不触发 reattach（防自环）；轴消息平移后按锚点兜底重算
        // （docs/04-widgets-and-diagrams/sequence-diagram.md——纵向挪过激活条的上下沿时端点让位随之变）
        if (vm.isAxisMessage?.()) sdk.lineService?.refreshLine(id);
        continue;
      }
      // 本件移动后要重路由的锚定宿主（docs/04-widgets-and-diagrams/sequence-diagram.md 探针，缺省 = 自身）；
      // 激活条 = 绑定的生命线：条边让位与拖拽同一步撤销。宿主未动，几何取它自己的
      for (const host of vm.anchorFollowHosts?.() ?? [id]) {
        const hostVm = host === id ? vm : sdk.vmEngine?.getVmById(host);
        if (hostVm) sdk.lineService?.reattach(host, hostVm.getHostGeom());
      }
    }
  };
  // 缩放松手的锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）：next = commitResize 落库的
  // 目标矩形，与微任务相 reattach 将算出的 bounds 同源；reattach 对无锚定
  // 线的类型（PEN 等）天然 no-op
  sdk.rectEditor.onResizeCommitted = (id, next, start) => {
    sdk.duplicate?.reset();
    const vm = sdk.vmEngine?.getVmById(id);
    // next = 落库目标局部矩形（rectEditor 语义）；θ 取宿主 state（docs/03-render-and-interaction/selection-and-transform.md）
    const rotation = vm?.getRotation() ?? 0;
    // 加长保高度（docs/04-widgets-and-diagrams/sequence-diagram.md）：轴宿主缩放后先按旧锚点高度重写
    // 锚定端端口，再急刻重路由——同在 stopCapturing 之前，与缩放同一撤销项；
    // 非轴宿主零写入
    rewirePortsAfterResize(
      id,
      { rect: start, rotation },
      { rect: next, rotation },
      { engine: sdk.engine!, vmEngine: sdk.vmEngine! },
    );
    sdk.lineService?.reattach(id, { rect: next, rotation });
    // 探针给出的其他宿主（激活条 → 生命线）：条的纵向范围变了，消息让位随之变
    for (const host of vm?.anchorFollowHosts?.() ?? []) {
      if (host === id) continue;
      const hostVm = sdk.vmEngine?.getVmById(host);
      if (hostVm) sdk.lineService?.reattach(host, hostVm.getHostGeom());
    }
  };
  // 旋转手势（docs/03-render-and-interaction/selection-and-transform.md）：拖拽中锚定线实时跟随（用户拍板 ——
  // previewFollow 对 root.rotation 预览敏感）；松手急切重路由并同撤销项
  sdk.gestureMoveDispose = wireGestureMoveStreams({
    outputs: sdk.outputs,
    selector,
    rectEditor,
    lineService: sdk.lineService,
  });
  sdk.rectEditor.onRotateCommitted = (id, theta) => {
    sdk.duplicate?.reset();
    const vm = sdk.vmEngine?.getVmById(id);
    if (!vm) return;
    // θ 用手势参数而非 vm.getRotation()——state 投影是微任务合批，transact
    // 内同步读是旧值（θ 读 0 → samePoints 跳过线写，真写滑到 stopCapturing
    // 之后的微任务相 → undo 裂项，E2E）；旋转不改 x/y，localRect 可读
    sdk.lineService?.reattach(id, { rect: vm.getLocalRect(), rotation: theta });
  };
  sdk.lineService.busyProbe = () =>
    Boolean(sdk.rectEditor?.isResizing || sdk.rectEditor?.isRotating);
  sdk.lineService.initialize();
  // 缩放手势期间四向连接点跟随（缩放期 onStateChanged$ 不发射——拖拽同款问题）
  sdk.rectEditor.resizeMove$.subscribe(() => {
    sdk.lineService?.followQuickDots();
    // 缩放期锚定线实时跟随（单选与多选一致）：previewFollow 只在内存重算路由，零
    // Yjs 写（docs/03-render-and-interaction/connectors-and-routing.md）；落库仍由
    // onResizeCommitted 在 stopCapturing 前完成，与缩放同一步撤销
    if (sdk.selector!.selected$.value.length >= 1) sdk.lineService?.previewFollow();
  });
}
