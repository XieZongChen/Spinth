import { useEffect, useMemo, useRef, useState } from 'react';
import { isEditableTarget } from '@spinth/core';
import { useDismissible } from '../../a11y/useDismissible';
import { isHostUiModalOpen } from '../../a11y/uiModal';
import { spinthCommands } from '../../store/commands';
import { useSpinthStore } from '../../store/spinthStore';
import { Icon } from '../Icon';
import {
  findActiveToolUsageHint,
  filterDiagramLibrary,
  type DiagramLibraryGroup,
  type DiagramLibraryItem,
} from './diagramLibraryData';

/** 左侧非模态图表库（docs/05-ui-and-platform/ui-layer.md）：搜索即过滤，点击卡片只切
 *  模式/默认子选项，不关闭面板——用户可以连续点选后直接到画布创建。 */
export function DiagramLibraryPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const selectedCount = useSpinthStore((s) => s.selectedCount);
  const richFormatState = useSpinthStore((s) => s.richFormatState);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const groups = useMemo(() => filterDiagramLibrary(query), [query]);
  const usageHint = findActiveToolUsageHint(cursorMode, toolOptions);

  // 只在从关到开时聚焦一次：父级重渲染换内联 onClose 不抢回输入框。
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useDismissible({
    open,
    shouldHandleEscape: () => {
      if (isHostUiModalOpen() || document.querySelector('[data-spinth-context-menu]')) return false;
      if (asideRef.current?.contains(document.activeElement)) return true;
      return (
        selectedCount === 0 &&
        richFormatState === null &&
        cursorMode === 'cursor' &&
        !isEditableTarget(document.activeElement)
      );
    },
    onEscape: (e) => {
      e.preventDefault();
      onClose();
    },
  });

  if (!open) return null;

  const pick = (item: DiagramLibraryItem): void => {
    if (item.action === 'bpmn-validate') {
      spinthCommands.setCursorMode('bpmn');
      spinthCommands.setDefaultToolOption('bpmn', 'action', 'validate');
      return;
    }
    if (item.optionKey && item.optionId) {
      spinthCommands.setDefaultToolOption(item.mode, item.optionKey, item.optionId);
    }
    spinthCommands.setCursorMode(item.mode);
  };

  const active = (item: DiagramLibraryItem): boolean => {
    if (item.action) return false;
    if (cursorMode !== item.mode) return false;
    if (!item.optionKey || !item.optionId) return true;
    return toolOptions[item.mode]?.[item.optionKey] === item.optionId;
  };

  return (
    <aside
      ref={asideRef}
      id="spinth-diagram-library"
      data-spinth-diagram-library=""
      aria-label="图表库"
      className="spinth-glass drawer-in fixed bottom-[4.375rem] left-4 top-[4.375rem] z-20 flex w-[16.25rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border text-ink max-[760px]:bottom-[4.125rem] max-[760px]:left-3 max-[760px]:top-[4.125rem] max-[760px]:max-w-[calc(100vw-1.5rem)] max-[640px]:bottom-[7.625rem]"
    >
      <div className="border-b border-edge p-2.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Icon
              name="search"
              size={14}
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ink-3"
            />
            <input
              ref={searchRef}
              type="search"
              aria-label="搜索图元"
              placeholder="搜索图元、泳道、网关…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 w-full rounded-lg border border-edge bg-surface pl-7 pr-7 text-xs text-ink placeholder:text-ink-3 outline-none transition-shadow focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 hover:bg-surface-glass-hover hover:text-ink"
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="关闭图表库"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-surface-glass-hover hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {groups.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-ink-3">
            没有匹配的图元，换个关键词试试。
          </p>
        ) : (
          groups.map((group) => (
            <LibraryGroup
              key={group.id}
              group={group}
              query={query}
              expandedGroups={expandedGroups}
              onToggle={() =>
                setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
              }
              active={active}
              onPick={pick}
            />
          ))
        )}
      </div>
      {usageHint && (
        <div className="border-t border-edge bg-surface-hover/60 px-3 py-2 text-2xs leading-4 text-ink-2">
          {usageHint.label}：{usageHint.hint}
        </div>
      )}
    </aside>
  );
}

function LibraryGroup({
  group,
  query,
  expandedGroups,
  onToggle,
  active,
  onPick,
}: {
  group: DiagramLibraryGroup;
  query: string;
  expandedGroups: Record<string, boolean>;
  onToggle: () => void;
  active: (item: DiagramLibraryItem) => boolean;
  onPick: (item: DiagramLibraryItem) => void;
}) {
  const expanded = query.trim().length > 0 || expandedGroups[group.id] === true;
  return (
    <section className="mb-1.5" aria-label={group.label}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-bold text-ink-2 hover:bg-surface-glass-hover hover:text-ink"
      >
        <Icon name={group.icon} size={14} />
        <span className="flex-1">{group.label}</span>
        <span className="text-3xs font-semibold text-ink-3">{group.items.length}</span>
        <Icon
          name="chevron-down"
          size={13}
          className={`transition-transform ${expanded ? '' : '-rotate-90'}`}
        />
      </button>
      {expanded && (
        <div className="mt-1 grid grid-cols-2 gap-1">
          {group.items.map((item) => {
            const isActive = active(item);
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={isActive}
                title={item.usageHint}
                onClick={() => onPick(item)}
                className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-center transition-colors ${
                  isActive
                    ? 'border-accent-fill bg-accent-soft text-ink'
                    : 'border-transparent text-ink-2 hover:border-edge hover:bg-surface-glass-hover hover:text-ink'
                }`}
              >
                {item.icon ? (
                  <Icon name={item.icon} size={18} />
                ) : (
                  <span className="text-2xs font-extrabold">
                    {item.text ?? item.label.slice(0, 2)}
                  </span>
                )}
                <span className="line-clamp-2 text-3xs font-semibold leading-3">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
