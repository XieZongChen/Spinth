/**
 * BoardSDK 输出流区（docs/01-architecture/overview.md）：对外输出流与组装前兜底的
 * 唯一持有者——兜底流惰性创建并复用同一实例，组装完成后返回真实流。
 *
 * 构造器只存 host 引用、禁止读 host 字段：BoardSDK 类字段初始化顺序 = 声明
 * 顺序，outputs 字段初始化时 services 容器尚为 null。
 * 对 boardSdk.ts 只允许 import type（值依赖由 boardSdk.ts → 本模块单向注入）。
 */
import { BehaviorSubject, Subject } from 'rxjs';
import type { IRect } from '../../common/geometry';
import type { CursorMode, DocState, IRichFormatState, ShapeType, WsState } from '../../types';
import type { IContextMenuState } from '../../platform/contextMenu/contextMenuService';
import type { IStorageStatus } from '../../types/storage';
import { INITIAL_STORAGE_STATUS } from '../../types/storage';
import type { IBoardStreamHost } from './boardHost';

export class BoardOutputs {
  constructor(private readonly host: IBoardStreamHost) {}

  /** 手势预览汇聚流（拖拽 / 缩放 / 旋转预览都经 notifyGestureMove 发射） */
  private readonly _gestureMove$ = new Subject<void>();

  /** 组装前输出流兜底（组装完成前：bridge 订阅早于 composeBoard 完成——null 服务
   *  读 getter 曾整树崩（ghostSuppressed/editBlocked 族）；各流返回与
   *  真实初值同源的 BehaviorSubject，组装完成后真值流接管（订阅方拿到的是
   *  fallback 实例的消费者在组装完成前已存在的极早期 bridge 订阅——react
   *  connectBoard 在 onReady 后才挂，实际无消费者，兜底仅防初始化窗口崩溃） */
  private readonly fallbacks = new Map<number, BehaviorSubject<unknown> | Subject<unknown>>();

  /** 真实流优先；否则按槽位惰性创建并缓存同一个 fallback 实例 */
  private bs<T>(
    key: number,
    initial: T,
    real: BehaviorSubject<T> | undefined | null,
  ): BehaviorSubject<T> {
    if (real) return real;
    const cached = this.fallbacks.get(key) as BehaviorSubject<T> | undefined;
    if (cached) return cached;
    const created = new BehaviorSubject<T>(initial);
    this.fallbacks.set(key, created as Subject<unknown>);
    return created;
  }

  private subj<T>(key: number, real: Subject<T> | undefined | null): Subject<T> {
    if (real) return real;
    const cached = this.fallbacks.get(key) as Subject<T> | undefined;
    if (cached) return cached;
    const created = new Subject<T>();
    this.fallbacks.set(key, created as Subject<unknown>);
    return created;
  }

  get cursorMode$(): BehaviorSubject<CursorMode> {
    return this.bs<CursorMode>(0, 'cursor', this.host.services?.viewport.cursorMode$);
  }

  /** 形状工具默认创建型（会话级，docs/04-widgets-and-diagrams/widget-system.md 形状默认型小节；工具坞二级菜单消费） */
  get defaultShapeType$(): BehaviorSubject<ShapeType> {
    return this.bs<ShapeType>(1, 'round-rect', this.host.services?.shapeService.defaultShapeType$);
  }

  get vpScale$(): BehaviorSubject<number> {
    return this.bs<number>(2, 1, this.host.services?.viewport.vpScale$);
  }

  get vpBounds$(): BehaviorSubject<IRect> {
    return this.bs<IRect>(
      3,
      { x: 0, y: 0, width: 0, height: 0 },
      this.host.services?.viewport.vpBounds$,
    );
  }

  get editable$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(4, true, this.host.services?.viewport.editable$);
  }

  get docState$(): BehaviorSubject<DocState> {
    return this.bs<DocState>(5, 'idle', this.host.services?.engine.docState$);
  }

  /** ws 连接态（docs/01-architecture/collaboration-boundary.md；本地模式恒 'off'） */
  get wsState$(): BehaviorSubject<WsState> {
    return this.bs<WsState>(6, 'off', this.host.services?.engine.wsState$);
  }

  /** 物理断网（阻断编辑；ws 断连仅提示不阻断——docs/01-architecture/collaboration-boundary.md）。组装前兜底 false */
  get editBlocked$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(7, false, this.host.services?.network.editBlocked$);
  }

  /** 本地落盘态：failed=写失败退避中（配额满等），UI 顶栏「已同步」不得再与 wsState 混同 */
  get persistState$(): BehaviorSubject<'saved' | 'saving' | 'failed'> {
    return this.bs<'saved' | 'saving' | 'failed'>(
      8,
      'saved',
      this.host.services?.engine.persistState$,
    );
  }

  /** 浏览器持久化授权 + 站点配额（docs/02-data-and-storage/data-engine.md——与 persistState$ 不混同） */
  get storageStatus$(): BehaviorSubject<IStorageStatus> {
    return this.bs<IStorageStatus>(
      9,
      INITIAL_STORAGE_STATUS,
      this.host.services?.storageStatus.status$,
    );
  }

  get selected$(): BehaviorSubject<string[]> {
    return this.bs<string[]>(10, [], this.host.services?.selector.selected$);
  }

  get canUndo$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(11, false, this.host.services?.history.canUndo$);
  }

  get canRedo$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(12, false, this.host.services?.history.canRedo$);
  }

  /** html 编辑态五维格式；非 html 会话 null */
  get richFormatState$(): BehaviorSubject<IRichFormatState | null> {
    return this.bs<IRichFormatState | null>(
      13,
      null,
      this.host.services?.editingService.richFormatState$,
    );
  }

  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好流（不写文档）。组装前兜底 false */
  get gridSnap$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(14, false, this.host.services?.gridSnap.gridSnap$);
  }

  get contextMenuOptions$(): BehaviorSubject<IContextMenuState> {
    // 组装前兜底：静止菜单
    return this.bs<IContextMenuState>(
      15,
      {
        show: false,
        x: 0,
        y: 0,
        onWidget: false,
        canPaste: false,
        canPrune: false,
        canDetach: false,
        allLocked: false,
        hasStyleBrush: false,
      },
      this.host.services?.contextMenu.options$,
    );
  }

  /** 拖拽进行中通知（ActionBar 隐藏跟随） */
  get dragMove$(): Subject<void> {
    return this._gestureMove$;
  }

  /** 内部手势预览汇聚入口（把 selector / rectEditor 预览接到唯一公开 dragMove$） */
  notifyGestureMove(): void {
    this._gestureMove$.next();
  }

  /** 树形图幽灵抑制（指针悬停已有树形图）——ToolGhost 消费 */
  get treeGhostSuppressed$(): BehaviorSubject<boolean> {
    return this.bs<boolean>(16, false, this.host.services?.treeService.ghostSuppressed$);
  }

  /** 树形图焦点节点变化（导航/建删/点击落点——TreeAddButtons 重算触发器之一） */
  get treeFocusChanged$(): Subject<void> {
    return this.subj<void>(17, this.host.services?.treeService.focusChanged$);
  }
}
