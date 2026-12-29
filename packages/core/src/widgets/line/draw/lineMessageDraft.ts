import { genId } from '../../../common/id';
import { getAxisAnchor } from '../../../traits/axisHostTrait';
import type { IDataEngineService, IVmEngineService, LineType } from '../../../types';
import type { IAxisAnchor } from '../../../types/base';
import type { IHostGeom, IPoint } from '../../../common/geometry';
import { routeSelfLoop, type JoinDir } from '../route/lineMath';
import { nodeAnchorPoint } from '../route/lineGeometry';
import {
  axisAnchorWithInset,
  axisPortFor,
  normalizeMessageJoins,
  type ILineDrawPolicy,
} from '../anchor/lineAxisAnchor';
import { selfLoopSpanOf } from '../route/lineSelfLoopSpan';
import { rotatedRectBounds } from '../../../platform/rectEditor/rotateMath';

/**
 * 消息拉线路径（docs/04-widgets-and-diagrams/sequence-diagram.md）：有拉线策略时，
 * LineDrawSession 的终点求解、草稿路由、落定都走这里——通用拉线状态机不认识
 * 「轴」「自消息」。无策略时零参与（既有连线路径逐字节不变）。
 */

/** 消息草稿的事务 origin：Y.UndoManager 只跟踪 origin 为 null 的事务——草稿的创建 /
 *  逐帧移动 / 取消删除都不入撤销栈。落定才以跟踪事务建终线 */
export const LINE_DRAFT_ORIGIN = 'sequence-draft';
/** 自消息的最小纵向间距（§4.6）：routeSelfLoop 对 <8 的重合锚点会撑成 80 的环 */
const SELF_MESSAGE_MIN_GAP = 8;
/** 自由线（分隔线）的最短落库长度：不足即「未拖出」，落定取消——与无策略路径
 *  settleDefault 的同值判定一致（单击不留意出一条零长线） */
const FREE_LINE_MIN_LENGTH = 4;

/** 起点锚定（按下时定格）；port = 起点端口（轴宿主才有） */
export interface IStartAnchor {
  nodeId: string | null;
  join: JoinDir | null;
  point: IPoint;
  port?: number;
}

/** 消息落定读写的草稿字段（终线 = 草稿全量字段 + 重写项） */
export interface IMessageDraft {
  points: Array<[number, number]>;
  startNodeId: string | null;
  endNodeId: string | null;
  startJoin: JoinDir | null;
  lineType: LineType;
}

/** 落定收尾（宿主 LineDrawSession 的回调面） */
export interface IMessageSettleSink {
  onSettled(): void;
  stopCapturing(): void;
  select(id: string): void;
}

export class LineMessageDraft {
  constructor(
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly sink: IMessageSettleSink,
  ) {}

  /** 落在轴宿主上的终点（§4.4 第 2 步）：跨轴消息钳到起点高度、自消息取指针高度
   *  （钳到轴段内）；join 取朝向起点的一侧（箭头让位方向随 join），端口 = 轴上比例。
   *  点位经宿主锚点单源（vm.getAnchorPoint：终点高度上有激活条时让到条边，与落定
   *  后的重路由同一口径）；vm 缺失回落轴上点 */
  endAnchor(
    axis: IAxisAnchor,
    start: IStartAnchor,
    hitId: string,
    geom: IHostGeom,
    world: IPoint,
    policy: ILineDrawPolicy,
  ): IPoint {
    const self = hitId === start.nodeId;
    const y =
      policy.horizontal && !self
        ? Math.min(axis.bottom, Math.max(axis.top, start.point.y))
        : world.y;
    const endJoin = self ? start.join! : normalizeMessageJoins(start.point, { x: axis.x, y })[1];
    const port = axisPortFor(axis, y);
    return (
      nodeAnchorPoint(this.vmEngine, hitId, geom, endJoin, port) ??
      axisAnchorWithInset(axis, endJoin, port, 0)
    );
  }

