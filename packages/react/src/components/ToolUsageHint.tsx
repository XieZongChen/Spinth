import { useEffect, useRef, useState } from 'react';
import { announce } from '../a11y/announcement';
import { useSpinthStore } from '../store/spinthStore';
import { findActiveToolUsageHint } from './diagramLibraryData';

const WARNING_MS = 2600;

function parseHintPayload(raw: string | undefined): { text: string; at: number } | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { text?: unknown; at?: unknown };
    if (typeof value?.text !== 'string' || typeof value?.at !== 'number') return null;
    if (value.text.trim().length === 0) return null;
    return { text: value.text, at: value.at };
  } catch {
    return null;
  }
}

/** 受限图元使用指引 + 误操作警示（chart library / 顶部胶囊共用 usageHint 事实源）。 */
export function ToolUsageHint() {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const editable = useSpinthStore((s) => s.editable);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const payload = useSpinthStore((s) => s.defaultToolOptions['_hint']?.payload);
  const [warning, setWarning] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  // 挂载前 store 里可能还留着上一次的 payload；已有 at 视为已消费，只响应挂载后的新提示
  const lastAtRef = useRef<number | null>(parseHintPayload(payload)?.at ?? null);

  useEffect(() => {
    if (!editable || cursorMode === 'cursor') {
      setWarning(null);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const data = parseHintPayload(payload);
    if (!data || data.at === lastAtRef.current) return;
    lastAtRef.current = data.at;
    setWarning(data.text);
    announce(data.text);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setWarning(null);
    }, WARNING_MS);
  }, [payload, editable, cursorMode]);

  const toolKey = `${cursorMode}:${toolOptions[cursorMode]?.kind ?? ''}`;
  useEffect(() => {
    setWarning(null);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [toolKey]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const usage = editable ? findActiveToolUsageHint(cursorMode, toolOptions) : null;
  const activeWarning = cursorMode === 'cursor' ? null : warning;
  if (!editable || (!activeWarning && !usage)) return null;
  const warningMode = activeWarning !== null;
  return (
    <div
      data-spinth-tool-hint=""
      className={`pointer-events-none fixed left-1/2 top-16 z-20 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-dock ${
        warningMode
          ? 'border-warning/40 bg-warning-soft text-warning'
          : 'border-edge bg-surface text-ink-2'
      }`}
    >
      {warningMode ? activeWarning : `${usage!.label}：${usage!.hint}`}
    </div>
  );
}

export default ToolUsageHint;
