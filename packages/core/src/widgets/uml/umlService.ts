import type { CompartmentService } from '../compartment/compartmentService';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
} from '../../types';
import {
  MultiKindToolServiceBase,
  type MultiKindFrameHost,
  type MultiKindLineHost,
} from '../base/multiKindToolServiceBase';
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

/** UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：'uml' 模式唯一指针注册者，按 kind 转发。 */
export class UmlService extends MultiKindToolServiceBase<UmlKind> {
  private readonly compartmentTool: UmlCompartmentCreateService;

  constructor(
    viewport: IViewportService,
    engine: IDataEngineService,
    history: IHistoryService,
    selector: ISelectorService,
    compartment: CompartmentService,
    frame: MultiKindFrameHost | null,
    line: MultiKindLineHost | null,
  ) {
    super('uml', UML_DEFAULT_KIND, viewport, frame, line);
    this.compartmentTool = new UmlCompartmentCreateService(
      viewport,
      engine,
      history,
      selector,
      compartment,
    );
    this.attachDrawPolicyProbe((prev) => () => {
      if (this.viewport.cursorMode$.value !== 'uml') return prev?.();
      return isUmlRelationKind(this.currentKind) ? UML_DRAW_POLICIES[this.currentKind] : undefined;
    });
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