  /** 草稿路由：跨轴 = 两点直线预览（horizontal）；同轴 = 自消息环（§4.6；纵向间距
   *  < 8 收成重合两点——不画环，同值写入被数据层跳过）。返回 null = 走通用路由 */
  route(
    policy: ILineDrawPolicy,
    start: IStartAnchor,
    drawingId: string,
    hitId: string,
    node: IHostGeom,
    end: IPoint,
  ): IPoint[] | null {
    if (hitId !== start.nodeId) return policy.horizontal ? [start.point, end] : null;
    if (!policy.selfMessage) return null;
    if (Math.abs(end.y - start.point.y) < SELF_MESSAGE_MIN_GAP) return [start.point, start.point];
    return routeSelfLoop({
      start: start.point,
      startJoin: start.join!,
      end,
      endJoin: start.join!,
      node: rotatedRectBounds(node.rect, node.rotation),
      // 同边多自环嵌套档（§7.5）：预览与落库同源——live 传当帧锚定
      spanScale: selfLoopSpanOf(this.engine, this.vmEngine, drawingId, {
        startNodeId: hitId,
        startJoin: start.join!,
        endNodeId: hitId,
        endJoin: start.join!,
      }),
    });
  }

  /**
   * 落定（§4.4 第 3 步）：终点在另一条轴上 → 跨轴消息（改 STRAIGHT、join 按
   *  方向归一、两点直线）；在同一条轴上且纵向间距 ≥ 8 → 自消息（保留 ELBOWED 自环，
   *  两端 join = 按下侧）；其余取消——时序图没有悬空消息。
   *  分隔线（freeEnds，§6.2）：两端自由——拖出不足 4px（单击 / 手抖）取消，否则保留
   *  草稿首尾两点（拖动中的拐点不进终线），不写 join 归一与端口。
   *  落定 = 非跟踪删草稿 + 跟踪事务建终线（一步撤销 = 建出这条线；撤销不让草稿
   *  复活）；取消 = 非跟踪删除，撤销栈零变化。
   */
  settle(policy: ILineDrawPolicy, draftId: string, draft: IMessageDraft): boolean {
    const cancel = (): boolean => {
      this.engine.transact(() => this.engine.removeByIds([draftId]), LINE_DRAFT_ORIGIN);
      return false;
    };
    // 自消息是 4 点环：间距 / 终点端口都按**末点**量（第二点已是第一个拐点）
    const a = draft.points[0];
    const b = draft.points[draft.points.length - 1];
    if (policy.freeEnds) {
      const len = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
      if (len < FREE_LINE_MIN_LENGTH) return cancel();
      this.commit(draftId, { ...draft, id: genId(), points: [a, b] });
      return true;
    }
    const axisOf = (id: string | null): IAxisAnchor | null =>
      id ? getAxisAnchor(this.vmEngine.getVmById(id)) : null;
    const startAxis = axisOf(draft.startNodeId);
    const endAxis = axisOf(draft.endNodeId);
    if (!a || !b || !startAxis || !endAxis) return cancel();
    const self = draft.startNodeId === draft.endNodeId;
    if (self && !(policy.selfMessage && Math.abs(b[1] - a[1]) >= SELF_MESSAGE_MIN_GAP)) {
      return cancel();
    }
    // join 归一：axisJoinFor 取的是指针侧——不归一的话从轴右侧按下、向左画的消息，
    // 箭头会让向远侧。自消息两端同侧 = 按下侧
    const [startJoin, endJoin] = self
      ? [draft.startJoin, draft.startJoin]
      : normalizeMessageJoins({ x: a[0], y: a[1] }, { x: b[0], y: b[1] });
    this.commit(draftId, {
      ...draft,
      id: genId(),
      startJoin,
      endJoin,
      startPort: axisPortFor(startAxis, a[1]),
      endPort: axisPortFor(endAxis, b[1]),
      // 跨轴消息 = 两点直线；自消息保留草稿的 ELBOWED 自环路由
      lineType: self ? draft.lineType : 'STRAIGHT',
      points: self ? draft.points : [a, b],
    });
    return true;
  }

  /** 落定收尾：非跟踪删草稿 → 跟踪事务建终线 → 重排 → 收窗 → 选中（工具保持激活） */
  private commit(draftId: string, data: Record<string, unknown>): void {
    const finalId = String(data.id);
    this.engine.transact(() => this.engine.removeByIds([draftId]), LINE_DRAFT_ORIGIN);
    this.engine.add(data as never);
    this.sink.onSettled();
    this.sink.stopCapturing();
    this.sink.select(finalId);
  }
}
