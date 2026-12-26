import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Tooltip } from '../components/feedback/Tooltip';
import { BOARDS_CHANGED_EVENT, readBoardTitle, renameBoard } from './boardRegistry';

/** 行内可编辑画布标题（docs/05-ui-and-platform/ui-layer.md）：默认显示 docId，
 *  自定义标题按文档写 localStorage；空串保存回落 docId。只读态纯文本。 */
export function CanvasTitle({ docId, editable }: { docId: string; editable: boolean }) {
  const [title, setTitle] = useState(() => readBoardTitle(docId));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [editWidth, setEditWidth] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const refocusButtonRef = useRef(false);

  useEffect(() => {
    setTitle(readBoardTitle(docId));
    const sync = (): void => setTitle(readBoardTitle(docId));
    window.addEventListener(BOARDS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(BOARDS_CHANGED_EVENT, sync);
  }, [docId]);

  useEffect(() => {
    document.title = `${title} · spinth`;
  }, [title]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    // 按钮在编辑期未挂载：等退出编辑提交后再回焦。
    if (refocusButtonRef.current) {
      refocusButtonRef.current = false;
      const raf = requestAnimationFrame(() => buttonRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [editing]);

  const save = (): void => {
    const next = draft.trim() || docId;
    setTitle(renameBoard(docId, next).title);
    setEditing(false);
  };

  const start = (): void => {
    if (!editable) return;
    const w = buttonRef.current?.getBoundingClientRect().width ?? 0;
    setEditWidth(Math.max(96, Math.ceil(w)));
    cancelledRef.current = false;
    refocusButtonRef.current = false;
    setDraft(title);
    setEditing(true);
  };

  const cancel = (): void => {
    cancelledRef.current = true;
    refocusButtonRef.current = true;
    setEditing(false);
  };

  if (!editable) {
    return (
      <span
        data-spinth-doc-id=""
        className="inline-flex h-8 min-w-0 max-w-[16rem] items-center truncate rounded-[10px] bg-surface-hover px-2.5 text-xs font-bold text-ink-3"
        title={title}
      >
        {title}
      </span>
    );
  }

  return editing ? (
    <input
      ref={inputRef}
      type="text"
      maxLength={64}
      aria-label="画布标题"
      value={draft}
      placeholder={docId}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (cancelledRef.current) {
          cancelledRef.current = false;
          return;
        }
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          refocusButtonRef.current = true;
          save();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
      style={editWidth ? { width: editWidth } : undefined}
      className="h-8 min-w-[6rem] max-w-[16rem] rounded-[10px] border border-accent-fill bg-surface px-2.5 text-xs font-bold text-ink outline-none"
    />
  ) : (
    <Tooltip label={title === docId ? '点击重命名画布' : `${title}（点击重命名）`}>
      <button
        ref={buttonRef}
        type="button"
        data-spinth-doc-id=""
        aria-label="编辑画布标题"
        onClick={start}
        className="group inline-flex h-8 min-w-[6rem] max-w-[16rem] items-center gap-1.5 rounded-[10px] bg-surface-hover px-2.5 text-xs font-bold text-ink-3 transition-colors hover:text-ink"
      >
        <span className="truncate">{title}</span>
        <Icon
          name="pen"
          size={11}
          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70"
        />
      </button>
    </Tooltip>
  );
}
