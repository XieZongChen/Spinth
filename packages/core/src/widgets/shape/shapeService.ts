import { BehaviorSubject } from 'rxjs';
import { DragCreateTrait } from '../../traits/dragCreateTrait';
import { genId } from '../../common/id';
import { ShapeTypeSchema, type IActionBarOption, type ShapeType } from '../../types';
import type {
  IDataEngineService,
  IEditRouterRegistrar,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../types';

/** 单击创建默认尺寸 / 拖拽创建（docs/04-widgets-and-diagrams/widget-system.md Service 交互层）；三段流在基类 */
const DEFAULT_WIDTH = 140;
const DEFAULT_HEIGHT = 72;
/** 拖拽草稿的最小边（视觉规格） */
const MIN_SIZE = 8;

/** 四型选项单源（docs/04-widgets-and-diagrams/widget-system.md 形状默认型小节）：工具坞常驻二级菜单与 ActionBar
 *  shapeType 切换 popover 共用——icon = @spinth/react Icon 语义名 */
export const SHAPE_TYPE_OPTIONS: IActionBarOption[] = [
  { id: 'rect', label: '矩形', icon: 'shape-rect' },
  { id: 'round-rect', label: '圆角矩形', icon: 'shape-round-rect' },
  { id: 'ellipse', label: '椭圆', icon: 'shape-ellipse' },
  { id: 'diamond', label: '菱形', icon: 'shape-diamond' },
  { id: 'triangle-up', label: '上三角', icon: 'shape-triangle-up' },
  { id: 'triangle-down', label: '下三角', icon: 'shape-triangle-down' },
  { id: 'parallelogram-right', label: '右平行四边形', icon: 'shape-parallelogram-right' },
  { id: 'parallelogram-left', label: '左平行四边形', icon: 'shape-parallelogram-left' },
  { id: 'eng-database', label: '数据库', icon: 'shape-eng-database' },
  { id: 'eng-queue', label: '队列', icon: 'shape-eng-queue' },
  { id: 'eng-file', label: '文件', icon: 'shape-eng-file' },
  { id: 'eng-folder', label: '文件夹', icon: 'shape-eng-folder' },
  { id: 'stadium', label: '起止', icon: 'shape-stadium' },
  { id: 'document', label: '文档', icon: 'shape-document' },
  { id: 'hexagon', label: '六边形', icon: 'shape-hexagon' },
  { id: 'predefined-process', label: '子过程', icon: 'shape-predefined-process' },
  { id: 'trapezoid-up', label: '上梯形', icon: 'shape-trapezoid-up' },
  { id: 'trapezoid-down', label: '下梯形', icon: 'shape-trapezoid-down' },
  { id: 'delay', label: '延迟', icon: 'shape-delay' },
  { id: 'off-page', label: '页连接', icon: 'shape-off-page' },
];

/** 任务 / 子流程角标选项（docs/04-widgets-and-diagrams/bpmn.md）：仅在已有 badge 的 round-rect
 *  显示；id 'none' 是 ActionBar 哨兵，styleCommands 转写为 badge: undefined。
 *  短文本选项（2 字）适配 28px 面板按钮，且天然无重复图标 */
export const SHAPE_BADGE_OPTIONS: IActionBarOption[] = [
  { id: 'none', label: '无标记', text: '无' },
  { id: 'bpmn-user', label: '人工任务', text: '人工' },
  { id: 'bpmn-service', label: '服务任务', text: '服务' },
  { id: 'bpmn-subprocess', label: '折叠子流程', text: '折叠' },
];

/** ShapeService 构造核心依赖 */
export interface IShapeCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
  readonly selector: ISelectorService;
}

/** ShapeService 构造协作者依赖 */
export interface IShapeDeps {
  readonly editRouter?: IEditRouterRegistrar;
  readonly enterTextEdit?: (id: string) => void;
}

export class ShapeService extends DragCreateTrait {
  protected readonly scope = 'shape' as const;
  protected readonly defaultSize = { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  protected override readonly minDraftSize = { width: MIN_SIZE, height: MIN_SIZE };

  /** 工具默认创建型（会话级工具参数，eraserSize 同族——不落库不持久化）：
   *  工具坞常驻二级菜单写、createWidget 与 ToolGhost 图标读 */
  private defaultType: ShapeType = 'round-rect';
  readonly defaultShapeType$ = new BehaviorSubject<ShapeType>('round-rect');

  constructor(core: IShapeCore, deps: IShapeDeps = {}) {
    super(core.viewport, core.engine, core.history, core.selector);
    if (deps.editRouter && deps.enterTextEdit) {
      const enter = deps.enterTextEdit;
      this.addDisposable(
        deps.editRouter.register('SHAPE', ['dblclick', 'enter'], (id) => enter(id)),
      );
    }
  }

  get defaultShapeType(): ShapeType {
    return this.defaultType;
  }

  /** 二级菜单写通道（zod 校验；非手势无编辑冲突面，不做模式自查） */
  setDefaultShapeType(t: ShapeType): void {
    const parsed = ShapeTypeSchema.parse(t);
    if (parsed === this.defaultType) return;
    this.defaultType = parsed;
    this.defaultShapeType$.next(parsed);
  }

  protected override createWidget(x: number, y: number, width: number, height: number): string {
    const model = this.engine.add({
      id: genId(),
      type: 'SHAPE',
      zOrder: this.engine.genInitialOrder(),
      shapeType: this.defaultType,
      color: '#e8f0fb',
      borderStyle: 'solid',
      // 文字撑高形状（docs/03-render-and-interaction/text-and-editing.md autoHeight 隐式默认开；engine.add 不跑 zod
      // parse，须显式传——老文档 undefined 消费侧 ?? true 同语义）
      autoHeight: true,
      // 几何（DataProcessor 拆到 yRect）
      x,
      y,
      width,
      height,
    } as never);
    return model.id;
  }
}
