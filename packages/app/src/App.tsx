import { Suspense, useEffect, useRef, useState } from 'react';
import { Announcer } from './components/feedback/Announcer';
import { Board } from './components/Board';
import {
  Toolbar,
  HistoryControl,
  ZoomControl,
  ContextMenu,
  ActionBar,
  TreeAddButtons,
  ToolGhost,
  RadialMenuHost,
  OfflineBar,
} from './components/lazyComponents';
import { lazyRetry } from './components/lazyUi';
import { Icon } from './components/Icon';
import { Tooltip } from './components/feedback/Tooltip';
import { ErrorState } from './components/feedback/ErrorState';
import { OverlayErrorBoundary } from './components/feedback/OverlayErrorBoundary';
import { isHostUiModalOpen } from './a11y/uiModal';
import { useSpinthStore } from './store/spinthStore';
import { initTheme, toggleTheme, THEME_CHANGE_EVENT, type Theme } from './theme';

import { useTabRole } from './tabSession';
import { publicAsset } from './siteBase';

const BoardsDrawer = lazyRetry(() =>
  import('./boards/BoardsDrawer').then((m) => ({ default: m.BoardsDrawer })),
);
const EmptyCanvasTemplates = lazyRetry(() =>
  import('./boards/EmptyCanvasTemplates').then((m) => ({ default: m.EmptyCanvasTemplates })),
);
const StorageStatusButton = lazyRetry(() =>
  import('./storage/StorageStatusButton').then((m) => ({ default: m.StorageStatusButton })),
);
const ProjectMenu = lazyRetry(() =>
  import('./project/ProjectMenu').then((m) => ({ default: m.ProjectMenu })),
);
const ReadOnlyNotice = lazyRetry(() =>
  import('./notices/ReadOnlyNotice').then((m) => ({ default: m.ReadOnlyNotice })),
);
const CanvasTitle = lazyRetry(() =>
  import('./boards/CanvasTitle').then((m) => ({ default: m.CanvasTitle })),
);
const loadUpdateNotice = () => import('./notices/UpdateNotice');
const UpdateNotice = lazyRetry(loadUpdateNotice);

/** 品牌图标（packages/app/public/spinth-mark.png）——悬浮岛/加载态共用；
 *  mark 已裁掉原图透明留白；favicon 用同源 32px 派生图（index.html） */
function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src={publicAsset('spinth-mark.png')}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`select-none object-contain ${className ?? ''}`}
    />
  );
}

/** 应用壳（docs/05-ui-and-platform/ui-layer.md）：全屏画布 + 四角悬浮岛；
 *  顶栏不再占布局高度，画布顶边为 0。 */
