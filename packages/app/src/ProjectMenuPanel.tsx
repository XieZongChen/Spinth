import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Icon, UI_MODAL_ATTR, useRovingFocus, useSpinthStore } from '@spinth/react';
import { spinthCommands } from '@spinth/react';
import { type IProjectImportResult, type IProjectWarning } from '@spinth/react';
import { docUrl } from './siteBase';
import { ERROR_MESSAGES, downloadBlob, messageOf, warningText } from './projectMenuFile';

/**
 * 项目菜单（docs/02-data-and-storage/project-file.md）：顶栏「导出项目 / 导入项目」入口。
 * busy/error 是组件本地状态（§5.3：不新增 zustand 状态）；core 错误只消费
 * code 映射中文提示，不解析 message；详情 console.error 记录。
 * warning 消费：导出/导入结果的 warning 必须到达用户——导出有
 * warning 时保持菜单打开展示；导入有 warning 时不自动导航，用户确认后再打开。
 */

/** 受控开合（docs/02-data-and-storage/data-engine.md D7）：open 由 App 持有——存储面板「打开项目菜单」共用同一开合源 */
export interface ProjectMenuPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClose: () => void;
  anchorRect: () => DOMRect | null;
}

export function ProjectMenuPanel({
  open,
  onOpenChange,
  onClose,
  anchorRect,
}: ProjectMenuPanelProps) {
  const docState = useSpinthStore((s) => s.docState);
  const editable = useSpinthStore((s) => s.editable);
  const gridSnap = useSpinthStore((s) => s.gridSnap);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 导出结果 warning（导出后留在菜单内展示，用户手动关闭） */
  const [exportWarnings, setExportWarnings] = useState<IProjectWarning[]>([]);
  /** 导入成功但需用户确认（任何 warning：外链/flush 等）——保留到导航或新导入 */
  const [pendingImport, setPendingImport] = useState<{
    docId: string;
    warnings: IProjectWarning[];
  } | null>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // §9.2：docState 未 synced / 初始化失败时禁用；忙碌中同样禁用
  const ready = docState === 'synced';
  const disabled = !ready || busy !== null;

  // 面板定位（§9.4）：左上岛内左对齐锚点按钮，再钳制到视口 [8, vw-width-8]；
  // maxHeight + overflowY 纵向兜底（同 StorageStatusButton）：warning / 导入确认叠加时内部滚动
  useLayoutEffect(() => {
    if (!open) return;
    const rect = anchorRect();
    if (!rect) return;
    const top = rect.bottom + 6;
    const vw = window.innerWidth;
    const width = Math.min(320, vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    setPanelStyle({
      position: 'fixed',
      top,
      left,
      width: `${width}px`,
      maxHeight: `calc(100dvh - ${Math.round(top) + 8}px)`,
      overflowY: 'auto',
    });
  }, [open]);

  // 关闭即清旧错误/导出提示（开合是新的操作上下文；pendingImport 保留——导入确认
  // 未处理前重开仍可见）。清在关闭沿而非打开沿：导入失败路径 setError +
  // onOpenChange(true) 同批提交，打开沿清理会把刚设置的 error 一并抹掉（#2）
  useEffect(() => {
    if (open) return;
    setError(null);
    setExportWarnings([]);
  }, [open]);

  // 打开后焦点移入首个可用菜单项：由 useRovingFocus 的 autoFocus='first' 承担
  // （docs/05-ui-and-platform/typography-and-a11y.md——本地聚焦 effect 删除，协议与 ContextMenu 同源；
  //  hook 的逐渲染 effect 在面板「先定位后挂载」后必然跑到）
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: panelRef,
    orientation: 'vertical',
    wrap: true,
    autoFocus: 'first',
  });

  // Escape 关闭并把焦点还给按钮（§9.3；capture 相独占——不冒泡到全局清选区）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onOpenChange]);

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Element | null;
      if (!panelRef.current?.contains(target) && !target?.closest('[data-spinth-project-menu]')) {
        onOpenChange(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open, onOpenChange]);

  const handleExport = async (): Promise<void> => {
    setBusy('export');
    setError(null);
    setExportWarnings([]);
    try {
      const result = await spinthCommands.exportProject();
      if (!result) {
        setError(ERROR_MESSAGES.PROJECT_NOT_READY);
        return;
      }
      downloadBlob(result.blob, result.fileName);
      // 有 warning 保持菜单打开展示（外链未打包等必须到达用户）；
      //  无 warning 按设计 §9.2 关闭菜单，不写任何 store。onOpenChange(true) 兜底
      //  「菜单已被外部关闭」的窗口（如文件对话框期间的焦点切换）
      if (result.warnings.length > 0) {
        setExportWarnings(result.warnings);
        onOpenChange(true);
        return;
      }
      onOpenChange(false);
    } catch (err) {
      setError(messageOf(err, 'export'));
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setBusy('import');
    setError(null);
    setPendingImport(null);
    try {
      const result: IProjectImportResult | null = await spinthCommands.importProject(file);
      if (!result) {
        setError(ERROR_MESSAGES.PROJECT_NOT_READY);
        return;
      }
      if (result.warnings.length > 0) {
        // 任何 warning（外链/未引用资产/空项目/flush 未完成）都先展示，
        // 用户确认「打开新画布」后才导航（/P2-5：pending 保留到确认）。
        // onOpenChange(true)：import 由隐藏 input 触发，菜单可能未开——强制打开保证
        // warning 面板必然渲染（用户永远看得到确认入口）
        setPendingImport({ docId: result.docId, warnings: result.warnings });
        onOpenChange(true);
        return;
      }
      window.location.assign(docUrl(result.docId));
    } catch (err) {
      // 失败时菜单同样保持/打开（§9.2：菜单保持打开显示错误，允许重试）
      setError(messageOf(err, 'import'));
      onOpenChange(true);
    } finally {
      setBusy(null);
    }
  };

  const openPendingDoc = (): void => {
    if (!pendingImport) return;
    window.location.assign(docUrl(pendingImport.docId));
  };

  const itemClass =
    'flex min-h-[2.125rem] w-full items-center gap-2.5 rounded-lg px-2.5 text-md font-semibold text-ink transition-colors duration-100 hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="relative">
      {/* 先定位后挂载（同 StorageStatusButton）：面板首帧若为 static 会撑宽按钮组，
          顶栏左组可收缩时按钮被挤左、定位量到偏移坐标；panelStyle 就绪即 fixed 不再影响布局 */}
      {open && panelStyle !== null && (
        <div
          ref={panelRef}
          id="spinth-project-menu-panel"
          role="menu"
          aria-label="项目"
          aria-busy={busy !== null}
          data-spinth-project-menu-panel=""
          {...{ [UI_MODAL_ATTR]: '' }}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          className="z-30 rounded-xl border border-edge bg-surface px-2 py-1.5 shadow-pop"
          style={panelStyle ?? undefined}
        >
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              role="menuitem"
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled}
              onClick={() => window.location.assign(docUrl(crypto.randomUUID().slice(0, 8)))}
              className={itemClass}
            >
              <Icon name="add" size={16} strokeWidth={2} />
              新建画布
            </button>
            <button
              type="button"
              role="menuitem"
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled}
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.href).catch(() => {});
                onOpenChange(false);
              }}
              className={itemClass}
            >
              <Icon name="link" size={16} strokeWidth={2} />
              复制本文档链接
            </button>
            <div className="my-1 h-px bg-edge" aria-hidden />
            <button
              type="button"
              role="menuitem"
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled}
              onClick={() => void handleExport()}
              className={itemClass}
            >
              <Icon name="download" size={16} strokeWidth={2} />
              {busy === 'export' ? '正在导出…' : '导出项目（.spinth.zip）'}
            </button>
            {/* 只读（多标签 follower 或宿主只读）禁用导入（docs/02-data-and-storage/multi-tab-and-readonly.md）：导入 =
                写新文档 + 导航；导出纯读不受影响 */}
            <button
              type="button"
              role="menuitem"
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled || !editable}
              title={!editable ? '只读时无法导入（另一标签正在编辑）' : undefined}
              onClick={() => inputRef.current?.click()}
              className={itemClass}
            >
              <Icon name="upload" size={16} strokeWidth={2} />
              {busy === 'import' ? '正在导入…' : '导入项目…'}
            </button>
            <button
              type="button"
              role="menuitem"
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled}
              onClick={() => {
                onOpenChange(false);
                spinthCommands.exportPNG('canvas');
              }}
              className={itemClass}
            >
              <Icon name="image-down" size={16} strokeWidth={2} />
              导出画布 PNG
            </button>
            <div className="my-1 h-px bg-edge" aria-hidden />
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={gridSnap}
              data-roving-item=""
              tabIndex={-1}
              disabled={disabled}
              onClick={() => spinthCommands.setGridSnap(!gridSnap)}
              className={itemClass}
            >
              <Icon name="grid" size={16} strokeWidth={2} />
              <span className="flex-1 text-left">网格吸附</span>
              <span aria-hidden className="text-2xs font-bold text-ink-3">
                {gridSnap ? '开' : '关'}
              </span>
            </button>
          </div>

          {exportWarnings.length > 0 && (
            <div role="status" className="mt-1.5 border-t border-edge px-2.5 py-2">
              <p className="text-xs font-semibold text-ink-2">项目已导出，请注意：</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {exportWarnings.map((w, i) => (
                  <li key={i} className="text-xs leading-5 text-ink-3">
                    {warningText(w)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {pendingImport !== null && (
            <div role="status" className="mt-1.5 border-t border-edge px-2.5 py-2">
              <p className="text-xs font-semibold text-ink-2">项目已导入，请注意：</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {pendingImport.warnings.map((w, i) => (
                  <li key={i} className="text-xs leading-5 text-ink-3">
                    {warningText(w)}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={openPendingDoc}
                className="mt-1.5 rounded-md bg-accent-fill px-3 py-1 text-xs font-semibold text-on-accent transition-colors duration-100 hover:bg-accent-fill-hover"
              >
                打开新画布
              </button>
              {/* 稍后 = 只收起菜单，保留 pendingImport——应用没有文档列表，
                  清掉状态就再也找不到刚导入的画布（评审：标签与行为一致） */}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="mt-1.5 ml-2 rounded-md px-3 py-1 text-xs font-semibold text-ink-2 hover:bg-surface-hover"
              >
                稍后
              </button>
            </div>
          )}

          {error !== null && (
            <p
              role="alert"
              className="mt-1.5 border-t border-edge px-2.5 py-2 text-xs leading-5 text-danger-ink"
            >
              {error}
            </p>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".zip,.spinth.zip,application/zip"
        aria-label="导入项目文件"
        data-spinth-project-import=""
        className="hidden"
        onChange={(e) => {
          void handleImportFile(e.target.files?.[0]);
          e.target.value = ''; // 同名文件可重复选择
        }}
      />
    </div>
  );
}
