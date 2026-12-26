import { useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';
import { type TemplateId } from '@spinth/core/host';

const TEMPLATES: Array<{ id: TemplateId; label: string; icon: IconName }> = [
  { id: 'flowchart', label: '标准流程图', icon: 'shape' },
  { id: 'mindmap', label: '思维导图', icon: 'mindmap' },
  { id: 'orgchart', label: '组织架构', icon: 'orgchart' },
  { id: 'sequence', label: 'UML 时序', icon: 'sequence' },
  { id: 'uml-er', label: '类图与 ER', icon: 'uml' },
  { id: 'bpmn', label: 'BPMN 流程', icon: 'bpmn' },
];

/** 空画布引导 + 6 类模板卡：创作工具激活时整层透传指针，不吞画布手势。 */
export function EmptyCanvasTemplates() {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const [busy, setBusy] = useState<TemplateId | null>(null);
  const interactive = cursorMode === 'cursor' || cursorMode === 'hand';

  const apply = async (id: TemplateId): Promise<void> => {
    if (busy) return;
    setBusy(id);
    try {
      await spinthCommands.applyTemplate(id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      data-spinth-empty-hint=""
      className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-4"
    >
      <div className="spinth-glass flex max-h-[calc(100dvh-9rem)] max-w-[calc(100vw-2rem)] flex-col items-center gap-2 overflow-y-auto rounded-2xl border px-4 py-3 text-center">
        <div aria-hidden className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-ink-2">空画布</p>
          <p className="text-xs leading-5 text-ink-3">
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              W
            </kbd>{' '}
            组件轮盘 ·{' '}
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              R
            </kbd>{' '}
            拖出图形 ·{' '}
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              S
            </kbd>{' '}
            便签 ·{' '}
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              D
            </kbd>{' '}
            图表库 ·{' '}
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              L
            </kbd>{' '}
            连线 ·{' '}
            <kbd className="rounded border border-edge bg-surface-hover px-1 py-0.5 font-ui text-3xs leading-none font-bold text-ink-2">
              P
            </kbd>{' '}
            画笔
          </p>
        </div>
        <div
          className={`grid grid-cols-2 gap-1.5 transition-opacity sm:grid-cols-3 ${interactive ? 'pointer-events-auto' : 'opacity-60'}`}
        >
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              data-spinth-template={t.id}
              disabled={busy !== null}
              onClick={() => void apply(t.id)}
              className="group flex min-h-14 w-28 flex-col items-center justify-center gap-0.5 rounded-lg border border-edge bg-surface px-2 py-1 text-2xs font-semibold text-ink-2 transition hover:border-accent/60 hover:bg-surface-hover hover:text-ink active:scale-95 disabled:opacity-50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-surface-hover text-ink-2 transition-colors group-hover:bg-accent-soft group-hover:text-accent-ink">
                <Icon name={t.icon} size={16} strokeWidth={2} />
              </span>
              {busy === t.id ? '加载中…' : t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
