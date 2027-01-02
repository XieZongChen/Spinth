import { useEffect, useRef, useState } from 'react';
import { announce } from '../../a11y/announcement';
import { useSpinthStore } from '../../store/spinthStore';

const WARNING_MS = 2600;

const LOCKED_HINT_TEXT = '元素已锁定，点击「解锁」或按 ⇧⌘L 解锁';

interface IActiveHint {
  text: string;
  at: number;
  isLock: boolean;
}

function formatHintText(raw: string): string {
  if (raw === '@locked') return LOCKED_HINT_TEXT;
  if (raw.startsWith('@locked-skip:')) return `已跳过 ${raw.slice(13)} 个锁定元素`;
  return raw;
}

function parseHintPayload(raw: string | undefined): IActiveHint | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { text?: unknown; at?: unknown };
    if (typeof value?.text !== 'string' || typeof value?.at !== 'number') return null;
    if (value.text.trim().length === 0) return null;
    return {
      text: formatHintText(value.text),
      at: value.at,
      isLock: value.text === '@locked' || value.text.startsWith('@locked-skip:'),
    };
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
  const selectedIds = useSpinthStore((s) => s.selectedIds);
  const lockedOnly = useSpinthStore((s) => s.actionBar.schema?.lockedOnly === true);
  const [activeHint, setActiveHint] = useState<IActiveHint | null>(null);
  // 挂载前 store 里可能还留着上一次的 payload；acceptInitial=false 时视为已消费，
  // acceptInitial=true 表示由本次实时提示触发懒挂载，首条必须立即展示
  const lastAtRef = useRef<number | null>(
    acceptInitial ? null : (parseHintPayload(payload)?.at ?? null),
  );
  const prevSelectedIdsRef = useRef(selectedIds);
  const prevLockedOnlyRef = useRef(lockedOnly);

  useEffect(() => {
    if (!editable) {
      setActiveHint(null);
      return;
    }
    const data = parseHintPayload(payload);
    if (!data || data.at === lastAtRef.current) return;
    lastAtRef.current = data.at;
    setActiveHint(data);
    announce(data.text);
  }, [payload, editable]);

  // 独立计时 effect：StrictMode 双挂载时 cleanup 清掉首个 timer 后，第二次 setup 仍会重新计时。
  useEffect(() => {
    if (!editable || activeHint === null) return;
    const timer = window.setTimeout(() => {
      setActiveHint((cur) => (cur?.at === activeHint.at ? null : cur));
    }, WARNING_MS);
    return () => window.clearTimeout(timer);
  }, [activeHint, editable]);

  // 锁定提示展示期间：换选区或解锁（lockedOnly: true → false）立即收起。
  useEffect(() => {
    const selectionChanged =
      prevSelectedIdsRef.current.length !== selectedIds.length ||
      prevSelectedIdsRef.current.some((id, i) => id !== selectedIds[i]);
    const unlocked = prevLockedOnlyRef.current && !lockedOnly;
    prevSelectedIdsRef.current = selectedIds;
    prevLockedOnlyRef.current = lockedOnly;
    if (activeHint?.isLock && (selectionChanged || unlocked)) setActiveHint(null);
  }, [selectedIds, lockedOnly, activeHint]);

  const toolKey = `${cursorMode}:${toolOptions[cursorMode]?.kind ?? ''}`;
  const prevToolKeyRef = useRef(toolKey);
  useEffect(() => {
    if (prevToolKeyRef.current === toolKey) return;
    prevToolKeyRef.current = toolKey;
    setActiveHint(null);
  }, [toolKey]);

  if (!editable || activeHint === null) return null;
  return (
    <div
      data-spinth-tool-hint=""
      className="pointer-events-none fixed left-1/2 top-[4.375rem] z-20 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border border-warning/40 bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning shadow-dock max-[760px]:top-[4.125rem]"
    >
      {activeHint.text}
    </div>
  );
}

export default ToolUsageHint;
