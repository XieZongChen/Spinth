import type { IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
  LineType,
  ShapeType,
  SmartFlowResolver,
} from '../../types';
import { LineHoverOverlay, type ILineOverlayHost } from './hover/lineHoverOverlay';
import { LineDrawSession } from './draw/lineDrawSession';
import { LineQuickAdd } from './draw/lineQuickAdd';
import { LineAnchorFollow } from './anchor/lineAnchorFollow';
import { LineEndpointDrag } from './handles/lineEndpointDrag';
import { LineSegTextSlide } from './text/lineSegTextSlide';
import type { ILineDrawPolicy } from './anchor/lineAxisAnchor';
import { hitWidget } from './route/lineHitTest';

/**
 * 连线服务协作者工厂（docs/04-widgets-and-diagrams/sequence-diagram.md 前置重构，给 LineService 腾
 * 行数）：悬停浮层、拉线状态机与四个手势/路由协作者的构造，一处装配。
 *
 * **只构造、不登记**。释放顺序 = 登记序（`Disposable.dispose` 正向遍历），由
 * `LineService.initialize()` 按原顺序一次性 `addDisposable`（lineServiceWiring.test
 * 锁顺序：quickAdd → anchorFollow → endpointDragCtl → segTextSlide）。
 *
 * 只在 `initialize()` 里调用：构造函数不碰依赖（`lineDefaultType.test` 断言）。
 */

export interface ILineCollaborators {
  overlay: LineHoverOverlay;
  drawSession: LineDrawSession;
  quickAdd: LineQuickAdd;
  anchorFollow: LineAnchorFollow;
  endpointDragCtl: LineEndpointDrag;
  segTextSlide: LineSegTextSlide;
}

export function createLineCollaborators(deps: {
  viewport: IViewportService;
  engine: IDataEngineService;
  vmEngine: IVmEngineService;
  selector: ISelectorService;
  history: IHistoryService;
  /** 悬停浮层的宿主回调（忙态 / 编辑态 / 拉线态 / quick-add 决策）——全部惰性求值 */
  overlayHost: ILineOverlayHost;
  getDefaultLineType(): LineType;
  getDefaultStrokeWidth(): number;
  getDefaultShapeType(): ShapeType;
  /** quick-add 归属探针（docs/04-widgets-and-diagrams/containers-and-frames.md；缺省 = 不归属） */
  quickAddParentOf?(srcId: string): string | null;
  adoptQuickAddChild?(parentId: string, childId: string, rect: IRect): void;
  /** 网格吸附开关探针（docs/04-widgets-and-diagrams/flowchart.md 自由线端点；缺省关） */
  gridSnapOn(): boolean;
  /** 拉线策略探针（docs/04-widgets-and-diagrams/sequence-diagram.md；缺省 / undefined = 既有连线路径） */
  getDrawPolicy?(): ILineDrawPolicy | undefined;
  /** 落定重排（拉线 / quick-add / 端点重锚定同源）：settle 事务内调用 = 一步撤销 */
  onSettled(): void;
  /** 受限工具误操作提示（组合根注入） */
  onToolHint?(message: string): void;
  /** 域工具注册的智能流型解析回调（缺省 = 无智能流型覆写） */
  resolveSmartFlow?: SmartFlowResolver;
}): ILineCollaborators {
  const { viewport, engine, vmEngine, selector, history } = deps;
  const overlay = new LineHoverOverlay(viewport, vmEngine, selector, deps.overlayHost);
  const drawSession = new LineDrawSession(viewport, engine, vmEngine, selector, history, {
    overlay,
    getDefaultLineType: () => deps.getDefaultLineType(),
    getDefaultStrokeWidth: () => deps.getDefaultStrokeWidth(),
    // 网格吸附开关探针（docs/04-widgets-and-diagrams/flowchart.md 自由线端点；缺省关）
    gridSnapOn: () => deps.gridSnapOn(),
    getDrawPolicy: () => deps.getDrawPolicy?.(),
    // 落定重排（docs/04-widgets-and-diagrams/flowchart.md）：同边余线让位 + 本线终路由
    // 单源（避障/spread/探针）；settle 事务内调用 = 一步撤销
    onSettled: () => deps.onSettled(),
    onToolHint: deps.onToolHint,
    resolveSmartFlow: (req) => deps.resolveSmartFlow?.(req) ?? null,
  });
  const anchorFollow = new LineAnchorFollow(engine, vmEngine, selector);
  return {
    overlay,
    drawSession,
    // host 组装走 lineQuickAdd 侧工厂（单文件职责）；会话
    // 通道/会话默认值/点击落定重排（与拉线 settle 同源，docs/03-render-and-interaction/connectors-and-routing.md）显式注入
    quickAdd: new LineQuickAdd(viewport, engine, vmEngine, selector, history, drawSession, {
      hideOverlays: () => overlay.hideAll(),
      getDefaultLineType: () => deps.getDefaultLineType(),
      getDefaultStrokeWidth: () => deps.getDefaultStrokeWidth(),
      getDefaultShapeType: () => deps.getDefaultShapeType(),
      quickAddParentOf: (srcId) => deps.quickAddParentOf?.(srcId) ?? null,
      adoptQuickAddChild: (parentId, childId, rect) =>
        deps.adoptQuickAddChild?.(parentId, childId, rect),
      onSettled: () => deps.onSettled(),
      resolveSmartFlow: (req) => deps.resolveSmartFlow?.(req) ?? null,
    }),
    anchorFollow,
    endpointDragCtl: new LineEndpointDrag(viewport, engine, vmEngine, history, overlay, {
      hitTest: (world) => hitWidget(vmEngine, viewport, world),
      // 网格吸附开关探针（docs/04-widgets-and-diagrams/flowchart.md；组合根注入，缺省关）
      gridSnapOn: () => deps.gridSnapOn(),
      // 端点重锚定落定重排（§7.3/§7.5同边自环嵌套档全量重算）
      onSettled: () => deps.onSettled(),
      resolveSmartFlow: (req) => deps.resolveSmartFlow?.(req) ?? null,
    }),
    segTextSlide: new LineSegTextSlide(viewport, engine, vmEngine, history, overlay),
  };
}
