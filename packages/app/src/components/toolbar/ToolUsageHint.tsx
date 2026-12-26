import { useEffect, useRef, useState } from 'react';
import { announce } from '../../a11y/announcement';
import { useSpinthStore } from '../../store/spinthStore';

const WARNING_MS = 2600;

const LOCKED_HINT_TEXT = '元素已锁定，点击「解锁」或按 ⇧⌘L 解锁';

function formatHintText(raw: string): string {
  if (raw === '@locked') return LOCKED_HINT_TEXT;
  if (raw.startsWith('@locked-skip:')) return `已跳过 ${raw.slice(13)} 个锁定元素`;
  return raw;
}

function parseHintPayload(raw: string | undefined): { text: string; at: number } | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { text?: unknown; at?: unknown };
    if (typeof value?.text !== 'string' || typeof value?.at !== 'number') return null;
    if (value.text.trim().length === 0) return null;
    return { text: formatHintText(value.text), at: value.at };
  } catch {
    return null;
  }
}

/** 受限图元/锁定误操作警示：常态使用指引由图表库底栏与卡片 title 承载。 */
export function ToolUsageHint({ acceptInitial = false }: { acceptInitial?: boolean } = {}) {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const editable = useSpinthStore((s) => s.editable);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const payload = useSpinthStore((s) => s.defaultToolOptions['_hint']?.payload);
  const [warning, setWarning] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  // 挂载前 store 里可能还留着上一次的 payload；acceptInitial=false 时视为已消费，
  // acceptInitial=true 表示由本次实时提示触发懒挂载，首条必须立即展示
  const lastAtRef = useRef<number | null>(
    acceptInitial ? null : (parseHintPayload(payload)?.at ?? null),
  );

  useEffect(() => {
    if (!editable) {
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
  }, [payload, editable]);

  const toolKey = `${cursorMode}:${toolOptions[cursorMode]?.kind ?? ''}`;
  const prevToolKeyRef = useRef(toolKey);
  useEffect(() => {
    if (prevToolKeyRef.current === toolKey) return;
    prevToolKeyRef.current = toolKey;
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

  if (!editable || warning === null) return null;
  return (
    <div
      data-spinth-tool-hint=""
      className="pointer-events-none fixed left-1/2 top-[4.375rem] z-20 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border border-warning/40 bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning shadow-dock max-[760px]:top-[4.125rem]"
    >
      {warning}
    </div>
  );
}

export default ToolUsageHint;
