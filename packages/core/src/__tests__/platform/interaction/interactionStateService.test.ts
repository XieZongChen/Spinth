import { describe, expect, it } from 'vitest';
import { InteractionStateService } from '../../../platform/interaction/interactionStateService';

describe('InteractionStateService 交互忙态聚合', () => {
  it('未绑定时全部查询安全回退为 false', () => {
    const state = new InteractionStateService();
    expect(state.isDragging()).toBe(false);
    expect(state.isResizing()).toBe(false);
    expect(state.isRotating()).toBe(false);
    expect(state.isEditing()).toBe(false);
    expect(state.isEditInputPending()).toBe(false);
    expect(state.isTransformBusy()).toBe(false);
    expect(state.isCanvasGestureBusy()).toBe(false);
    expect(state.isOverlayBusy()).toBe(false);
  });

  it('绑定后实时派生各单项与组合忙态，dispose 后全部清零', () => {
    const state = new InteractionStateService();
    const selector = { isDragging: false };
    const rectEditor = { isResizing: false, isRotating: false };
    const editingService = { editingWidgetId: null as string | null, richAttachPending: false };
    state.bind({ selector, rectEditor, editingService });

    selector.isDragging = true;
    expect(state.isDragging()).toBe(true);
    expect(state.isCanvasGestureBusy()).toBe(true);
    expect(state.isTransformBusy()).toBe(false);
    expect(state.isOverlayBusy()).toBe(true);

    selector.isDragging = false;
    rectEditor.isRotating = true;
    expect(state.isRotating()).toBe(true);
    expect(state.isTransformBusy()).toBe(true);
    expect(state.isCanvasGestureBusy()).toBe(false);
    expect(state.isOverlayBusy()).toBe(false);

    rectEditor.isRotating = false;
    editingService.editingWidgetId = 'w1';
    editingService.richAttachPending = true;
    expect(state.isEditing()).toBe(true);
    expect(state.isEditInputPending()).toBe(true);
    expect(state.isOverlayBusy()).toBe(true);

    state.dispose();
    expect(state.isEditing()).toBe(false);
    expect(state.isEditInputPending()).toBe(false);
    expect(state.isOverlayBusy()).toBe(false);
  });
});
