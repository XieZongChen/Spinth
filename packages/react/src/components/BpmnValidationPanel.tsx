import { useEffect, useMemo } from 'react';
import type { IBpmnValidationIssue } from '@spinth/core';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';
import { Icon } from './Icon';

interface IValidationPayload {
  issues: IBpmnValidationIssue[];
  checkedAt: number;
}

function parsePayload(raw: string | undefined): IValidationPayload | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const issues = (value as { issues?: unknown }).issues;
    if (!Array.isArray(issues)) return null;
    return {
      issues: issues as IBpmnValidationIssue[],
      checkedAt: Number((value as { checkedAt?: unknown }).checkedAt ?? 0),
    };
  } catch {
    return null;
  }
}

/**
 * BPMN 可选校验面板（docs/04-widgets-and-diagrams/bpmn.md）：只读 defaultToolOptions 的
 * validation JSON，不新增公共 API。0 条显示通过轻提示条；多条为可点列表，
 * 点击经 focus 动作选中定位；Esc / 关闭清空。data-spinth-ui 让全局快捷键
 * 在面板内静默，390px 由 max-w 钳制。
 */
export function BpmnValidationPanel() {
  const raw = useSpinthStore((s) => s.defaultToolOptions['bpmn']?.validation);
  const payload = useMemo(() => parsePayload(raw), [raw]);
  const close = (): void =>
    spinthCommands.setDefaultToolOption('bpmn', 'action', 'clear-validation');

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // close 是每渲染重建的箭头；payload 变化即重挂，闭包拿到当前 store 命令
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload]);

  if (!payload) return null;
  const issues = payload.issues;
  const closeButton = (
    <button
      type="button"
      aria-label="关闭校验提示"
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-surface-hover hover:text-ink"
      onClick={close}
    >
      ×
    </button>
  );

  return (
    <div
      data-spinth-ui=""
      data-spinth-bpmn-validation=""
      className="absolute top-3 right-3 z-30 flex w-max max-w-[calc(100vw-24px)] flex-col gap-1 rounded-xl border border-edge bg-surface/95 px-3 py-2 text-xs text-ink shadow-pop"
    >
      {issues.length === 0 ? (
        <div role="status" aria-live="polite" className="flex items-center gap-2">
          <Icon name="bpmn-check" size={14} className="text-tool-shape-ink" />
          <span>BPMN 校验通过（0 条提示）</span>
          {closeButton}
        </div>
      ) : (
        <div role="dialog" aria-label="BPMN 校验" className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">BPMN 校验（{issues.length} 条提示）</span>
            {closeButton}
          </div>
          <ul className="max-h-[50vh] space-y-0.5 overflow-y-auto">
            {issues.map((issue, index) => (
              <li key={`${issue.rule}-${index}`}>
                {issue.widgetIds.length > 0 ? (
                  <button
                    type="button"
                    data-spinth-bpmn-validation-issue=""
                    className="w-full rounded px-1.5 py-1 text-left break-words text-ink-2 hover:bg-surface-hover hover:text-ink"
                    onClick={() =>
                      spinthCommands.setDefaultToolOption('bpmn', 'focus', String(index))
                    }
                  >
                    {issue.message}
                  </button>
                ) : (
                  <span
                    data-spinth-bpmn-validation-static=""
                    className="block px-1.5 py-1 break-words text-ink-2"
                  >
                    {issue.message}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
