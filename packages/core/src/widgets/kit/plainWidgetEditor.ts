import type {
  IEditSessionDescriptor,
  IEditingService,
  IHistoryService,
  IViewportService,
} from '../../types';

export type PlainKeyEvent = Parameters<NonNullable<IEditSessionDescriptor['onPlainKeyDown']>>[0];
type PlainDescriptor = Omit<
  IEditSessionDescriptor,
  'widgetId' | 'kernel' | 'nodeKey' | 'onPlainKeyDown'
>;

/** plain 内核键盘协议：Enter/多行 Cmd+Enter 提交；Cmd/Ctrl ± 缩放转发 */
export function createPlainKeyDownHandler(
  viewport: Pick<IViewportService, 'zoomIn' | 'zoomOut'>,
  onSubmit: () => void,
  opts: { multiLine?: boolean } = {},
): (e: PlainKeyEvent) => boolean {
  return (e) => {
    if (e.isComposing) return false;
    const meta = e.metaKey || e.ctrlKey;
    if (e.key === 'Enter') {
      if (!opts.multiLine || meta) {
        e.preventDefault();
        onSubmit();
        return true;
      }
      return false;
    }
    if (meta && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      viewport.zoomIn();
      return true;
    }
    if (meta && (e.key === '-' || e.key === '_')) {
      e.preventDefault();
      viewport.zoomOut();
      return true;
    }
    return false;
  };
}

/** 统一只读闸门 + plain 会话开立；返回 false = 未开会话 */
export function beginPlainWidgetEdit(args: {
  editing: IEditingService | null;
  viewport: Pick<IViewportService, 'editable$' | 'zoomIn' | 'zoomOut'>;
  widgetId: string;
  nodeKey: string;
  descriptor: PlainDescriptor;
  onSubmit: () => void;
  multiLine?: boolean;
}): boolean {
  const { editing, viewport } = args;
  if (!editing || !viewport.editable$.value) return false;
  editing.begin({
    widgetId: args.widgetId,
    kernel: 'plain',
    nodeKey: args.nodeKey,
    onPlainKeyDown: createPlainKeyDownHandler(viewport, args.onSubmit, {
      multiLine: args.multiLine,
    }),
    ...args.descriptor,
  });
  return true;
}

/** 会话收尾统一顺序：先清本地/VM 态，再按「未丢弃且已提交」收 undo 步 */
export function finishPlainWidgetEdit(
  history: IHistoryService,
  meta: { discarded: boolean },
  committed: boolean,
  cleanup: () => void,
): void {
  cleanup();
  if (!meta.discarded && committed) history.stopCapturing();
}
