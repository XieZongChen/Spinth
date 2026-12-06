# 多标签单写者与只读态设计

## 1. 定位与架构边界

同一 `docId` 在同一浏览器中任意时刻只允许一个可写标签页；其余打开相同 `docId` 的标签页自动以只读跟随者运行，原写者离开后自动接管。

- **无跨标签实时同步**：follower 展示的是打开时的文档快照；接管通过**整页刷新**以新 leader 身份重载最新落盘状态（不做原地重建 Y.Doc，避免选区/撤销/空间索引状态不一致）。
- **职责分层**：标签角色判定与锁托管在应用壳（`packages/app` 通过 `TabSessionService` 管理）；`@spinth/core` 与 `@spinth/react` 只消费统一的 `editable` 语义与只读门禁。

## 2. 标签角色、Web Locks 与启动时序

### 2.1 角色状态机

角色 `TabRole`：`pending → leader | follower | solo`，其中 `leader` 与 `solo` 具备写权限（`writable: true`）。

- **唯一锁源**：基于 Web Locks 排他锁 `spinth-doc-write:<docId>`（按文档粒度隔离，不同文档的多标签可并行可写）。页面销毁时浏览器自动释放锁。
- **获取与降级语义**（`TabSessionService` + 可注入端口 `ITabLockPort`）：
  1. 启动调用 `tryAcquire`（`ifAvailable: true`，必须显式判空 callback 参数）：成功 → `leader`；被占用 → `follower` 并进入 `wait()` 排队。
  2. `navigator.locks` 缺失或首次 `tryAcquire` 抛错 → 降级为 `solo`（可写、无跨标签保护）。
  3. 已经确认进入 `wait()` 排队后若 `wait()` 异常 → **保持 `follower` 只读**（绝不降级成第二个写者），按 `RETRY_DELAY_MS = 30_000` 退避重排。

### 2.2 零窗口启动时序

`锁判定 → 角色确定 → 挂载画布`：

- 应用壳按 `docId` 维护页面级单例 `TabSessionService`（StrictMode 双挂载复用同一 session，`start()` 幂等）。
- `role === 'pending'` 期间不挂载 `Board`（保持 loading 覆盖层），确保首帧 `editable` 即为终态，不存在「先可写、后降级」的竞态窗口。

## 3. 只读语义与可交互面矩阵

只读态在**呈现层（react/app）、语义交互层（core）、磁盘层（DbProvider）、维护链（GC）**四处同时生效，遵循两条核心设计原则：

- **分层守门**：`core` 消灭只读下不该存在的状态（选区、写工具、在途手势、元素右键菜单）；`react/app` 消灭看起来可点但静默无响应的 UI 入口；命令层守卫作为最终安全网。
- **持久铬件禁用，浮动件隐藏**：常驻工具栏与菜单项置灰禁用（避免布局跳动）；附着于选区/焦点的浮层（`ActionBar`、`TreeAddButtons`）随对象不存在直接隐藏。

### 3.1 只读可交互面矩阵

| 交互入口                                                                         | 只读表现                                       | 责任层 |
| -------------------------------------------------------------------------------- | ---------------------------------------------- | ------ |
| 工具坞：写工具（shape/symbol/frame/text/line/pen/eraser/tree/sequence/uml/bpmn） | 禁用                                           | react  |
| 工具坞：`cursor` / `hand`                                                        | 可用                                           | react  |
| 工具坞：`undo` / `redo` / `delete`                                               | 禁用                                           | react  |
| 画布指针：选择 / 拖拽 / 框选 / 绘制                                              | 丢弃                                           | core   |
| 右键命中元素 / 键盘 `Shift+F10`                                                  | 不建立选区、不出现元素菜单；统一降级为画布菜单 | core   |
| 右键菜单：复制 / 剪切 / 置顶 / 置底 / 删除                                       | 不可达（元素菜单不出现）                       | core   |
| 右键菜单：粘贴                                                                   | 禁用（`canPaste` 恒 `false`）                  | core   |
| 右键菜单：导出画布 PNG / 适应屏幕                                                | 可用（纯读）                                   | —      |
| `ActionBar` / `TreeAddButtons`                                                   | 不渲染                                         | react  |
| 键盘：写工具 / 删除 / 撤销 / 重做                                                | 拦截                                           | core   |
| 键盘：缩放四键 / `F` / `Esc` / 空格抓手                                          | 可用                                           | core   |
| 项目菜单：导入                                                                   | 禁用                                           | app    |
| 项目菜单：导出 / 新建画布 / 主题 / 存储面板                                      | 可用（新建导航到新 `docId`，天然为新写者）     | —      |
| 失败/缺失图片双击重试                                                            | 可用（纯本地渲染重拉，不写文档）               | core   |
| 空画布快捷引导                                                                   | 不显示（引导动作全为写命令）                   | app    |

