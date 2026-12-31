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
import { LineQuickAddService } from './draw/lineQuickAddService';
import { LineAnchorFollowService } from './anchor/lineAnchorFollowService';
import { LineEndpointDragService } from './handles/lineEndpointDragService';
import { LineTextSlideService } from './text/lineTextSlideService';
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
  quickAdd: LineQuickAddService;
  anchorFollow: LineAnchorFollowService;
  endpointDragCtl: LineEndpointDragService;
  segTextSlide: LineTextSlideService;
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
  /** 外部注入的锚定跟随服务（组合根共享唯一实例；缺省时由工厂自建） */
  anchorFollow?: LineAnchorFollowService;
  /** 域工具注册的智能流型解析回调（缺省 = 无智能流型覆写） */
  resolveSmartFlow?: SmartFlowResolver;
}): ILineCollaborators {
  const {
    viewport,
    engine,
    vmEngine,
    selector,
    history,
    getDefaultLineType,
    getDefaultStrokeWidth,
    getDefaultShapeType,
    gridSnapOn,
    onSettled,
    onToolHint,
  } = deps;
  const resolveSmartFlow: SmartFlowResolver = (req) => deps.resolveSmartFlow?.(req) ?? null;
  const overlay = new LineHoverOverlay(viewport, vmEngine, selector, deps.overlayHost);
  const drawSession = new LineDrawSession(
    { viewport, engine, vmEngine, selector, history },
    {
      overlay,
      getDefaultLineType,
      getDefaultStrokeWidth,
      gridSnapOn,
      getDrawPolicy: () => deps.getDrawPolicy?.(),
      onSettled,
      onToolHint,
      resolveSmartFlow,
    },
  );
  const anchorFollow = deps.anchorFollow ?? new LineAnchorFollowService(engine, vmEngine, selector);
  return {
    overlay,
    drawSession,
    quickAdd: new LineQuickAddService(
      { viewport, engine, vmEngine, selector, history },
      {
        session: drawSession,
        hideOverlays: () => overlay.hideAll(),
        getDefaultLineType,
        getDefaultStrokeWidth,
        getDefaultShapeType,
        quickAddParentOf: (srcId) => deps.quickAddParentOf?.(srcId) ?? null,
        adoptQuickAddChild: (parentId, childId, rect) =>
          deps.adoptQuickAddChild?.(parentId, childId, rect),
        onSettled,
        resolveSmartFlow,
      },
    ),
    anchorFollow,
    endpointDragCtl: new LineEndpointDragService(
      { viewport, engine, vmEngine, history },
      {
        overlay,
        host: {
          hitTest: (world) => hitWidget(vmEngine, viewport, world),
          gridSnapOn,
          onSettled,
          resolveSmartFlow,
        },
      },
    ),
    segTextSlide: new LineTextSlideService(viewport, engine, vmEngine, history, overlay),
  };
}
