# 数据引擎与本地持久化

## 1. 设计目标与数据流铁律

- **单一数据源**：`Y.Doc` 是唯一数据真相；Model 为薄封装，`toJSON()` 实时投影、不维护业务状态副本。
- **统一写入口**：所有业务写入经 `DataProcessor` 事务化与写前 diff 执行，禁止绕过 Yjs 直接修改 VM 或 PIXI。
- **撤销粒度 = 事务粒度**：一次语义用户操作封装为一个 `transaction`（连续高频操作由捕获窗与 `stopCapturing()` 切分）。
- **本地优先落盘**：自研 IndexedDB 双 store（增量 + 审计）保障刷新恢复、防损坏与可回放调试。

## 2. 文档数据结构与不变量

每个文档对应单一 `Y.Doc`（`guid = docId`），顶层唯一集合为 `Y.Array('widgets')`。每个控件对应一个 `Y.Map`：

```ts
{ id, type: 'SHAPE', zOrder: 'a0', color: '#1d2939', ... }

// 几何字段独立存储（YKeyValue），分离高频位移与低频样式属性
rect: Y.Array<{ key: 'x' | 'y' | 'width' | 'height'; val: number }>
```

关键数据模型约定：

- **Schema 零迁移演进**：新增能力字段一律声明为 `optional()` 且不强写默认值，消费侧使用 `?? 缺省`（如形状边框、连线端口、两端标签、任务角标、多泳道），老文档无需迁移、渲染结果保持一致。
- **清除类可选字段语义**：清除 `groupId` / `parentId` / `lifelineId` / `textSide` / `badge` / `lanes` 等可选字段时写入 `undefined`；Yjs 对 `undefined` 保留键位，读取侧统一按值判空。
- **嵌套树形控件**：`MIND_MAP` / `ORG_CHART` 内部通过 `root (Y.Map)` + `children (Y.Array)` 表达递归树，节点不进入顶层 `widgets` 数组（见 [tree-diagrams.md](../04-widgets-and-diagrams/tree-diagrams.md)）。
- **图层排序（Fractional Indexing）**：`zOrder` 为字符串键（`generateKeyBetween`），字典序即渲染顺序；改层级仅写单字段 O(1)，新增控件追加到当前最大键之后。

### 2.1 容器归属与激活条绑定不变量

- **单层容器归属（`parentId`）**：仅指向存活 `FRAME`，`FRAME` 自身无 `parentId`（不做嵌套容器）。`FrameService` 是归属写入唯一入口；落点三态判据（全含设父、相交保持、完全离开清父）与触发操作同事务或同撤销捕获窗。
- **自动归属排除面**：`FRAME`、树形图、`LIFELINE`、`ACTIVATION` 不带 `parentId`；`PEN` 与 `LINE` 几何位于 `points` 而非模型 `rect`，不参与自动归属（画笔仅在拖放落点按真实包围盒归属，连线不参与归属判定）。
- **容器层级不变量**：容器 `zOrder` 恒小于其全部子元素（归属写入与图层移动后由 `clampFrameZOrder` 钳制；粘贴时容器先入批保证顺序）。孤儿 `parentId` 读取侧按顶层处理、不改写文档，确保 undo 恢复父容器后归属自动复活。
- **激活条绑定（`lifelineId`）**：`ACTIVATION` 至多绑定一个存活 `LIFELINE`，与触发操作同事务写入；孤儿 `lifelineId` 读取侧按未绑定处理，不改写数据。
- **同事务新建限制**：Yjs 不为同一外层事务内新建类型向新注册 VM 观察者派发后续同事务变更；新建控件的初始事实必须直接写入创建数据，或在事务外补写。

## 3. DataEngineService 与 Model 层

### 3.1 DataEngineService 契约

```ts
interface IDataEngineService {
  initialize(config: {
    docId: string;
    wsUrl?: string;
    syncProviderFactory?: ISyncProviderFactory;
    userName?: string;
    writeEnabled?: boolean;
  }): Promise<void>;
  dispose(): void;
  setWriteEnabled(enabled: boolean): void;
  add(data: IWidgetData): IBaseModel;
  removeByIds(ids: string[]): void;
  genInitialOrder(): string;
  getModelById(id: string): IBaseModel | undefined;
  transact<T>(fn: () => T, origin?: unknown): T;
  compactNow(): Promise<void>;

  readonly yWidgets: Y.Array<unknown>;
  readonly yDoc: YDoc;
  readonly onModelCreated$: Subject<IBaseModel>;
  readonly onModelRemoved$: Subject<string[]>;
  readonly onModelUpdated$: Subject<void>;
  readonly docState$: BehaviorSubject<DocState>;
  readonly wsState$: BehaviorSubject<WsState>;
}
```

> 实现类 `DataEngineService` 另向组合根暴露 `persistState$`（本地落盘态）、`retryPersist()`、`flushLocalWrites()` 与 `modelCount`，经 `BoardOutputs` / `BoardSDK` 投影到 UI 层。

恢复与防御设计：

