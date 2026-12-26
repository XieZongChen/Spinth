import { Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { OverlayErrorBoundary } from '../components/feedback/OverlayErrorBoundary';
import { lazyRetry } from '../components/lazyUi';
import { Tooltip } from '../components/feedback/Tooltip';
import { useSpinthStore } from '../store/spinthStore';

const ProjectMenuPanel = lazyRetry(() =>
  import('./ProjectMenuPanel').then((m) => ({ default: m.ProjectMenuPanel })),
);

export interface ProjectMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 左上岛主菜单触发钮：面板按需懒加载（项目文件/导入导出逻辑不进首屏主包）。 */
export function ProjectMenu({ open, onOpenChange }: ProjectMenuProps) {
  const docState = useSpinthStore((s) => s.docState);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // 面板首次打开后常驻（仅隐藏）：pendingImport / 导出 warning 是面板本地状态，
  // 关闭即卸载会让「稍后」丢掉刚导入文档的入口。
  const [everOpened, setEverOpened] = useState(false);
  useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);

  const close = (): void => {
    onOpenChange(false);
    buttonRef.current?.focus();
  };

  return (
    <>
      <Tooltip label="项目菜单">
        <button
          ref={buttonRef}
          type="button"
          aria-label="项目"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? 'spinth-project-menu-panel' : undefined}
          disabled={docState !== 'synced'}
          data-spinth-project-menu=""
          onClick={() => {
            if (open) {
              close();
              return;
            }
            onOpenChange(true);
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="more" size={16} strokeWidth={2} />
        </button>
      </Tooltip>
      {everOpened && (
        <OverlayErrorBoundary name="项目菜单" resetKey={open} onError={close}>
          <Suspense fallback={null}>
            <ProjectMenuPanel
              open={open}
              onOpenChange={onOpenChange}
              onClose={close}
              anchorRect={() => buttonRef.current?.getBoundingClientRect() ?? null}
              anchorBottom={() =>
                buttonRef.current?.closest('[data-spinth-island]')?.getBoundingClientRect()
                  .bottom ??
                buttonRef.current?.getBoundingClientRect().bottom ??
                null
              }
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </>
  );
}
