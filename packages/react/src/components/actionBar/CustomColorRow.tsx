import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

const HEX6 = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX6.test(value);
}

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return HEX6.test(withHash) ? withHash.toLowerCase() : null;
}

/** 轻量自定义取色行：原生取色器实时预览，hex 输入/确认才提交；非法草稿不写回。 */
export function CustomColorRow({
  value,
  onPreview,
  onCommit,
}: {
  value: string;
  onPreview: (hex: string) => void;
  onCommit: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(isHexColor(value) ? value.toLowerCase() : '');
  const lastSentRef = useRef<string | null>(isHexColor(value) ? value.toLowerCase() : null);

  useEffect(() => {
    const next = isHexColor(value) ? value.toLowerCase() : '';
    setDraft(next);
    lastSentRef.current = next || null;
  }, [value]);

  const commit = (raw: string): void => {
    const hex = normalizeHex(raw);
    if (hex) onCommit(hex);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      commit(draft);
      return;
    }
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      // roving focus 挂在面板上；输入框内方向键必须留给光标
      e.stopPropagation();
    }
  };

  const valid = isHexColor(draft);

  return (
    <div className="flex w-full items-center gap-1 border-t border-edge pt-1.5">
      <input
        type="color"
        aria-label="自定义颜色"
        value={valid ? draft : '#000000'}
        onChange={(e) => {
          const hex = e.target.value.toLowerCase();
          setDraft(hex);
          if (hex !== lastSentRef.current) {
            lastSentRef.current = hex;
            onPreview(hex);
          }
        }}
        className="h-6 w-6 shrink-0 cursor-pointer rounded-md border border-edge bg-transparent p-0"
      />
      <input
        type="text"
        size={7}
        aria-label="输入十六进制色值"
        aria-invalid={draft.length > 0 && !valid}
        placeholder="#RRGGBB"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const hex = normalizeHex(draft);
          if (!hex) {
            setDraft(isHexColor(value) ? value.toLowerCase() : '');
            return;
          }
          if (hex !== lastSentRef.current) {
            lastSentRef.current = hex;
            onPreview(hex);
          }
        }}
        onKeyDown={onKeyDown}
        className="h-6 w-14 min-w-0 flex-1 rounded-md border border-edge bg-surface px-1.5 text-xs text-ink outline-none focus:border-accent aria-[invalid=true]:border-danger"
      />
      <button
        type="button"
        aria-label="确认颜色"
        onClick={() => commit(draft)}
        className="h-6 shrink-0 rounded-md border border-edge bg-surface-hover px-2 text-xs font-semibold text-ink transition duration-100 hover:bg-surface-glass-hover active:scale-95"
      >
        确定
      </button>
    </div>
  );
}
