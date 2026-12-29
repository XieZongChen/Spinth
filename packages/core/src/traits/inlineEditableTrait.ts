import type { IHostGeom, IRect } from '../common/geometry';
import type { IBaseModel, IEditorAttachStyle, IWidgetData } from '../types';

/** 内联编辑会话入参：兼容强类型模型快照 IWidgetData 与测试/局部对象 */
export type InlineEditDataInput = IWidgetData | Record<string, unknown>;

/** 内联编辑提交上下文（由 TextService 组装并注入具体控件的编辑会话） */
export interface IInlineEditCommitCtx {
  readonly model: IBaseModel<IWidgetData>;
  readonly localRect: IRect;
  readonly transact: (fn: () => void) => void;
}

/** 单个控件实例的内联编辑会话契约（由各控件纵向切片提供，TextService 零类型分支消费） */
export interface IInlineEditSession {
  readonly allowRichFormat: boolean;
  readonly emptyTextPolicy: 'delete-widget' | 'keep';
  readonly canReflowHeight: boolean;
  readonly style: IEditorAttachStyle;
  getRect(hostGeom: IHostGeom): {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation?: number;
  };
  getContent(data: InlineEditDataInput): string;
  commit(html: string, ctx: IInlineEditCommitCtx): void;
}

/** 内联富文本/标签编辑契约：由支持画布内编辑会话的控件 Vm 实现 */
export interface IInlineEditableTrait {
  getEditSession(data: InlineEditDataInput): IInlineEditSession;
  setTextEditing(editing: boolean): void;
}

export function isInlineEditable(vm: object | null | undefined): vm is IInlineEditableTrait {
  return (
    vm != null &&
    typeof (vm as Partial<IInlineEditableTrait>).getEditSession === 'function' &&
    typeof (vm as Partial<IInlineEditableTrait>).setTextEditing === 'function'
  );
}
