import type { BehaviorSubject, Subject } from 'rxjs';
import type * as Y from 'yjs';
import type { IBaseModel } from '../base';
import type { IWidgetData } from '../widget';
import type { Awareness } from 'y-protocols/awareness';

/** yjs 文档类型别名（契约层不扩散 yjs 命名空间导入） */
export type YDoc = Y.Doc;

// ---- 同步传输契约（协同后置能力；docs/01-architecture/collaboration-boundary.md） ----

/** 宿主可注入的同步传输最小契约（y-websocket 的 WebsocketProvider 结构兼容）。 */
export interface ISyncProvider {
  readonly awareness: Awareness;
  on(event: 'status', cb: (event: { status: string }) => void): void;
  on(event: 'sync', cb: () => void): void;
  destroy(): void;
}

export interface ISyncProviderCreateOptions {
  url: string;
  room: string;
  doc: YDoc;
  connect: boolean;
}

/** 同步传输工厂；返回 Promise 以兼容动态加载。 */
export interface ISyncProviderFactory {
  create(options: ISyncProviderCreateOptions): ISyncProvider | Promise<ISyncProvider>;
}

export type DocState = 'idle' | 'loading' | 'synced';

/** ws 连接态（docs/01-architecture/collaboration-boundary.md 状态语义拆分）：off = 本地模式 */
export type WsState = 'off' | 'connecting' | 'synced' | 'disconnected';

export interface IDataEngineService {
  initialize(config: {
    docId: string;
    wsUrl?: string;
    syncProviderFactory?: ISyncProviderFactory;
    userName?: string;
    /** false = 只读标签：DbProviderService 拒绝文档写入（docs/02-data-and-storage/multi-tab-and-readonly.md）。默认可写 */
    writeEnabled?: boolean;
  }): Promise<void>;
  dispose(): void;
  /** 运行时切换写授权（updateEditable 同步调用——只读宿主不落盘，切回不丢写） */
  setWriteEnabled(v: boolean): void;

  add(data: IWidgetData): IBaseModel<IWidgetData>;
  removeByIds(ids: string[]): void;
  genInitialOrder(): string;

  getModelById(id: string): IBaseModel<IWidgetData> | undefined;

  readonly onModelCreated$: Subject<IBaseModel<IWidgetData>>;
  readonly onModelRemoved$: Subject<string[]>;
  /** 文档任意 update（本地写/undo/redo/远端/replay）——几何变化通知面（docs/03-render-and-interaction/snapping-and-refline.md 置脏） */
  readonly onModelUpdated$: Subject<void>;
  readonly docState$: BehaviorSubject<DocState>;
  /** ws 连接态（GC 等维护任务的单机态判定：off = 本地模式） */
  readonly wsState$: BehaviorSubject<WsState>;

  /** @internal · SDK 写面收窄：命令层事务入口，宿主勿调；
   *  origin 非 null 不进 undo 栈（如修复/恢复/回放等维护写） */
  transact<T>(fn: () => T, origin?: unknown): T;
  /** @internal 立即冲刷写缓冲并 compaction（测试/运维入口） */
  compactNow(): Promise<void>;
  readonly yWidgets: Y.Array<unknown>;
  /** 底层 Y.Doc（HistoryService 事务监听等内部消费） */
  readonly yDoc: YDoc;
}

export interface IHistoryService {
  initialize(): void;
  dispose(): void;
  undo(): void;
  redo(): void;
  stopCapturing(): void;
  readonly canUndo$: BehaviorSubject<boolean>;
  readonly canRedo$: BehaviorSubject<boolean>;
}
