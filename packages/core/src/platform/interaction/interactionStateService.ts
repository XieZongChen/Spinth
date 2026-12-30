import { Disposable } from '../../base/disposable';
import type { IEditingService, IInteractionStateReader, ISelectorService } from '../../types';

export interface IInteractionStateSources {
  readonly selector: Pick<ISelectorService, 'isDragging'>;
  readonly rectEditor: { readonly isResizing: boolean; readonly isRotating: boolean };
  readonly editingService: Pick<IEditingService, 'editingWidgetId' | 'richAttachPending'>;
}

/**
 * 交互忙态只读聚合服务：
 * 集中读取拖拽 / 缩放 / 旋转 / 文本编辑状态并提供派生组合判据，
 * 未绑定或销毁后所有查询安全回退为 false。
 */
export class InteractionStateService extends Disposable implements IInteractionStateReader {
  private _s: IInteractionStateSources | null = null;

  bind(sources: IInteractionStateSources): void {
    this._s = sources;
  }

  isDragging(): boolean {
    return this._s?.selector.isDragging ?? false;
  }

  isResizing(): boolean {
    return this._s?.rectEditor.isResizing ?? false;
  }

  isRotating(): boolean {
    return this._s?.rectEditor.isRotating ?? false;
  }

  isEditing(): boolean {
    return Boolean(this._s?.editingService.editingWidgetId);
  }

  isEditInputPending(): boolean {
    return this._s?.editingService.richAttachPending ?? false;
  }

  isTransformBusy(): boolean {
    return this.isResizing() || this.isRotating();
  }

  isCanvasGestureBusy(): boolean {
    return this.isDragging() || this.isResizing();
  }

  isOverlayBusy(): boolean {
    return this.isEditing() || this.isDragging() || this.isResizing();
  }

  override dispose(): void {
    super.dispose();
    this._s = null;
  }
}
