import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { UI_MODAL_ATTR } from '../a11y/uiModal';
import { spinthCommands } from '../store/commands';
import { useFocusTrap } from '../a11y/useFocusTrap';
import { useSpinthStore } from '../store/spinthStore';
import {
  type IMermaidPreviewResult,
  type MermaidDirection,
  type MermaidStylePreset,
} from '@spinth/core/host';
import {
  MERMAID_DIAGRAM_LABELS,
  MERMAID_EXAMPLES,
  mermaidErrorMessage,
  mermaidWarningText,
} from './mermaidUiMessages';

export interface MermaidImportModalProps {
  open: boolean;
  onClose: () => void;
}

const PRESET_OPTIONS: ReadonlyArray<{ id: MermaidStylePreset; label: string; hint: string }> = [
  { id: 'semantic', label: '柔和语义', hint: '按节点角色套用 Spinth 柔和语义色板' },
  { id: 'minimal', label: '极简工程', hint: '纯白工程卡片与轻边框，适合文档打印' },
  { id: 'preserve', label: '保留原样', hint: '优先沿用源码中的 style / classDef 配色' },
];

export function MermaidImportModal({ open, onClose }: MermaidImportModalProps) {
  const editable = useSpinthStore((s) => s.editable);
  const [source, setSource] = useState(MERMAID_EXAMPLES[0]!.code);
  const [preset, setPreset] = useState<MermaidStylePreset>('semantic');
  const [respectExplicitStyles, setRespectExplicitStyles] = useState(true);
  const [directionOverride, setDirectionOverride] = useState<'auto' | MermaidDirection>('auto');
  const [preview, setPreview] = useState<IMermaidPreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** 首次打开 / 切示例 / 读文件走即时预览（0ms），仅手动编辑走防抖 */
  const immediatePreviewRef = useRef(true);

  useFocusTrap(dialogRef, open);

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
    if (!open) {
      immediatePreviewRef.current = true;
      return;
    }
    let cancelled = false;
    const run = (): void => {
      if (!source.trim()) {
        setPreview(null);
        setError(null);
        return;
      }
      void spinthCommands
        .previewMermaid(source)
        .then((res) => {
          if (cancelled) return;
          setPreview(res);
          setError(null);
        })
        .catch((err) => {
          if (cancelled) return;
          setPreview(null);
          setError(mermaidErrorMessage(err));
        });
    };

    if (immediatePreviewRef.current) {
      immediatePreviewRef.current = false;
      run();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(run, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, source]);

  if (!open) return null;

  const handleImport = async (): Promise<void> => {
    if (!editable || busy || !source.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await spinthCommands.importMermaid(source, {
        stylePreset: preset,
        respectExplicitStyles,
        directionOverride: directionOverride === 'auto' ? undefined : directionOverride,
      });
      onClose();
    } catch (err) {
      setError(mermaidErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const applyImmediateSource = (next: string): void => {
    immediatePreviewRef.current = true;
    setError(null);
    setSource(next);
  };

  const handleFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const text = await file.text();
      applyImmediateSource(text);
    } catch {
      setError('读取文件失败，请确认文件为 UTF-8 文本格式');
    }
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
        aria-labelledby="spinth-mermaid-import-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-y-auto rounded-2xl border border-edge bg-surface p-5 text-ink shadow-pop"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="spinth-mermaid-import-title" className="text-base font-semibold text-ink">
              导入 Mermaid
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              本地离线解析，自动布局并按 Spinth 规范优化配色与连线（支持一步撤销）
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

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {MERMAID_EXAMPLES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => applyImmediateSource(ex.code)}
              className="rounded-lg border border-edge bg-surface-glass px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-surface-glass-hover hover:text-ink"
            >
              {ex.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ml-auto flex items-center gap-1 rounded-lg border border-edge bg-surface-glass px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-surface-glass-hover hover:text-ink"
          >
            <Icon name="upload" size={14} />从 .mmd / .md 读取
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mmd,.mermaid,.md,.txt,text/plain,text/markdown"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        <textarea
          aria-label="Mermaid 源码"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          spellCheck={false}
          rows={10}
          placeholder="粘贴 Mermaid 代码（支持 flowchart / sequenceDiagram / mindmap / classDiagram / erDiagram，或含 ```mermaid 的 Markdown）"
          className="mt-3 w-full flex-1 resize-y rounded-xl border border-edge bg-canvas p-3 font-mono text-xs leading-5 text-ink focus:border-accent-fill focus:outline-none"
        />

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <span className="text-xs font-medium text-ink-2">样式优化预设</span>
            <div className="mt-1.5 flex gap-1.5">
              {PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  aria-pressed={preset === opt.id}
                  onClick={() => setPreset(opt.id)}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    preset === opt.id
                      ? 'border-accent-fill bg-accent-fill/12 text-accent-ink'
                      : 'border-edge bg-surface-glass text-ink-2 hover:bg-surface-glass-hover'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2">
            {(preview?.diagramType === 'flowchart' ||
              preview?.diagramType === 'class' ||
              preview?.diagramType === 'er') && (
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="spinth-mermaid-dir" className="text-xs font-medium text-ink-2">
                  布局方向
                </label>
                <select
                  id="spinth-mermaid-dir"
                  value={directionOverride}
                  onChange={(e) =>
                    setDirectionOverride(e.target.value as 'auto' | MermaidDirection)
                  }
                  className="rounded-lg border border-edge bg-surface-glass px-2 py-1 text-xs text-ink"
                >
                  <option value="auto">跟随源码</option>
                  <option value="TD">自上而下 (TD)</option>
                  <option value="LR">从左到右 (LR)</option>
                  <option value="BT">自下而上 (BT)</option>
                  <option value="RL">从右到左 (RL)</option>
                </select>
              </div>
            )}

            {preset !== 'preserve' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
                <input
                  type="checkbox"
                  checked={respectExplicitStyles}
                  onChange={(e) => setRespectExplicitStyles(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-edge accent-accent-fill"
                />
                保留源码中的显式 style / classDef 配色
              </label>
            )}
          </div>
        </div>

        {preview && !error && (
          <div
            role="status"
            className="mt-3 rounded-xl border border-edge bg-surface-glass px-3 py-2 text-xs text-ink-2"
          >
            <span>
              已识别：<strong>{MERMAID_DIAGRAM_LABELS[preview.diagramType]}</strong>（
              {preview.nodeCount} 个节点，{preview.edgeCount} 条关系）
            </span>
            {preview.warnings.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-3">
                {preview.warnings.map((w, idx) => (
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
            取消
          </button>
          <button
            type="button"
            disabled={!editable || busy || !source.trim() || error !== null}
            onClick={() => void handleImport()}
            className="rounded-xl bg-accent-fill px-4 py-2 text-xs font-semibold text-on-accent transition hover:bg-accent-fill-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? '正在导入…' : '导入到画布'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
