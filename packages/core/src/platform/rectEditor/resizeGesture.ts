import type { IVmEngineService } from '../../types';

export function isResizeGesturePointer(
  e: PointerEvent,
  st: { pointerId: number | undefined },
  up: boolean,
): boolean {
  if (st.pointerId !== undefined && e.pointerId !== st.pointerId) return false;
  return !up || e.button == null || e.button === 0;
}

export function verticalOnlyOf(vmEngine: IVmEngineService, id: string): boolean {
  return vmEngine.getVmById(id)?.resizeAxis?.() === 'v';
}
