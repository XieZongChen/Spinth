import type { FrameData, IDataEngineService, IHistoryService, ISelectorService } from '../../types';
import type { IRect } from '../../common/geometry';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import { genId } from '../../common/id';
import { frameLaneRatiosEqual } from './frameGeometry';
import {
  appendLanePatch,
  equalizePatch,
  expandFrameToFit,
  resizeLaneCountPatch,
  siblingFrameAddPayload,
  splitFramePatch,
} from './frameLaneOps';

/**
 * 容器泳道写命令（docs/04-widgets-and-diagrams/bpmn.md）：数字切道 / 追加 / 等分 / 分隔线比例 /
 * 并列池 / Quick-Add 落进父容器。全部「可写 + 未锁定」守卫 → 单事务 → stopCapturing 或并入
 * 调用方捕获窗；补丁计算在 `frameLaneOps` 纯函数里（本类只做写入编排）。
 */
export interface IFrameLaneCommandDeps {
  engine: IDataEngineService;
  selector: ISelectorService;
  history: IHistoryService;
  editable(): boolean;
  /** 容器快照（非 FRAME / 缺省返回 null） */
  frameDataOf(id: string): (FrameData & IRect) | null;
  /** 容器 zOrder 压到全部子元素之下（I3，归属写入同事务） */
  clampBelowChildren(frameId: string): void;
}

export class FrameLaneCommands {
  constructor(private readonly deps: IFrameLaneCommandDeps) {}

  setLaneCount(id: string, count: number): void {
    if (!Number.isFinite(count)) return;
    this.apply(id, (data) => resizeLaneCountPatch(data, count));
  }

  appendParallelLane(id: string): void {
    this.apply(id, appendLanePatch);
  }

  equalizeLanes(id: string): void {
    this.apply(id, equalizePatch);
  }

  /** 分隔线拖拽落库（只写比例；同值零写） */
  setLaneRatios(id: string, ratios: number[] | undefined): void {
    const { engine, editable, frameDataOf, history } = this.deps;
    if (!editable()) return;
    const data = frameDataOf(id);
    if (!data || isWidgetLocked(engine, id) || frameLaneRatiosEqual(data.laneRatios, ratios)) {
      return;
    }
    engine.transact(() => this.write(id, { laneRatios: ratios }));
    history.stopCapturing();
  }

  /** 相邻 24px 建同尺寸/同表头朝向/同泳道结构的池并选中，单步撤销 */
  createSiblingPool(id: string): void {
    const { engine, selector, history, editable, frameDataOf } = this.deps;
    if (!editable()) return;
    const data = frameDataOf(id);
    if (!data) return;
    const newId = genId();
    const payload = siblingFrameAddPayload(data, newId, engine.genInitialOrder());
    engine.transact(() => engine.add(payload as never));
    selector.setSelected([newId]);
    history.stopCapturing();
  }

  /** Quick-Add 新节点落进父容器：同事务写 parentId + 钳制 zOrder + 越界撑大；**不 stopCapturing** */
  adoptQuickAddChild(parentId: string, childId: string, rect: IRect): void {
    const { engine, editable, frameDataOf, clampBelowChildren } = this.deps;
    if (!editable()) return;
    const frame = frameDataOf(parentId);
    if (!frame) return;
    engine.transact(() => {
      engine.getModelById(childId)?.update({ parentId } as never);
      clampBelowChildren(parentId);
      // 锁定容器不改几何（子件归属照写：新件自身未被锁）
      if (isWidgetLocked(engine, parentId)) return;
      const patch = expandFrameToFit(frame, rect);
      if (patch) this.write(parentId, patch);
    });
  }

  private apply(
    id: string,
    make: (data: FrameData & IRect) => Partial<FrameData & IRect> | null,
  ): void {
    const { engine, history, editable, frameDataOf } = this.deps;
    if (!editable()) return;
    const data = frameDataOf(id);
    if (!data || isWidgetLocked(engine, id)) return;
    const patch = make(data);
    if (!patch) return;
    engine.transact(() => this.write(id, patch));
    history.stopCapturing();
  }

  /** 几何键走 updateRect（`update` 会按 RECT_KEYS 过滤），其余走 update —— 同事务内 */
  private write(id: string, patch: Partial<FrameData & IRect>): void {
    const model = this.deps.engine.getModelById(id);
    if (!model) return;
    const { geometry, fields } = splitFramePatch(patch);
    if (Object.keys(geometry).length > 0) model.updateRect(geometry);
    if (Object.keys(fields).length > 0) model.update(fields as never);
  }
}
