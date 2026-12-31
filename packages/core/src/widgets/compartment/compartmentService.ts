import { Disposable } from '../../base/disposable';
import { genId } from '../../common/id';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import type {
  CompartmentData,
  IDataEngineService,
  IEditRouterRegistrar,
  IEditingService,
  IHistoryService,
  IVmEngineService,
  IViewportService,
} from '../../types';
import type { IRect } from '../../common/geometry';
import {
  CLASS_DEFAULT_SIZE,
  COMPARTMENT_MIN_H,
  COMPARTMENT_MIN_W,
  ENTITY_DEFAULT_SIZE,
  autoHeightTarget,
} from './compartmentLayout';
import { CompartmentEditor } from './compartmentEditor';
import type { CompartmentVm } from './compartmentVm';

/** CompartmentService 构造核心依赖 */
export interface ICompartmentCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly history: IHistoryService;
}

/** CompartmentService 构造协作者依赖 */
export interface ICompartmentDeps {
  readonly editing?: IEditingService | null;
  readonly editRouter?: IEditRouterRegistrar;
}

/**
 * COMPARTMENT 服务（docs/04-widgets-and-diagrams/uml-class-and-er.md）：创建、双击逐栏编辑、autoHeight
 * 重排、ActionBar 变体/构造型/分栏样式。逐栏编辑走自有 plain 会话；本服务不改
 * dataEngine / vmEngine。后续 UML 工具服务调 createCompartment。
 */
export class CompartmentService extends Disposable {
  private readonly editor: CompartmentEditor;
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly history: IHistoryService;

  constructor(core: ICompartmentCore, deps: ICompartmentDeps = {}) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.history = core.history;
    this.editor = new CompartmentEditor(
      {
        viewport: core.viewport,
        engine: core.engine,
        vmEngine: core.vmEngine,
        history: core.history,
      },
      {
        editing: deps.editing ?? null,
        reflow: (id) => this.reflowHeight(id),
      },
    );
    if (deps.editRouter) {
      this.addDisposable(
        deps.editRouter.register('COMPARTMENT', ['activate'], (id, world) => {
          if (world) this.enterEditAt(id, world);
        }),
      );
    }
  }

  /** 建一个 COMPARTMENT（UML 工具 / 测试用）；返回新 id */
  createCompartment(rect: IRect, preset: Partial<CompartmentData> = {}): string {
    const variant = preset.variant ?? 'class';
    const defaultSize = variant === 'entity' ? ENTITY_DEFAULT_SIZE : CLASS_DEFAULT_SIZE;
    const width = Math.max(COMPARTMENT_MIN_W, rect.width || defaultSize.width);
    const height = Math.max(COMPARTMENT_MIN_H, rect.height || defaultSize.height);
    const sections = preset.sections ?? (variant === 'entity' ? [''] : ['', '']);
    const id = genId();
    this.engine.add({
      id,
      type: 'COMPARTMENT',
      zOrder: this.engine.genInitialOrder(),
      variant,
      stereotype: preset.stereotype,
      header: preset.header ?? (variant === 'entity' ? 'Entity' : 'Class'),
      sections,
      color: preset.color ?? '#ffffff',
      headerBg: preset.headerBg,
      borderColor: preset.borderColor ?? '#1f2937',
      borderWidth: preset.borderWidth ?? 1.5,
      autoHeight: preset.autoHeight,
      groupId: preset.groupId,
      parentId: preset.parentId,
      x: rect.x,
      y: rect.y,
      width,
      height,
    } as never);
    return id;
  }

  /** 再点已选中（双击第二拍）：按局部命中栏开 plain 编辑 */
  enterEditAt(id: string, world: { x: number; y: number }): boolean {
    if (isWidgetLocked(this.engine, id)) return false;
    if (!this.viewport.editable$.value) return false;
    const data = this.data(id);
    const vm = this.vmEngine.getVmById(id) as CompartmentVm | undefined;
    if (!data || data.type !== 'COMPARTMENT' || !vm) return false;
    const part = vm.partAt({ x: world.x - data.x, y: world.y - data.y });
    if (!part) return false;
    return this.editor.enterPartEdit(id, part === 'header' ? 'header' : part.section);
  }

  /** 内容或变体变化后按 autoHeight 重排（内容变短也回缩） */
  reflowHeight(id: string): void {
    const data = this.data(id);
    if (!data || data.type !== 'COMPARTMENT' || data.autoHeight === false) return;
    const target = Math.max(COMPARTMENT_MIN_H, autoHeightTarget(data, data.width));
    if (Math.abs(target - data.height) <= 0.5) return;
    this.engine.getModelById(id)?.updateRect({ height: target });
  }

  /** ActionBar 分流：variant / stereotype / sectionCount；返回 true = 已处理 */
  applyStyle(id: string, patch: Record<string, unknown>): boolean {
    const data = this.data(id);
    if (!data || data.type !== 'COMPARTMENT') return false;
    // 只认专用键；color / borderColor 等未命中必须交还 styleCommands 通用通道
    const specialized = 'variant' in patch || 'stereotype' in patch || 'sectionCount' in patch;
    if (!specialized) return false;
    const next: Partial<CompartmentData> = {};
    let changed = false;
    if (patch.variant === 'class' || patch.variant === 'entity') {
      const variant = patch.variant;
      if (variant !== data.variant) {
        next.variant = variant;
        next.sections =
          variant === 'entity'
            ? [data.sections.filter((s) => s.trim().length > 0).join('\n')]
            : data.sections.length >= 2
              ? data.sections
              : [data.sections[0] ?? '', ''];
        changed = true;
      }
    }
    if ('stereotype' in patch) {
      const raw =
        typeof patch.stereotype === 'string' && patch.stereotype !== 'none'
          ? patch.stereotype.trim()
          : '';
      if ((data.stereotype ?? '') !== raw) {
        next.stereotype = raw || undefined;
        changed = true;
      }
    }
    if (patch.sectionCount !== undefined) {
      const count = Math.max(1, Math.min(3, Number(patch.sectionCount) || 1));
      if (count !== data.sections.length) {
        next.sections = resizeSections(data.sections, count);
        changed = true;
      }
    }
    if (!changed) return true;
    this.engine.transact(() => {
      this.engine.getModelById(id)?.update(next as never);
      this.reflowHeight(id);
    });
    this.history.stopCapturing();
    return true;
  }

  private data(id: string): (CompartmentData & IRect) | undefined {
    return this.engine.getModelById(id)?.toJSON() as (CompartmentData & IRect) | undefined;
  }
}

/** 增栏补空；减栏把被删栏文本用换行并入保留的最后一栏（不丢数据） */
function resizeSections(sections: string[], count: number): string[] {
  const src = sections.length > 0 ? sections : [''];
  if (count >= src.length) {
    return [...src, ...Array.from({ length: count - src.length }, () => '')];
  }
  const kept = src.slice(0, count);
  const merged = src
    .slice(count)
    .filter((s) => s.trim().length > 0)
    .join('\n');
  if (merged.length > 0) {
    const last = kept[count - 1] ?? '';
    kept[count - 1] = last.length > 0 ? last + '\n' + merged : merged;
  }
  return kept;
}
