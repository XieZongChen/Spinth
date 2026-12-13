import type { IRect } from '../../common/geometry';
import type {
  IActivationLookup,
  IAxisAnchor,
  IDataEngineService,
  IHistoryService,
  ISequenceLookup,
  ISelectorService,
  IViewportService,
  IVmEngineService,
  LifelineData,
} from '../../types';
import { isAxisHost } from '../line/anchor/lineAxisAnchor';
import { rewiredPorts } from '../line/anchor/lineAxisResize';
import { collectLineDatas } from '../line/route/lineSelfLoopSpan';
import type { LineService } from '../line/lineService';
import type { LifelineService } from './lifelineService';
import { ActivationService } from './activationService';
import { lifelineAxis } from './lifelineGeometry';
import { activationBind, ACTIVATION_WIDTH, resolveActivationHost } from './sequenceOps';
import {
  MultiKindToolServiceBase,
  type MultiKindFrameHost,
} from '../base/multiKindToolServiceBase';
import {
  SEQUENCE_DEFAULT_KIND,
  SEQUENCE_DRAW_POLICIES,
  SEQUENCE_FRAGMENT_PRESETS,
  isFragmentKind,
  isSequenceKind,
  type SequenceKind,
} from './sequenceOptions';

export type ISequenceLine = Pick<LineService, 'drawHandlers' | 'drawPolicyProbe' | 'reattach'>;

/** 时序图工具要写的协作者（组合根注入）。缺省 = 无激活条图元 / 无片段 */
export interface ISequenceTools {
  engine: IDataEngineService;
  history: IHistoryService;
  selector: ISelectorService;
  frame?: MultiKindFrameHost | null;
}

/**
 * 时序图工具（docs/04-widgets-and-diagrams/sequence-diagram.md）：'sequence' 模式唯一注册者，
 * 按 kind 转发到生命线/激活条/连线/容器；兼任 ISequenceLookup / IActivationLookup。
 */
