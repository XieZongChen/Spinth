import type { CompartmentService } from '../../widgets/compartment/compartmentService';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
} from '../../types';
import {
  MultiKindToolTrait,
  type IMultiKindFrameHost,
  type IMultiKindLineHost,
} from '../../traits/multiKindToolTrait';
import {
  UML_DEFAULT_KIND,
  UML_DRAW_POLICIES,
  UML_PACKAGE_PRESET,
  isUmlElementKind,
  isUmlKind,
  isUmlRelationKind,
  type UmlKind,
} from './umlOptions';
import { UmlCompartmentCreateService } from './umlCompartmentCreateService';

/** UmlService 构造核心依赖 */
export interface IUmlCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
  readonly selector: ISelectorService;
}

/** UmlService 构造协作者依赖 */
export interface IUmlDeps {
  readonly compartment: CompartmentService;
  readonly frame: IMultiKindFrameHost | null;
  readonly line: IMultiKindLineHost | null;
}

/** UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：'uml' 模式唯一指针注册者，按 kind 转发。 */
export class UmlService extends MultiKindToolTrait<UmlKind> {
  private readonly compartmentTool: UmlCompartmentCreateService;

  constructor(core: IUmlCore, deps: IUmlDeps) {
    super('uml', UML_DEFAULT_KIND, core.viewport, deps.frame, deps.line);
    this.compartmentTool = new UmlCompartmentCreateService(
      core.viewport,
      core.engine,
      core.history,
      core.selector,
      deps.compartment,
    );
    this.registerDrawPolicy(() =>
      isUmlRelationKind(this.currentKind) ? UML_DRAW_POLICIES[this.currentKind] : undefined,
    );
    this.syncTarget();
  }

  protected override isKind(value: string): value is UmlKind {
    return isUmlKind(value);
  }

  protected override resolvePreset(kind: UmlKind) {
    return kind === 'package' ? UML_PACKAGE_PRESET : null;
  }

  protected override resolveTarget(kind: UmlKind): IPointerHandlers {
    if (kind === 'package') return this.frame?.handlers ?? {};
    if (isUmlElementKind(kind)) {
      this.compartmentTool.setKind(kind);
      return this.compartmentTool.handlers;
    }
    return this.line?.drawHandlers ?? {};
  }

  bindGridSnap(probe: () => boolean): void {
    this.compartmentTool.bindGridSnap(probe);
  }
}
