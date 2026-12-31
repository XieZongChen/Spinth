import { DragCreateTrait } from '../../traits/dragCreateTrait';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../types';
import type { CompartmentService } from '../../widgets/compartment/compartmentService';
import {
  CLASS_DEFAULT_SIZE,
  ENTITY_DEFAULT_SIZE,
} from '../../widgets/compartment/compartmentLayout';
import type { UmlElementKind } from './umlOptions';

/** Uml 模式的 COMPARTMENT 创建手势（docs/04-widgets-and-diagrams/uml-class-and-er.md）：复用 DragCreateTrait
 *  的单击容差 / 拖拽跟手 / 网格吸附；不注册事件，由 UmlService 唯一注册后转发。 */
export class UmlCompartmentCreateService extends DragCreateTrait {
  protected readonly scope = 'uml' as const;
  protected override readonly minDraftSize = { width: 8, height: 8 };
  private kind: UmlElementKind = 'class';

  constructor(
    viewport: IViewportService,
    engine: IDataEngineService,
    history: IHistoryService,
    selector: ISelectorService,
    private readonly compartment: CompartmentService,
  ) {
    super(viewport, engine, history, selector);
  }

  protected get defaultSize(): { width: number; height: number } {
    return this.kind === 'entity' ? ENTITY_DEFAULT_SIZE : CLASS_DEFAULT_SIZE;
  }

  setKind(kind: UmlElementKind): void {
    this.kind = kind;
  }

  protected override createWidget(x: number, y: number, width: number, height: number): string {
    if (this.kind === 'interface') {
      return this.compartment.createCompartment(
        { x, y, width, height },
        { variant: 'class', header: 'Interface', stereotype: 'interface' },
      );
    }
    if (this.kind === 'entity') {
      return this.compartment.createCompartment(
        { x, y, width, height },
        { variant: 'entity', header: 'Entity', sections: [''] },
      );
    }
    return this.compartment.createCompartment(
      { x, y, width, height },
      { variant: 'class', header: 'Class' },
    );
  }
}
