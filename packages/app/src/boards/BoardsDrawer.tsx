import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { UI_MODAL_ATTR } from '../a11y/uiModal';
import { useDismissible } from '../a11y/useDismissible';
import { useFocusTrap } from '../a11y/useFocusTrap';
import { deletePersistedDoc, listPersistedDocIds } from '@spinth/core/host';
import {
  reconcileBoards,
  readBoards,
  removeBoardMeta,
  renameBoard,
  touchBoard,
  writeBoards,
  type IBoardMeta,
} from './boardRegistry';
import { docUrl } from '../siteBase';

interface Props {
  open: boolean;
  currentDocId: string;
  editable: boolean;
  onClose: (focusTrigger: boolean) => void;
  /** 当前画布删除前释放 Board（App 双 rAF 等 IDB close） */
  onReleaseCurrentBoard: () => Promise<void>;
  /** 删除失败恢复 Board */
  onResumeCurrentBoard: () => void;
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(ts).toLocaleDateString();
}

export function BoardsDrawer({
  open,
  currentDocId,
  editable,
  onClose,
  onReleaseCurrentBoard,
  onResumeCurrentBoard,
}: Props) {
  const [boards, setBoards] = useState<IBoardMeta[]>([]);
  const [query, setQuery] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const renameCancelledRef = useRef(false);
  const renameIdRef = useRef(renameId);
  renameIdRef.current = renameId;
  const confirmIdRef = useRef(confirmId);
  confirmIdRef.current = confirmId;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const ids = await listPersistedDocIds();
        if (cancelled) return;
        const next = reconcileBoards(readBoards(), ids, currentDocId);
        writeBoards(next);
        setBoards(next);
      } catch {
        if (!cancelled) setBoards(reconcileBoards(readBoards(), null, currentDocId));
      }
    })();
    touchBoard(currentDocId);
    setQuery('');
    setRenameId(null);
    setConfirmId(null);
    setError(null);
    requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      cancelled = true;
    };
  }, [open, currentDocId]);

  useDismissible({
    open,
    onEscape: (e) => {
      e.preventDefault();
      if (renameIdRef.current !== null) {
        // 窗口 capture 阶段已截获 Escape：同步置取消标记，防 input 卸载/失焦误提交
        renameCancelledRef.current = true;
        setRenameId(null);
        return;
      }
      if (confirmIdRef.current !== null) {
        setConfirmId(null);
        return;
      }
      onClose(true);
    },
  });
  useFocusTrap(dialogRef, open);

  if (!open) return null;
  const filtered = boards.filter(
    (b) =>
      b.title.toLowerCase().includes(query.trim().toLowerCase()) ||
      b.docId.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const startRename = (b: IBoardMeta): void => {
    renameCancelledRef.current = false;
    setRenameId(b.docId);
    setDraft(b.title === b.docId ? '' : b.title);
  };
  const commitRename = (b: IBoardMeta): void => {
    const next = renameBoard(b.docId, draft);
    setBoards((list) => list.map((it) => (it.docId === b.docId ? next : it)));
    setRenameId(null);
  };
  const remove = async (b: IBoardMeta): Promise<void> => {
    setBusy(true);
    setError(null);
    const isCurrent = b.docId === currentDocId;
    try {
      if (isCurrent) await onReleaseCurrentBoard();
      await deletePersistedDoc(b.docId);
      removeBoardMeta(b.docId);
      const rest = boards.filter((it) => it.docId !== b.docId);
      if (isCurrent) {
        const next = rest[0]?.docId ?? crypto.randomUUID().slice(0, 8);
        window.location.assign(docUrl(next));
        return;
      }
      setBoards(rest);
    } catch (err) {
      if (isCurrent) onResumeCurrentBoard();
      setError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setBusy(false);
      setConfirmId(null);
    }
  };

  return (
    <div
      className="backdrop-in fixed inset-0 z-40 flex items-center justify-center bg-backdrop p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose(true);
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="我的画布"
        {...{ [UI_MODAL_ATTR]: '' }}
        data-spinth-boards-drawer=""
        className="bg-surface border-edge shadow-pop modal-in flex max-h-[calc(100dvh-4rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border text-ink"
      >
        <header className="flex items-center gap-2 border-b border-edge px-3 py-2">
          <h2 className="flex-1 text-sm font-bold text-ink">我的画布</h2>
          <button
            type="button"
            aria-label="关闭我的画布"
            onClick={() => onClose(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-surface-glass-hover hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="flex gap-2 border-b border-edge p-3">
          <input
            ref={searchRef}
            aria-label="搜索画布"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索标题或 docId"
            className="h-8 min-w-0 flex-1 rounded-md border border-edge bg-surface px-2 text-xs text-ink placeholder:text-ink-3 outline-none transition-shadow focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
          <button
            type="button"
            onClick={() => window.location.assign(docUrl(crypto.randomUUID().slice(0, 8)))}
            className="h-8 shrink-0 rounded-md bg-accent-fill px-2 text-xs font-semibold text-on-accent"
          >
            新建空白画布
          </button>
        </div>
        {error && <p className="px-3 pt-2 text-xs text-danger-ink">{error}</p>}
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {filtered.map((b) => {
            const current = b.docId === currentDocId;
            const locked = current && !editable;
            return (
              <li
                key={b.docId}
                className={`mb-1 rounded-lg border px-2 py-2 ${current ? 'border-accent/50 bg-accent-soft/40' : 'border-transparent hover:bg-surface-glass-hover'}`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={current || busy}
                    onClick={() => window.location.assign(docUrl(b.docId))}
                    className="min-w-0 flex-1 text-left disabled:cursor-default"
                  >
                    <span className="block truncate text-xs font-bold text-ink">{b.title}</span>
                    <span className="block truncate text-3xs text-ink-3">
                      {b.docId} · {relativeTime(b.updatedAt)}
                    </span>
                  </button>
                  {current && (
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 text-3xs font-semibold text-accent-ink">
                      当前
                    </span>
                  )}
                  {renameId === b.docId ? (
                    <input
                      aria-label="重命名画布"
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={() => {
                        if (renameCancelledRef.current) {
                          renameCancelledRef.current = false;
                          return;
                        }
                        commitRename(b);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') commitRename(b);
                        else if (e.key === 'Escape') {
                          renameCancelledRef.current = true;
                          e.preventDefault();
                          setRenameId(null);
                        }
                      }}
                      className="h-7 w-28 rounded border border-edge bg-surface px-1 text-xs"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={locked || busy}
                      onClick={() => startRename(b)}
                      className="rounded px-1.5 py-0.5 text-3xs text-ink-2 hover:bg-surface-glass-hover disabled:opacity-40"
                    >
                      重命名
                    </button>
                  )}
                  {confirmId === b.docId ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(b)}
                        className="rounded bg-danger-soft px-1.5 py-0.5 text-3xs font-semibold text-danger-ink"
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="rounded px-1.5 py-0.5 text-3xs text-ink-2"
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={locked || busy}
                      onClick={() => setConfirmId(b.docId)}
                      className="rounded px-1.5 py-0.5 text-3xs text-danger-ink hover:bg-danger-soft disabled:opacity-40"
                    >
                      删除
                    </button>
                  )}
                </div>
                {locked && <p className="mt-1 text-3xs text-ink-3">只读画布不可重命名或删除</p>}
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="px-2 py-6 text-center text-xs text-ink-3">没有匹配的画布</li>
          )}
        </ul>
      </section>
    </div>
  );
}