- **统一创建出口**：监听 `yWidgets` 增量添加 → 按 `type` 工厂建 Model → `initializeY(yData)` 补缺/消毒 → `onModelCreated$` 通知渲染引擎。
- **删除差集检测**：通过「现存 ids vs 本地 `modelMapping` keys」求差集识别删除，不读取 `changes.deleted` 中的 `Y.Map`（undo 会先剥离嵌套内容导致 `id` 不可读）。
- **隔离区与损坏条目**：遇到旧客户端不认识的新控件类型，或恢复后仍缺少必需字段/无法通过 schema 的损坏条目（如 `LINE.points` 被清洗删除）时，记入隔离区并跳过，不阻塞文档其余部分加载。

### 3.2 DataProcessor 与 BaseModel

- **写前 diff**：`DataProcessor.update` 与 `updateRect` 写入前执行 `Object.is` 比对，跳过同值写入以减少冗余 op 与观察者噪声。
- **Origin 与撤销切分**：`Y.UndoManager` 仅跟踪 `origin === null` 的用户写入；修复/迁移/恢复/replay 使用非 null origin。在语义操作边界（拖拽结束、连续建节点、单次粘贴）调用 `stopCapturing()` 切分撤销步。
- **局部校验与几何保护**：`BaseModel.update(patch)` 仅校验变更字段子集（`schema.pick` 按键集缓存，见 [performance.md](../03-render-and-interaction/performance.md)）；对坐标（`WIDGET_POS_MAX`）、尺寸（`WIDGET_SIZE_MIN/MAX`）、文本长度（`TEXT_MAX_CHARS`）与点数（`POINTS_MAX`）执行越界 clamp/截断。

## 4. IndexedDB 持久化（DbProviderService）

每个文档独占一个数据库 `spinth-doc:<docId>`，内设两个对象仓库：

| Store        | 存储内容                       | 职责                                                      |
| ------------ | ------------------------------ | --------------------------------------------------------- |
| `updates`    | 原始 Yjs 增量字节              | 快速启动恢复；条目数 `>= 500` 时防抖 1s 触发 compaction   |
| `allupdates` | `{ u: Uint8Array, t: number }` | 审计与时间机器回放日志；compaction 时以全量快照为锚点重写 |

写入与可靠性机制：

- **写聚合与退避**：100ms 写聚合窗口单事务批量落盘；失败批退回队首并按指数退避重试（上限 5s）；`persistState$` 准确反映 `saving` / `failed` / `saved`。
- **Worker Compaction**：优先在独立 Web Worker 内计算全量快照（不可用时退回同步路径）；合并阶段在同一 IDB 事务内先 `getAll` 重读，合并其他路径已落盘增量。
- **生命周期冲刷**：`pagehide`、`visibilitychange(hidden)` 与 `dispose()` 触发 best-effort flush。
- **只读保护**：`writeEnabled === false` 时丢弃新产生的文档 update、跳过 compaction，但允许冲刷写缓冲中已有的增量，避免状态滞留（详见 [multi-tab-and-readonly.md](multi-tab-and-readonly.md)）。
- **无文档级 LRU 淘汰**：单机模式下本地数据库是唯一数据副本，严禁自动删除用户历史文档库。
- **本地画布管理**：origin 级工具 `listPersistedDocIds()` / `deletePersistedDoc(docId)`（不进 BoardPublicApi）。删除当前文档前须卸载 Board 释放本标签 IDB 连接；其他标签占用时 `onblocked` 明确失败。`localStorage` 的 `spinth.boards.v1` 保存 `{ docId, title, createdAt, updatedAt }`，是画布列表的唯一本地元数据源；打开抽屉时与 IndexedDB 枚举对账：补录尚未登记的持久化文档、清理非当前死记录，`indexedDB.databases()` 不可用时安全回退本地列表。

## 5. 存储状态与配额可见化（StorageStatusService）

`StorageStatusService` 通过可注入端口 `IStorageManager` 对接浏览器 `navigator.storage`，输出单一 `storageStatus$` 流（无 `navigator.storage` 时降级为 `unsupported`，不阻塞保存）：

- **持久化授权**：初始化时刷新一次，未持久化时申请一次 `persist()`；`requestPersist()` 单飞执行，将结果（`granted / denied / failed`）透传 UI 供用户按需重试，不后台反复弹窗。
- **配额压力阈值**：由 `storageMath` 单源计算站点总量压力——`warn >= 80%`、`critical >= 95%`（总量涵盖文档与图片资产；`quota <= 0` 或缺失视为未知）。
- **事件驱动刷新（无轮询）**：仅在启动、面板打开、窗口 focus/重新可见及 `persistState$` 转 `failed` 时刷新，并发请求自动合并。
- **语义边界**：`persistState$` 表示当前文档落盘状态，`storageStatus$` 表示浏览器持久化授权与站点配额——UI 分行呈现，且明确提示浏览器持久化不能替代 `.spinth.zip` 项目备份。

## 6. Replay 时间机器调试

通过 `localStorage` 开关 `spinth.replay=1` 启用（配合 `spinth.replay.speed`、`spinth.replay.until`、`spinth.replay.verbose`）：启动时跳过常规恢复，从 `allupdates` 逐条以 `REPLAY_ORIGIN` 重演（不进 undo 栈、不回写 DB），可回放深度为最近一次 compaction 之后的操作历史。
