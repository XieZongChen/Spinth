import { rectContainsPoint, type IPoint, type IRect } from '../../common/geometry';
import { clampSingleLineLabel } from '../../platform/textEngine/labelText';
import type {
  IDataEngineService,
  IEditingService,
  IHistoryService,
  IVmEngineService,
  IViewportService,
  LifelineData,
} from '../../types';
import { beginPlainWidgetEdit, finishPlainWidgetEdit } from '../../traits/plainEditTrait';
import type { LifelineVm } from './lifelineVm';
import {
  LIFELINE_LABEL_FONT_SIZE,
  LIFELINE_LABEL_LINE_HEIGHT,
  LIFELINE_LABEL_MAX_CHARS,
  lifelineHeadFill,
  lifelineHeadRect,
  lifelineLabelColor,
  lifelineLabelLineEditRect,
  lifelineLabelRect,
} from './lifelineGeometry';

const ZERO_RECT: IRect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * 生命线标签编辑协作者（docs/04-widgets-and-diagrams/sequence-diagram.md，FRAME 标题编辑器同款）：
 * plain 内核（textarea）生命周期在 PlainTextKernel，本类只声明标签的编辑事实——
 * 标签文字区几何（世界坐标实时求值）、居中单行、Enter 恒提交、空标签 keep
 * （头框不随文字删除）、落库清洗（连续空白折一 + trim + 截 64 字素，SYMBOL 口径）。
 * 只读早退在入口（editable$）。
 */
export class LifelineLabelEditor {
  /** 本协作者发起的会话（editingWidgetId 语义；begin 后赋值） */
  private myEditing: string | null = null;

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly editing: IEditingService | null,
  ) {}

  get isEditing(): boolean {
    return this.myEditing !== null;
  }

  get editingWidgetId(): string | null {
    return this.myEditing;
  }

  /** 进入标签编辑（单击已选中生命线的激活通道入口，§7.2）。world 给出时按下点
   *  必须落在头框内——点轴不算。返回 false = 未开会话（只读 / 非生命线 / 点在
   *  头框外 / 服务未组装） */
  enterLabelEdit(id: string, world?: IPoint, opts?: { selectAll?: boolean }): boolean {
    if (!this.editing) return false;
    if (!this.viewport.editable$.value) return false; // 只读早退（§3.7）
    const data = this.lifelineData(id);
    const vm = this.vmEngine.getVmById(id) as LifelineVm | undefined;
    if (!data || data.type !== 'LIFELINE' || !vm) return false;
    if (world && !rectContainsPoint(lifelineHeadRect(data, data.head), world)) return false;
    const area = lifelineLabelRect(data.width, data.head);
    let committed = false;
    const opened = beginPlainWidgetEdit({
      editing: this.editing,
      viewport: this.viewport,
      widgetId: id,
      nodeKey: 'label',
      onSubmit: () => this.exitLabelEdit(true),
      descriptor: {
        // 实时求值（数据驱动）：34ms 节流落库后 kernel 重取 getRect 跟随；行盒 = 标签带
        // 内居中的一行（与画布标签同中心）；actor 头的标签带可能伸出被压扁的 bbox，
        // 高度钳到 bbox 内
        getRect: (): IRect => {
          const d = this.lifelineData(id);
          if (!d) return ZERO_RECT;
          const a = lifelineLabelLineEditRect(d.width, d.head);
          return {
            x: d.x + a.x,
            y: d.y + a.y,
            width: a.width,
            height: Math.min(a.height, Math.max(d.height - a.y, 0)),
          };
        },
        getContent: () => this.lifelineData(id)?.label ?? '',
        style: {
          fontSize: LIFELINE_LABEL_FONT_SIZE,
          // 行高对齐 pixi 渲染（像素值 = 常量行高，倍数行高编辑瞬间重影）
          lineHeightPx: LIFELINE_LABEL_LINE_HEIGHT,
          color: lifelineLabelColor(data.head),
          // 矩形头：编辑器 = 当前主题的头框底；actor 头：画布上的标签没有底，编辑器透明
          background: data.head === 'actor' ? 'transparent' : lifelineHeadFill(),
          fontWeight: '400',
          textAlign: 'center',
          paddingX: 0,
          paddingY: 0,
          maxWidth: area.width,
        },
        plainCursor: opts?.selectAll ? 'selectAll' : 'end',
        onCommit: (text) => {
          const clean = clampSingleLineLabel(text, LIFELINE_LABEL_MAX_CHARS);
          const m = this.engine.getModelById(id);
          const cur = this.lifelineData(id)?.label ?? '';
          if (m && cur !== clean) {
            m.update({ label: clean } as never);
            committed = true;
          }
        },
        emptyTextPolicy: 'keep', // 空标签不删生命线（§3.7）
        onEnter: () => {
          (this.vmEngine.getVmById(id) as LifelineVm | undefined)?.setLabelEditing(true);
        },
        onExit: (_isEmpty, meta) => {
          finishPlainWidgetEdit(this.history, meta, committed, () => {
            this.myEditing = null;
            (this.vmEngine.getVmById(id) as LifelineVm | undefined)?.setLabelEditing(false);
          });
        },
      },
    });
    if (!opened) return false;
    this.myEditing = id;
    return true;
  }

  /** 退出标签编辑；commit=true 落库；false = Esc 丢弃（pending 不落库） */
  exitLabelEdit(commit: boolean): void {
    this.editing?.exitActive(commit ? undefined : { discard: true });
  }

  private lifelineData(id: string): (LifelineData & IRect) | undefined {
    return this.engine.getModelById(id)?.toJSON() as (LifelineData & IRect) | undefined;
  }
}