export class SequenceService
  extends MultiKindToolServiceBase<SequenceKind>
  implements IActivationLookup, ISequenceLookup
{
  private readonly activation: ActivationService | null = null;
  private readonly engine: IDataEngineService | null = null;
  private readonly sequenceLine: ISequenceLine | null;

  constructor(
    viewport: IViewportService,
    private readonly vmEngine: IVmEngineService,
    private readonly lifeline: LifelineService,
    line: ISequenceLine | null = null,
    tools: ISequenceTools | null = null,
  ) {
    super('sequence', SEQUENCE_DEFAULT_KIND, viewport, tools?.frame ?? null, line);
    this.sequenceLine = line;
    this.activation = tools
      ? new ActivationService(viewport, tools.engine, tools.history, tools.selector, vmEngine, line)
      : null;
    if (this.activation) this.addDisposable(this.activation);
    this.engine = tools?.engine ?? null;
    this.attachDrawPolicyProbe(
      () => () =>
        this.viewport.cursorMode$.value === 'sequence'
          ? SEQUENCE_DRAW_POLICIES[this.currentKind]
          : undefined,
    );
    this.syncTarget();
  }

  protected override isKind(value: string): value is SequenceKind {
    return isSequenceKind(value);
  }

  protected override resolvePreset(kind: SequenceKind) {
    return isFragmentKind(kind) ? (SEQUENCE_FRAGMENT_PRESETS[kind] ?? null) : null;
  }

  protected override resolveTarget(kind: SequenceKind) {
    if (isFragmentKind(kind)) return this.frame?.handlers ?? {};
    if (kind === 'lifeline') return this.lifeline.handlers;
    if (kind === 'activation') return this.activation?.handlers ?? {};
    return this.line?.drawHandlers ?? {};
  }

  /** 轴宿主的轴（视觉感知）；非轴宿主 / vm 缺失返回 null */
  axisOf(id: string): IAxisAnchor | null {
    return this.vmEngine.getVmById(id)?.getAxisAnchor?.() ?? null;
  }

  /** 绑定在某条生命线上的激活条的世界矩形（预览敏感） */
  barsOf(lifelineId: string): IRect[] {
    const out: IRect[] = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.anchorFollowHosts?.()?.[0] !== lifelineId) continue;
      out.push(vm.getBounds());
    }
    return out;
  }

  // ---- IActivationLookup：激活条随生命线的级联钩子 ----

  expandActivations(ids: string[]): string[] {
    const wanted = new Set(ids);
    const bars: Array<{ id: string; z: string }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      const host = vm.anchorFollowHosts?.()?.[0];
      if (host === undefined || !wanted.has(host)) continue;
      bars.push({ id: vm.id, z: this.engine?.getModelById(vm.id)?.toJSON().zOrder ?? '' });
    }
    return bars.sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : 0)).map((b) => b.id);
  }

  reconcileActivations(ids: string[], rectOf: (id: string) => IRect): void {
    const engine = this.engine;
    if (!engine) return;
    let hosts: ReadonlyArray<{ id: string; axis: IAxisAnchor }> | null = null;
    for (const id of ids) {
      const vm = this.vmEngine.getVmById(id);
      if (!vm?.anchorFollowHosts) continue;
      const model = engine.getModelById(id);
      if (!model) continue;
      hosts ??= this.axisHosts(rectOf);
      const rect = rectOf(id);
      const hostId = resolveActivationHost(rect, hosts);
      const bind = activationBind(
        rect,
        hosts.find((h) => h.id === hostId),
        vm.anchorFollowHosts()[0],
      );
      if (!bind) continue;
      if ('lifelineId' in bind) model.update({ lifelineId: bind.lifelineId } as never);
      if (bind.x !== undefined) model.updateRect({ x: bind.x });
    }
  }

  adoptActivationsByLanding(ids: string[]): void {
    const engine = this.engine;
    if (!engine) return;
    const modelRectOf = this.modelRectOf;
    const fresh = ids.filter((id) => {
      const vm = this.vmEngine.getVmById(id);
      return !!vm?.anchorFollowHosts && vm.anchorFollowHosts().length === 0;
    });
    if (fresh.length === 0) return;
    const hosts = this.axisHosts(modelRectOf);
    for (const id of fresh) {
      const model = engine.getModelById(id);
      if (!model) continue;
      const rect = modelRectOf(id);
      const hit = hosts.find((h) => h.id === resolveActivationHost(rect, hosts));
      if (!hit) continue;
      model.update({ lifelineId: hit.id } as never);
      model.updateRect({ x: hit.axis.x - ACTIVATION_WIDTH / 2 });
      this.sequenceLine?.reattach(hit.id, { rect: modelRectOf(hit.id), rotation: 0 });
    }
  }

  onHeadChanged(id: string, oldHead: LifelineData['head']): void {
    const engine = this.engine;
    const vm = this.vmEngine.getVmById(id);
    const data = engine?.getModelById(id)?.toJSON() as Partial<LifelineData & IRect> | undefined;
    if (!engine || !vm || !isAxisHost(vm) || !data) return;
    const rect = {
      x: data.x ?? 0,
      y: data.y ?? 0,
      width: data.width ?? 0,
      height: data.height ?? 0,
    };
    const oldAxis = lifelineAxis(rect, oldHead);
    const newAxis = lifelineAxis(rect, data.head);
    if (!oldAxis || !newAxis) return;
    const lines = collectLineDatas(engine, this.vmEngine);
    for (const { id: lineId, ...patch } of rewiredPorts(id, oldAxis, newAxis, lines)) {
      engine.getModelById(lineId)?.update(patch as never);
    }
    this.sequenceLine?.reattach(id, { rect, rotation: 0 });
    this.reconcileActivations(this.expandActivations([id]), this.modelRectOf);
  }

  private readonly modelRectOf = (id: string): IRect => {
    const d = this.engine?.getModelById(id)?.toJSON() as Partial<IRect> | undefined;
    return { x: d?.x ?? 0, y: d?.y ?? 0, width: d?.width ?? 0, height: d?.height ?? 0 };
  };

  private axisHosts(rectOf: (id: string) => IRect): Array<{ id: string; axis: IAxisAnchor }> {
    const out: Array<{ id: string; z: string; axis: IAxisAnchor }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (!isAxisHost(vm)) continue;
      const data = this.engine?.getModelById(vm.id)?.toJSON() as Partial<LifelineData> | undefined;
      const axis = data ? lifelineAxis(rectOf(vm.id), data.head) : null;
      if (axis) out.push({ id: vm.id, z: data?.zOrder ?? '', axis });
    }
    return out.sort((a, b) => (a.z < b.z ? 1 : a.z > b.z ? -1 : 0));
  }
}
