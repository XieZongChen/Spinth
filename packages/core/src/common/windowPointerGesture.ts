/** 窗口级指针拖拽手势选项（移出画布仍跟随、支持 pointerId 与主键过滤） */
export interface IWindowPointerGestureOptions {
  /** 指定手势指针 ID 时忽略其他指针事件；undefined 表示不过滤（兼容无 id 桩环境） */
  pointerId?: number;
  /** pointerup 仅响应主键（button == null || button === 0），防止副键抬起终止拖拽 */
  primaryButtonOnly?: boolean;
  /** 同步监听 lostpointercapture 并走 onCancel */
  listenLostCapture?: boolean;
  onMove: (e: PointerEvent) => void;
  onUp: (e: PointerEvent) => void;
  /** pointercancel（及 lostpointercapture）回调；缺省复用 onUp */
  onCancel?: (e: PointerEvent) => void;
}

/**
 * 挂载窗口级指针手势监听并返回幂等释放函数。
 * 命中的 pointerup / pointercancel（或 lostpointercapture）会先自动摘除全部监听，
 * 再触发对应回调，防止正常 up 后紧随的 lostpointercapture 二次进入。
 */
export function armWindowPointerGesture(opts: IWindowPointerGestureOptions): () => void {
  let disarmed = false;
  const matchesPointer = (e: PointerEvent): boolean =>
    opts.pointerId === undefined || e.pointerId === opts.pointerId;

  const onMove = (e: PointerEvent): void => {
    if (!matchesPointer(e)) return;
    opts.onMove(e);
  };
  const onUp = (e: PointerEvent): void => {
    if (!matchesPointer(e)) return;
    if (opts.primaryButtonOnly && e.button != null && e.button !== 0) return;
    disarm();
    opts.onUp(e);
  };
  const onCancel = (e: PointerEvent): void => {
    if (!matchesPointer(e)) return;
    disarm();
    (opts.onCancel ?? opts.onUp)(e);
  };

  const disarm = (): void => {
    if (disarmed) return;
    disarmed = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (opts.listenLostCapture) window.removeEventListener('lostpointercapture', onCancel);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  if (opts.listenLostCapture) window.addEventListener('lostpointercapture', onCancel);
  return disarm;
}
