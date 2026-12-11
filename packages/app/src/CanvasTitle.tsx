import { useEffect, useRef, useState } from 'react';

const KEY_PREFIX = 'spinth:title:';

function readTitle(docId: string): string {
  try {
    return localStorage.getItem(KEY_PREFIX + docId) || docId;
  } catch {
    return docId;
  }
}

function writeTitle(docId: string, title: string): void {
  try {
    if (title === docId) localStorage.removeItem(KEY_PREFIX + docId);
    else localStorage.setItem(KEY_PREFIX + docId, title);
  } catch {
    // 隐私模式/配额满：标题仍在本会话内生效，刷新回落 docId
  }
}

/** 行内可编辑画布标题（docs/05-ui-and-platform/ui-layer.md）：默认显示 docId，
 *  自定义标题按文档写 localStorage；空串保存回落 docId。只读态纯文本。 */
export function CanvasTitle({ docId, editable }: { docId: string; editable: boolean }) {
  const [title, setTitle] = useState(() => readTitle(docId));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const refocusButtonRef = useRef(false);

  useEffect(() => {
    setTitle(readTitle(docId));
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
      buttonRef.current?.focus();
    }
  }, [editing]);

  const save = (): void => {
    const next = draft.trim() || docId;
    setTitle(next);
    writeTitle(docId, next);
    setEditing(false);
  };

  const start = (): void => {
    if (!editable) return;
    cancelledRef.current = false;
    refocusButtonRef.current = false;
    setDraft(title === docId ? '' : title);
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
        className="min-w-0 max-w-[16rem] truncate rounded-full bg-surface-hover px-2.5 py-0.5 text-xs font-bold text-ink-3"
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
          refocusButtonRef.current = true;
          save();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
      className="h-6 min-h-6 min-w-16 max-w-[16rem] rounded-md border border-accent-fill bg-surface px-1.5 text-xs font-bold text-ink outline-none"
    />
  ) : (
    <button
      ref={buttonRef}
      type="button"
      data-spinth-doc-id=""
      aria-label="编辑画布标题"
      title={title}
      onClick={start}
      className="min-h-6 min-w-0 max-w-[16rem] truncate rounded-full bg-surface-hover px-2.5 py-0.5 text-xs font-bold text-ink-3 transition-colors hover:text-ink"
    >
      {title}
    </button>
  );
}
