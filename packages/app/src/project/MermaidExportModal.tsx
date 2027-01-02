import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { UI_MODAL_ATTR } from '../a11y/uiModal';
import { spinthCommands } from '../store/commands';
import { useFocusTrap } from '../a11y/useFocusTrap';
import { useSpinthStore } from '../store/spinthStore';
import { type IMermaidExportResult, type MermaidExportScope } from '@spinth/core/host';
import {
  MERMAID_DIAGRAM_LABELS,
  mermaidErrorMessage,
  mermaidWarningText,
} from './mermaidUiMessages';
import { downloadBlob } from './projectMenuFile';

export interface MermaidExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function MermaidExportModal({ open, onClose }: MermaidExportModalProps) {
  const hasSelection = useSpinthStore((s) => s.selectedIds.length > 0);
  const [scope, setScope] = useState<MermaidExportScope>('auto');
  const [includeStyles, setIncludeStyles] = useState(false);
  const [result, setResult] = useState<IMermaidExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  useFocusTrap(dialogRef, open);

  const effectiveScope: MermaidExportScope = hasSelection
    ? scope === 'auto'
      ? 'selection'
      : scope
    : 'all';

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCopied(false);
    void spinthCommands
      .exportMermaid({ scope: effectiveScope, includeStyles })
      .then((res) => {
        if (cancelled) return;
        setResult(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setResult(null);
        setError(mermaidErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveScope, includeStyles]);

  if (!open) return null;

  const handleCopy = async (): Promise<void> => {
    if (!result?.code) return;
    try {
      await navigator.clipboard.writeText(result.code);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    } catch {
      setError('复制失败，请手动选中代码复制');
    }
  };

  const handleDownload = (): void => {
    if (!result?.code) return;
    const blob = new Blob([result.code], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `spinth-${result.diagramType}.mmd`);
  };

  return createPortal(
    <div
      {...{ [UI_MODAL_ATTR]: '' }}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-4 backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="spinth-mermaid-export-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-y-auto rounded-2xl border border-edge bg-surface p-5 text-ink shadow-pop"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="spinth-mermaid-export-title" className="text-base font-semibold text-ink">
              导出 Mermaid
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              将当前选区或整个画布转换为标准 Mermaid 源码，可直接粘贴到 Markdown 文档
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-surface-glass-hover hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {hasSelection ? (
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'selection', label: '仅当前选区' },
                  { id: 'all', label: '整张画布' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={(scope === 'auto' ? 'selection' : scope) === opt.id}
                  onClick={() => setScope(opt.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    (scope === 'auto' ? 'selection' : scope) === opt.id
                      ? 'border-accent-fill bg-accent-fill/12 text-accent-ink'
                      : 'border-edge bg-surface-glass text-ink-2 hover:bg-surface-glass-hover'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs font-medium text-ink-2">导出范围：整张画布</span>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
            <input
              type="checkbox"
              checked={includeStyles}
              onChange={(e) => setIncludeStyles(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-edge accent-accent-fill"
            />
            附带节点颜色（style）
          </label>
        </div>

        <textarea
          aria-label="导出的 Mermaid 代码"
          readOnly
          value={result?.code ?? ''}
          rows={11}
          className="mt-3 w-full flex-1 resize-y rounded-xl border border-edge bg-canvas p-3 font-mono text-xs leading-5 text-ink focus:outline-none"
        />

        {result && (
          <div
            role="status"
            className="mt-3 rounded-xl border border-edge bg-surface-glass px-3 py-2 text-xs text-ink-2"
          >
            <span>
              导出图种：<strong>{MERMAID_DIAGRAM_LABELS[result.diagramType]}</strong>（共导出{' '}
              {result.exportedCount} 项）
            </span>
            {result.warnings.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-3">
                {result.warnings.map((w, idx) => (
                  <li key={idx}>{mermaidWarningText(w)}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger-ink/30 bg-danger-ink/10 px-3 py-2 text-xs text-danger-ink"
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-2 text-xs font-medium text-ink-2 hover:bg-surface-glass-hover"
          >
            关闭
          </button>
          <button
            type="button"
            disabled={!result?.code}
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-xl border border-edge bg-surface-glass px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-glass-hover disabled:opacity-50"
          >
            <Icon name="download" size={14} />
            下载 .mmd
          </button>
          <button
            type="button"
            disabled={!result?.code}
            onClick={() => void handleCopy()}
            className="flex items-center gap-1.5 rounded-xl bg-accent-fill px-4 py-2 text-xs font-semibold text-on-accent transition hover:bg-accent-fill-hover disabled:opacity-50"
          >
            <Icon name={copied ? 'check' : 'copy'} size={14} />
            {copied ? '已复制' : '复制代码'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