export function App() {
  const [boardReady, setBoardReady] = useState(false);
  const [theme, setTheme] = useState<Theme>('light');
  // 项目菜单受控（docs/02-data-and-storage/data-engine.md D7）：存储面板「打开项目菜单」与左上岛按钮共用一个开合源
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [boardSuspended, setBoardSuspended] = useState(false);
  const boardsBtnRef = useRef<HTMLButtonElement>(null);
  const docState = useSpinthStore((s) => s.docState);
  const initError = useSpinthStore((s) => s.initError);
  const editable = useSpinthStore((s) => s.editable);
  const modelCount = useSpinthStore((s) => s.modelCount);
  const persistState = useSpinthStore((s) => s.persistState);
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);

  // 本地文档路由：?doc=xxx 选择文档；默认 docId 随机并稳定在 sessionStorage。
  const params = new URLSearchParams(window.location.search);
  const docId = params.get('doc') ?? getDefaultDocId();
  // 资产维护链：生产默认开（启动 idle 迁移+GC）；DEV 默认关
  const isProd = (import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD;
  const assetMaintenanceBase = isProd !== false || params.get('assetMaint') === '1';

  // 多标签角色（docs/02-data-and-storage/multi-tab-and-readonly.md）：锁 → 角色 → 画布。pending 不挂 Board——
  // editable 从第一帧起就是终值，不存在「先可写、后降级」的窗口
  const tab = useTabRole(docId);
  const writable = tab.role === 'leader' || tab.role === 'solo';
  const loading = tab.role === 'pending' || !boardReady || docState !== 'synced';

  useEffect(() => {
    setTheme(initTheme());
    const onSystemChange = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    window.addEventListener(THEME_CHANGE_EVENT, onSystemChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onSystemChange);
  }, []);

  const handleBoardReady = () => setBoardReady(true);

  useEffect(() => {
    // boardRegistry 同时被懒加载抽屉/标题共享；移出首屏静态依赖以守住 bundle 预算
    void import('./boards/boardRegistry').then((m) => m.touchBoard(docId)).catch(() => {});
  }, [docId]);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void loadUpdateNotice()
      .then(({ startVersionWatcher }) => {
        if (cancelled) return;
        stop = startVersionWatcher({
          currentBuildId: __SPINTH_BUILD_ID__,
          url: publicAsset('version.json'),
          onUpdate: setAvailableBuildId,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  /** 当前画布删除前释放 Board：等 React 卸载 cleanup 关闭 IDB 连接（双 rAF 覆盖提交帧）。 */
  const releaseCurrentBoard = async (): Promise<void> => {
    setBoardSuspended(true);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  };

  const readonlyLabel =
    tab.role === 'follower' ? '此画布为只读——另一标签正在编辑' : '此画布为只读——编辑命令已禁用';

  const closeBoards = (focusTrigger: boolean): void => {
    setBoardsOpen(false);
    if (focusTrigger) requestAnimationFrame(() => boardsBtnRef.current?.focus());
  };

  return (
    <div
      className="h-dvh w-screen overflow-hidden bg-canvas text-ink"
      data-spinth-tab-role={tab.role}
    >
      <h1 className="sr-only">spinth 白板</h1>
      <Announcer />
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-4 max-[760px]:p-3">
        <div
          data-spinth-island="top-left"
          className="spinth-glass-host pointer-events-auto flex min-w-0 max-w-full flex-initial items-center gap-1 rounded-2xl border p-1.5"
        >
          <span className="flex shrink-0 items-center gap-1.5 pl-1">
            <BrandMark className="h-6 w-auto shrink-0" />
            <span
              data-spinth-brand=""
              className="shrink-0 text-brand font-extrabold tracking-tight max-[480px]:hidden"
            >
              spinth
            </span>
          </span>
          <span className="mx-0.5 h-4 w-px shrink-0 bg-edge max-[480px]:hidden" aria-hidden />
          <OverlayErrorBoundary name="画布标题">
            <Suspense
              fallback={
                <span className="inline-flex h-8 max-w-[16rem] items-center truncate rounded-[10px] bg-surface-hover px-2.5 text-xs font-bold text-ink-3">
                  {docId}
                </span>
              }
            >
              <CanvasTitle docId={docId} editable={writable} />
            </Suspense>
          </OverlayErrorBoundary>
          <Tooltip label="我的画布">
            <button
              ref={boardsBtnRef}
              type="button"
              aria-label="我的画布"
              onClick={() => setBoardsOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-2 transition hover:bg-surface-glass-hover hover:text-ink active:scale-95"
            >
              <Icon name="boards" size={16} strokeWidth={2} />
            </button>
          </Tooltip>
          <OverlayErrorBoundary name="项目菜单">
            <Suspense fallback={null}>
              <ProjectMenu open={projectMenuOpen} onOpenChange={setProjectMenuOpen} />
            </Suspense>
          </OverlayErrorBoundary>
        </div>

        <div
          data-spinth-island="top-right"
          className="spinth-glass-host pointer-events-auto flex min-w-0 shrink-0 items-center gap-1 rounded-2xl border p-1.5"
        >
          {!editable && (
            <Tooltip label={readonlyLabel}>
              <span
                className="inline-flex h-8 items-center rounded-[10px] bg-surface-hover px-2.5 text-xs font-semibold text-ink-2"
                data-spinth-readonly-pill=""
                aria-label={readonlyLabel}
              >
                只读
              </span>
            </Tooltip>
          )}
          {!loading && (
            <OverlayErrorBoundary name="存储状态">
              <Suspense fallback={null}>
                <StorageStatusButton onOpenProjectMenu={() => setProjectMenuOpen(true)} />
              </Suspense>
            </OverlayErrorBoundary>
          )}
          <Tooltip label={theme === 'light' ? '切换到深色' : '切换到浅色'}>
            <button
              type="button"
              aria-label={theme === 'light' ? '切换到深色' : '切换到浅色'}
              onClick={() => {
                const next = toggleTheme(theme);
                setTheme(next);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-2 transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
            >
              <Icon name={theme === 'light' ? 'moon' : 'sun'} size={16} strokeWidth={2} />
            </button>
          </Tooltip>
        </div>
      </header>

      <main className="relative h-dvh w-screen overflow-hidden" aria-label="画布区域">
        {/* 角色未定（pending）不挂画布——loading 覆盖层在场 */}
        {tab.role !== 'pending' && !boardSuspended && (
          <Board
            config={{
              docId,
              editable: writable,
              assetMaintenance: assetMaintenanceBase && writable,
              isUiModalOpen: isHostUiModalOpen,
            }}
            onReady={handleBoardReady}
            theme={theme}
          />
        )}
        {tab.role === 'follower' && (
          <OverlayErrorBoundary name="只读提示">
            <Suspense fallback={null}>
              <ReadOnlyNotice />
            </Suspense>
          </OverlayErrorBoundary>
        )}
        <Toolbar />
        {!loading && editable && modelCount === 0 && (
          <OverlayErrorBoundary name="空画布模板">
            <Suspense fallback={null}>
              <EmptyCanvasTemplates />
            </Suspense>
          </OverlayErrorBoundary>
        )}
        <HistoryControl />
        <ZoomControl />
        <ContextMenu />
        <ActionBar />
        <TreeAddButtons />
        <ToolGhost />
        <RadialMenuHost />
        <OfflineBar />
        {loading && initError ? (
          <div className="absolute inset-0 z-10 bg-canvas">
            <ErrorState
              kind="init"
              title="画布初始化失败"
              description="浏览器存储不可用（私密模式 / 配额满）时无法恢复本地画布，可清理站点数据后重试"
              detail={initError}
              actionLabel="重试"
              onAction={() => window.location.reload()}
            />
          </div>
        ) : (
          loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-canvas">
              <BrandMark className="spark-pulse h-10 w-10" />
              <p className="text-md font-semibold text-ink-3">正在恢复画布…</p>
            </div>
          )
        )}
      </main>
      {availableBuildId && availableBuildId !== dismissedBuildId && (
        <OverlayErrorBoundary name="版本更新提示">
          <Suspense fallback={null}>
            <UpdateNotice
              remoteBuildId={availableBuildId}
              persistState={persistState}
              onDismiss={setDismissedBuildId}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
      {boardsOpen && (
        <OverlayErrorBoundary name="我的画布" onError={() => closeBoards(true)}>
          <Suspense fallback={null}>
            <BoardsDrawer
              open
              currentDocId={docId}
              editable={editable}
              onClose={closeBoards}
              onReleaseCurrentBoard={releaseCurrentBoard}
              onResumeCurrentBoard={() => setBoardSuspended(false)}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </div>
  );
}

/** 默认文档 id：随机 8 位 + sessionStorage 稳定，保证无 ?doc 访客各自拥有独立本地文档 */
function getDefaultDocId(): string {
  const KEY = 'spinth-default-doc';
  try {
    const cached = sessionStorage.getItem(KEY);
    if (cached) return cached;
    const id = crypto.randomUUID().slice(0, 8);
    sessionStorage.setItem(KEY, id);
    return id;
  } catch {
    return crypto.randomUUID().slice(0, 8);
  }
}
