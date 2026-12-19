/**
 * BoardSDK 输出流区（docs/01-architecture/overview.md）：19 条输出流 + 组装前兜底的
 * 唯一持有者。兜底实例的惰性创建、返回同一
 * 实例、组装后返回真实流，语义与迁移前逐字一致。
 *
 * 构造器只存 host 引用、禁止读 host 字段：app.ts 类字段初始化顺序 = 声明
 * 顺序（useDefineForClassFields），outputs 字段初始化时宿主服务字段尚为 null。
 * 对 app.ts 只允许 import type（值依赖由 app.ts → 本模块单向注入）。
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
  private readonly fallbacks = new Map<string, BehaviorSubject<unknown> | Subject<unknown>>();

  /** 真实流优先；否则按 key 惰性创建并缓存同一个 fallback 实例 */
  private bs<T>(
    key: string,
    initial: T,
    pick: () => BehaviorSubject<T> | undefined | null,
  ): BehaviorSubject<T> {
    const real = pick();
    if (real) return real;
    const cached = this.fallbacks.get(key) as BehaviorSubject<T> | undefined;
    if (cached) return cached;
    const created = new BehaviorSubject<T>(initial);
    this.fallbacks.set(key, created as Subject<unknown>);
    return created;
  }

  private subj<T>(key: string, pick: () => Subject<T> | undefined | null): Subject<T> {
    const real = pick();
    if (real) return real;
    const cached = this.fallbacks.get(key) as Subject<T> | undefined;
    if (cached) return cached;
    const created = new Subject<T>();
    this.fallbacks.set(key, created as Subject<unknown>);
    return created;
  }

  get cursorMode$(): BehaviorSubject<CursorMode> {
    return this.bs<CursorMode>('cursorMode', 'cursor', () => this.host.viewport?.cursorMode$);
  }

  /** 形状工具默认创建型（会话级，docs/04-widgets-and-diagrams/widget-system.md 形状默认型小节；工具坞二级菜单消费） */
  get defaultShapeType$(): BehaviorSubject<ShapeType> {
    return this.bs<ShapeType>(
      'shapeType',
      'round-rect',
      () => this.host.shapeService?.defaultShapeType$,
    );
  }

  get vpScale$(): BehaviorSubject<number> {
    return this.bs<number>('vpScale', 1, () => this.host.viewport?.vpScale$);
  }

  get vpBounds$(): BehaviorSubject<IRect> {
    return this.bs<IRect>(
      'vpBounds',
      { x: 0, y: 0, width: 0, height: 0 },
      () => this.host.viewport?.vpBounds$,
    );
  }

  get editable$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('editable', true, () => this.host.viewport?.editable$);
  }

  get docState$(): BehaviorSubject<DocState> {
    return this.bs<DocState>('docState', 'idle', () => this.host.engine?.docState$);
  }

  /** ws 连接态（docs/01-architecture/collaboration-boundary.md；本地模式恒 'off'） */
  get wsState$(): BehaviorSubject<WsState> {
    return this.bs<WsState>('wsState', 'off', () => this.host.engine?.wsState$);
  }

  /** 物理断网（阻断编辑；ws 断连仅提示不阻断——docs/01-architecture/collaboration-boundary.md）。组装前兜底
   *  false（组装完成前：bridge 订阅早于 boardCompletion 完成） */
  get editBlocked$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('editBlocked', false, () => this.host.network?.editBlocked$);
  }

  /** 本地落盘态：failed=写失败退避中（配额满等），
   *  UI 顶栏「已同步」不得再与 wsState 混同 */
  get persistState$(): BehaviorSubject<'saved' | 'saving' | 'failed'> {
    return this.bs<'saved' | 'saving' | 'failed'>(
      'persistState',
      'saved',
      () => this.host.engine?.persistState$,
    );
  }

  /** 浏览器持久化授权 + 站点配额（docs/02-data-and-storage/data-engine.md——与 persistState$ 不混同） */
  get storageStatus$(): BehaviorSubject<IStorageStatus> {
    return this.bs<IStorageStatus>(
      'storageStatus',
      INITIAL_STORAGE_STATUS,
      () => this.host.storageStatus?.status$,
    );
  }

  get selected$(): BehaviorSubject<string[]> {
    return this.bs<string[]>('selected', [], () => this.host.selector?.selected$);
  }

  get canUndo$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('canUndo', false, () => this.host.history?.canUndo$);
  }

  get canRedo$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('canRedo', false, () => this.host.history?.canRedo$);
  }

  /** html 编辑态五维格式；非 html 会话 null */
  get richFormatState$(): BehaviorSubject<IRichFormatState | null> {
    return this.bs<IRichFormatState | null>(
      'richFormat',
      null,
      () => this.host.editingService?.richFormatState$,
    );
  }

  /** 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：视图偏好流（不写文档）。
   *  组装前兜底 false */
  get gridSnap$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('gridSnap', false, () => this.host.gridSnap?.gridSnap$);
  }

  get contextMenuOptions$(): BehaviorSubject<IContextMenuState> {
    // 组装前兜底（组装完成前输出流族最后一员）：静止菜单
    return this.bs<IContextMenuState>(
      'contextMenu',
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
      () => this.host.contextMenu?.options$,
    );
  }

  /** 拖拽进行中通知（ActionBar 隐藏跟随） */
  get dragMove$(): Subject<void> {
    return this._gestureMove$;
  }

  /** 内部手势预览汇聚入口（组合根把 selector / rectEditor 预览接到唯一公开 dragMove$） */
  notifyGestureMove(): void {
    this._gestureMove$.next();
  }

  /** mind 幽灵抑制（指针悬停已有脑图）——ToolGhost 消费（幽灵 DOM 化）。
   *  组装体拆分后组装在 boardComposition、bridge 订阅可能早于组装完成——
   *  BehaviorSubject(false) 兜底（treeService 就绪后返回真值流） */
  get mindGhostSuppressed$(): BehaviorSubject<boolean> {
    return this.bs<boolean>('mindGhost', false, () => this.host.treeService?.ghostSuppressed$);
  }

  /** 脑图焦点节点变化（导航/建删/点击落点——AddButtons 重算触发器之一）。
   *  组装前兜底 dead Subject（组装完成前同 mindGhostSuppressed） */
  get mindFocusChanged$(): Subject<void> {
    return this.subj<void>('mindFocus', () => this.host.treeService?.focusChanged$);
  }
}
