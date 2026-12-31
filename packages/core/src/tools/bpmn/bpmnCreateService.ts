import { DragCreateTrait } from '../../traits/dragCreateTrait';
import { genId } from '../../common/id';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../types';
import type { SymbolService } from '../../widgets/symbol/symbolService';
import {
  SYMBOL_DEFAULT_HEIGHT,
  SYMBOL_DEFAULT_WIDTH,
  SYMBOL_MIN_HEIGHT,
  SYMBOL_MIN_WIDTH,
} from '../../widgets/symbol/symbolGeometry';
import {
  BPMN_TASK_BADGES,
  BPMN_TASK_DEFAULT_SIZE,
  BPMN_TASK_MIN_SIZE,
  BPMN_SYMBOL_PRESETS,
  isBpmnCreateKind,
  isBpmnEventGatewayKind,
  type BpmnEventGatewayKind,
  type BpmnTaskKind,
} from './bpmnOptions';

type BpmnCreateKind = BpmnEventGatewayKind | BpmnTaskKind;

/**
 * BPMN 事件/网关与任务的手势创建（docs/04-widgets-and-diagrams/bpmn.md）：复用 DragCreateTrait
 * 的单击容差 / 拖拽跟手 / 网格吸附；不注册事件，由 BpmnService 唯一注册后转发。
 * 事件/网关走 SymbolService.createSymbol；任务/子流程直接落 SHAPE（round-rect +
 * 可选 badge，最小 80×48 防角标被压没）。
 */
export class BpmnCreateService extends DragCreateTrait {
  protected readonly scope = 'bpmn' as const;
  protected override readonly minDraftSize = { width: 8, height: 8 };
  private kind: BpmnCreateKind = 'start-event';

  constructor(
    viewport: IViewportService,
    engine: IDataEngineService,
    history: IHistoryService,
    selector: ISelectorService,
    private readonly symbolService: Pick<SymbolService, 'createSymbol'>,
  ) {
    super(viewport, engine, history, selector);
  }

  protected get defaultSize(): { width: number; height: number } {
    return isBpmnEventGatewayKind(this.kind)
      ? { width: SYMBOL_DEFAULT_WIDTH, height: SYMBOL_DEFAULT_HEIGHT }
      : BPMN_TASK_DEFAULT_SIZE;
  }

  setKind(kind: string): void {
    if (isBpmnCreateKind(kind)) this.kind = kind;
  }

  protected override createWidget(x: number, y: number, width: number, height: number): string {
    const kind = this.kind;
    if (isBpmnEventGatewayKind(kind)) {
      const preset = BPMN_SYMBOL_PRESETS[kind];
      return this.symbolService.createSymbol(
        {
          x,
          y,
          width: Math.max(width, SYMBOL_MIN_WIDTH),
          height: Math.max(height, SYMBOL_MIN_HEIGHT),
        },
        preset.symbol,
        { color: preset.color },
      );
    }
    const badge = BPMN_TASK_BADGES[kind];
    const model = this.engine.add({
      id: genId(),
      type: 'SHAPE',
      zOrder: this.engine.genInitialOrder(),
      shapeType: 'round-rect',
      color: '#ffffff',
      borderStyle: 'solid',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      autoHeight: true,
      ...(badge ? { badge } : {}),
      x,
      y,
      width: Math.max(width, BPMN_TASK_MIN_SIZE.width),
      height: Math.max(height, BPMN_TASK_MIN_SIZE.height),
    } as never);
    return model.id;
  }
}
