# 未来协同扩展边界

> 当前版本为单机本地优先架构：默认启动不连接网络、不启动 relay、不展示协同状态。本文定义未来协同接入时的系统边界与不变量，确保单机演进不堵死协同路径。

## 1. 架构隔离边界

- **按需动态加载**：默认启动不传 `wsUrl`；`y-websocket` 与 `y-protocols` 在 `@spinth/core` 中声明为 `optional peerDependencies`，仅在宿主显式传入 `wsUrl` 且未注入自定义 `syncProviderFactory` 时动态 `import('y-websocket')`，加载失败时自动降级为单机可编辑。
- **独立服务端包**：仓库当前不包含 `packages/server`；未来协同服务端必须作为独立包演进，不得进入 `core` / `react` 默认依赖。
- **数据流同源**：协同复用现有 Yjs `Y.Doc`、origin 纪律与资产 provider 接口，不改变本地单机主路径。

## 2. 同步 Provider 与三态解耦

```ts
new WebsocketProvider(wsUrl, 'spinth/<docId>', yDoc);
```

- 宿主可通过 `config.syncProviderFactory`（`ISyncProviderFactory`）注入自定义同步实现。
- 三个独立状态流严禁混同：
  - `docState$`（`idle | loading | synced`）：本地数据是否恢复并可渲染；
  - `wsState$`（`off | connecting | synced | disconnected`）：协同连接状态（单机恒为 `off`）；
  - `persistState$`（`saved | saving | failed`）：本地 IndexedDB 落盘状态。
- 远端同步写入的 origin 为 provider 实例：不进入本地 undo 栈，但照常落盘到本地 IndexedDB。

## 3. Awareness（在线成员态）

- 仅协同模式创建 `AwarenessService`（依赖 `wsProvider.awareness`），单机模式零实例化、零渲染开销。
- 状态载荷：`userId`、`userName`、`userColor`、`cursorPos`、`selectedWidgetIds`、`mindNodeId`。
- 上报策略：光标位置经 `curPos$` 80ms 节流，选区变化即时上报；`AwarenessVm` + `PeerRenderer` 挂载在 `optionLayer`，使用中性 10 色板。

## 4. NetworkService 与离线守卫

- `NetworkService` 监听浏览器在线状态；`editBlocked$` 仅表示协同宿主下的物理断网阻断。
- `blockOnOffline` 由组合根按 `Boolean(config.wsUrl)` 决定，**仅协同宿主开启**；WebSocket 断连仅作提示，不阻断编辑。
- **单机核心不变量**：未传 `wsUrl` 时 `blockOnOffline === false`、`editBlocked$` 恒为 `false`——断网状态下仍可完整编辑、撤销与本地落盘，离线冷启动由 Service Worker 预缓存保障（见 [pwa-and-offline.md](../05-ui-and-platform/pwa-and-offline.md)）；`OfflineBar` 仅在协同宿主可达，单机永不出现。
- 协同模式守卫矩阵（`blockOnOffline === true` 且物理断网）：拦截所有写工具、删除与撤销/重做，保留视图缩放、适应屏幕与 `Esc`。

## 5. 并发撤销与审计回放保护

- **Origin 隔离**：`Y.UndoManager` 仅跟踪用户写入（`origin === null`）；远端 update、恢复、迁移、修复与 replay 均带非 null origin。
- **污染截断兜底**：检测到不可安全撤销的远端并发污染时清空/截断 undo 栈，防止撤销越界回退他人修改。
- **跨标签与协同落盘**：IndexedDB 双 store（`updates` + `allupdates`）在 compaction 同一 IDB 事务内重读合并已落盘增量，保留审计快照用于 replay 复现协同问题（详见 [data-engine.md](../02-data-and-storage/data-engine.md)）。

## 6. 资产传输边界

- 单机图片资产以 `spinth-asset:<sha256>` 存储在本机 IndexedDB，不可直接作为跨设备可访问 URL。
- 未来开启跨设备协同前，必须以可选依赖形式注入独立资产传输 provider（如远端 blob 端点），同步上传与按需拉取缺失哈希，不得将其设为单机硬依赖。
