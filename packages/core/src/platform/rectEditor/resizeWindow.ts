/** 缩放手势的 window 监听四件套（RectEditorService 与 MultiResizeSession 共用语义）。 */
export function armResizeWindow(
  move: (e: PointerEvent) => void,
  up: (e: PointerEvent) => void,
  cancel: (e: PointerEvent) => void,
  lost: (e: PointerEvent) => void,
): void {
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('lostpointercapture', lost);
}

export function endResizeWindow(
  move: (e: PointerEvent) => void,
  up: (e: PointerEvent) => void,
  cancel: (e: PointerEvent) => void,
  lost: (e: PointerEvent) => void,
): void {
  window.removeEventListener('pointermove', move);
  window.removeEventListener('pointerup', up);
  window.removeEventListener('pointercancel', cancel);
  window.removeEventListener('lostpointercapture', lost);
}