> 只读态不开放选择与复制：选择松手会经 selector 触发事务，且右键不建选区避免 `ActionBar` 露出写控件。物理断网（`editBlocked`）是协同宿主下的独立闸门，与本矩阵解耦（见 [collaboration-boundary.md](../01-architecture/collaboration-boundary.md)）。

### 3.2 磁盘与维护链只读守卫

- **磁盘层（`DbProvider`）**：`writeEnabled === false` 时丢弃新产生的文档 update、跳过 compaction 与旧库迁移写（旧库数据仅加载到内存）；此前已入队缓冲的增量仍正常 flush 落盘，不滞留未落盘状态。
- **维护链**：`assetMaintenance` 仅在可写标签启用（app 壳与 `composeBoard` 双重校验），只读标签不跑存量迁移与孤儿 GC。

### 3.3 运行时降级收口序列（`updateEditable(false)`）

当活跃画布在运行时切为只读，必须严格按以下顺序收口（顺序本身是语义不变量）：

1. `editingService.exitActive()` — 先将当前文本编辑内容提交落库；
2. 取消在途手势（恰好一次，不双发）：
   - `rectEditor.cancelGesture()`（缩放/旋转挂在 window，不显式取消抬手仍会写库）；
   - 当前为写工具 → `viewport.setCursorMode('cursor')`（内部自动向旧模式派发 cancel）；已是 `cursor`/`hand` → 直接 `viewport.dispatchGestureCancel(mode)`；
3. `viewport.editable$.next(false)` — 翻开只读闸门，确保后续派生态首算即只读；
4. `selector.setSelected([])` + `contextMenu.close()` — 清空选区与已打开的菜单；
5. `engine.setWriteEnabled(false)` — 最后关闭磁盘写通道，不吞掉步骤 1 刚产生的文本提交。

切回可写（`updateEditable(true)`）仅恢复闸门与磁盘写权限，不恢复降级前的工具或选区（无记忆）。此外，`BoardCommands.setCursorMode` 带只读钳制：只读态传入非 `cursor`/`hand` 模式一律钳回 `cursor`（空格临时抓手由视口内部直调，不受此限）。

### 3.4 只读 UI 呈现

- 顶栏只读徽标（`data-spinth-readonly-pill`）：按角色区分提示文案。
- 只读提示条（`ReadOnlyNotice`，`data-spinth-readonly-notice`）：仅 `follower` 展示，说明当前为只读快照与自动接管行为，提供「立即刷新」与本会话内「知道了」收起。

## 4. 自动接管与页面生命周期

- **接管延迟（`PROMOTION_DELAY_MS = 300`）**：`follower` 排队拿到写锁后延迟 300ms 执行 `location.reload()`。双作用：① 给正在刷新的原 leader 留出重新排队拿锁的窗口，避免刷新前台页被后台标签抢成只读；② 覆盖原 leader `pagehide` 时的 100ms 写聚合冲刷窗口。
- **接管兜底自愈**：若 `PROMOTION_FALLBACK_MS = 1000` 后页面仍未卸载（接管回调未触发导航），主动释放锁、回退 `follower` 并在 `30_000ms` 后重排，避免留下陈旧写者。
- **bfcache 处理**：`pagehide` 主动调用 `release()` 释放锁，防止离开页面进入 bfcache 后永久锁死其他标签；`pageshow(persisted === true)` 判定内存状态过期，直接整页刷新。
- **与 PWA 更新协作**：Service Worker 更新时仅点击「刷新」横幅的标签 reload，其余标签不自动刷新、不抢锁；刷新后按标准流程重新判定写者角色（见 [pwa-and-offline.md](../05-ui-and-platform/pwa-and-offline.md)）。

## 5. 已知限制

- `leader` 异常崩溃时，最后 `<= 100ms` 尚未 flush 的写聚合增量可能丢失；
- `>= 3` 个标签等待同一文档时，关闭写者可能触发最多每标签一次刷新并最终收敛到唯一写者；
- 接管刷新会重置视口与选区；不支持 Web Locks 的环境降级为 `solo`。
