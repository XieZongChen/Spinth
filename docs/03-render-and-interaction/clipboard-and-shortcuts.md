# 剪贴板与快捷键体系

## 1. 双格式剪贴板设计

复制/剪切同时写入两种剪贴板载荷，兼顾站内高保真粘贴与跨标签迁移：

| 格式         | 载荷结构                                                         | 作用                                                 |
| ------------ | ---------------------------------------------------------------- | ---------------------------------------------------- |
| `text/html`  | `<span data-spinth="base64(JSON.stringify(IWidgetSnapshot[]))">` | 跨标签/跨窗口结构化备份载体                          |
| `text/plain` | `JSON.stringify(IWidgetSnapshot[])`                              | 站内粘贴第一优先解析源（外部粘贴呈 JSON 属已知取舍） |

### 1.1 粘贴解析优先级与落点规则

```text
图片文件（png/jpg → ImageService 入资产库）
  > 同文档内部缓冲 buffer
  > text/plain 的 spinth JSON 快照
  > text/html 的 data-spinth 标签
  > 普通纯文本（经 pastePlainText$ 流新建 TEXT 控件）
```

- **纯文本粘贴**：转义 `<>&`、换行转 `<br>` 包裹 `<p>`，在视口中心创建宽 240 × `measureDoc` 实测高度的 `TEXT` 控件（单事务并选中）；经 `pastePlainText$` 流解耦，组合根订阅后转交 `TextService.pasteText`，确保 `platform` 不反向依赖 `widgets`。
- **视口中心落点**：批量粘贴保持相对布局并居中于当前 `vpBounds` 中心，重新生成全部 id，新件 `zOrder` 依次置顶。
- **双通道与守卫**：快捷键走原生 `document` `copy/cut/paste` 事件（可读取粘贴文件），右键菜单走 Async Clipboard API（`navigator.clipboard`）；只读、断网阻断、右键菜单打开或富文本待装载窗口（`richAttachPending`）内全部静默拒绝。

### 1.2 引用重映射与级联复制规则

- **连线端点**：`startNodeId / endNodeId` 若目标在同批副本内则映射到新 id，在批外则解绑置 `null`。
- **编组重映射**：某 `groupId` 的存活成员**全部**入批时，副本映射为同一个**新** `groupId`（一拷贝一组，源组不变）；仅部分成员入批时副本清除 `groupId`（不把零散成员并进半组）。画布无该组存活成员（剪切粘贴 / 跨文档粘贴）且批内同组成员 ≥ 2 时同样重映射为新 `groupId`；单件始终清 `groupId`。粘贴、`Cmd+D` 与 Alt+拖拽克隆共用同一语义。
- **容器带子复制（`parentId`）**：复制/剪切前经级联复合查找自动展开并入全部存活子元素；粘贴按层级顺序**容器先入批**（自然满足容器 `zOrder < 子元素`，无需事后重写）；同批旧父映射到副本容器 id，批外父置空；粘贴批后另起事务（同撤销捕获窗）对无父副本执行落点自动归属（画笔/连线与带父副本除外）。
- **激活条随生命线复制（`lifelineId`）**：经同一级联复合查找随生命线展开；粘贴入批序为「容器 → 生命线 → 激活条 → 其余」；同批生命线映射到副本，批外删键并按落点重绑（消息不在级联内）。
- **树节点复制**：树节点按视觉序排序复制，粘贴时作为当前焦点节点的子节点插入。
- **单一克隆内核（`cloneWidgets.ts`）**：粘贴、`Cmd+D` 与 Alt+拖拽克隆共用「快照收集 → 容器/生命线级联展开 → ID/连线端点/容器父/激活条宿主/编组重映射 → points 平移 → 递增 zOrder → 单事务 add → 落点归属」实现；无父副本的落点归属在批外第二事务完成，与写入同属一个撤销捕获窗。

### 1.3 复写与智能等距连拍

- `Cmd+D` / 右键「创建副本」经 `DuplicateService` 调克隆内核：默认位移 `{ dx: 24, dy: 24 }`（世界坐标），新副本自动选中。
- **智能等距状态机**（`duplicateStep.ts` 纯函数）：首次复写使用默认偏移；若紧接着拖动这批副本，下一次偏移 = 本次偏移 + 拖拽位移，使「原件 → 首副本 → 下一副本」保持等距。`DuplicateService` 自订阅 `selector.dragCommitted$` 记录拖拽落库位移，并自订阅 `rectEditor.resizeCommitted$` / `rotateCommitted$` 与 `editingService.session$` 重置；选区切走、撤销/重做、删除、样式/对齐/层级/编组等非连拍编辑同样重置回 `(24, 24)`。
- **撤销边界**：克隆前 `stopCapturing()`、写入与落点归属后再次 `stopCapturing()`，一次用户动作 = 一步完整撤销。
- **Alt+拖拽复用**：`selector` 只做零写库虚影预览，松手经 `selector.cloneDragCommitted$` 同步流发出 `{ ids, dx, dy }`，组合根订阅后调 `ClipboardService.cloneByOffset` 走同一内核并调用 `DuplicateService.recordExternalClone`；原件不动、副本选中、取消零残留。落库的非零位移同时记入智能等距状态，紧接 `Cmd+D` 可沿该向量继续等距连拍（详见 [selection-and-transform.md](selection-and-transform.md) §3.3）。

## 2. 声明式快捷键体系

快捷键以 `DEFAULT_SHORTCUTS`（`platform/keyboard/shortcuts.ts` 单源，经 `@spinth/core` 导出供快捷键速查消费）声明，由 `KeyboardService.bindAll` 经 `hotkeys-js` 分发至组合根注入的处理器（暂不做用户自定义改键）。`W`、`D`、`?` 与 `Shift+M` 是 React 壳层键，不进入 `DEFAULT_SHORTCUTS` 的 hotkeys 绑定：

```ts
interface IShortcutDef {
  id: string; // 如 'tool.shape' / 'edit.undo'
  keys: string; // 如 'r' / 'cmd+z' / 'up+right'
  description: string;
  allowInReadonly?: boolean; // 仅视图缩放、适应屏幕、Esc 与键盘菜单
}
```

### 2.1 全局快捷键清单

| 按键                                    | 功能                                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `V` / `H` / 按住 `Space`                | 选择 / 抓手 / 临时抓手                                                                                                                          |
| `R` / `N` / `T` / `L` / `P` / `E` / `S` | 形状 / 符号 / 文本 / 连线 / 画笔 / 橡皮 / 便签                                                                                                  |
| `M` / `O` / `C` / `Q` / `U` / `B`       | 脑图 / 组织架构 / 容器 / 时序图 / 类图与 ER / BPMN                                                                                              |
| `]` / `[`                               | 橡皮半径增大 / 减小（步进 4 屏幕 px，范围 4–40，仅橡皮模式）                                                                                    |
| `Mod+Z` / `Shift+Mod+Z`                 | 撤销 / 重做                                                                                                                                     |
| `Mod+C` / `Mod+V` / `Mod+X`             | 复制 / 粘贴 / 剪切                                                                                                                              |
| `Mod+A`                                 | 全选画布全部存活图元（只读不触发）                                                                                                              |
| `Mod+D`                                 | 创建副本（智能等距连拍；阻止浏览器收藏夹默认行为）                                                                                              |
| `Mod+Shift+L`                           | 锁定 / 解锁选中（全锁→全解；只读不可用）                                                                                                        |
| `Mod+Alt+C` / `Mod+Alt+V`               | 复制 / 粘贴样式（格式刷；复制只读可用，粘贴跳过锁定件、单事务）                                                                                 |
| `Shift+M`                               | 打开/关闭小地图（UI 壳层键；只读可用）                                                                                                          |
| `Delete` / `Backspace`                  | 删除选中控件（容器连子删、树按焦点删；锁定件跳过）                                                                                              |
| `方向键` / `Shift+方向键`               | 1px / 10px 八向微移（树焦点下转为节点导航）                                                                                                     |
| `Mod+Alt+方向键`                        | 键盘四向连续建图（按源控件多态生长节点并自动选中，详见 [connectors-and-routing.md](connectors-and-routing.md) §6.2）                            |
| `Mod+=` / `Mod+-` / `Mod+0` / `F`       | 放大 / 缩小 / 100% 归位 / 适应屏幕                                                                                                              |
| `Mod+]` / `Mod+[`（`+Alt`）             | 上移 / 下移一层（置顶 / 置底）                                                                                                                  |
| `Mod+G` / `Shift+Mod+G`                 | 编组 / 解组                                                                                                                                     |
| `Tab` / `Enter` / `Mod+.`               | 树形图建子节点 / 建同级节点 / 折叠展开子树；无树焦点时单选 SHAPE/STICKY/TEXT 按 `Enter` 进编辑（其余放行原生）                                  |
| `W`                                     | 在指针处唤起/关闭同心圆组件轮盘菜单（UI 壳层键；支持 1 圈切大类、2/3 圈按需展开子图元，输入框聚焦、在途拖拽、宿主模态打开、只读或断网态不触发） |
| `D`                                     | 打开/关闭左侧图表库（UI 壳层键；输入框聚焦、宿主模态打开时不抢占）                                                                              |
| `?`                                     | 打开/关闭快捷键速查（UI 壳层键；模态打开期间画布快捷键全部静默）                                                                                |
| `Shift+F10` / `Menu`                    | 键盘打开右键菜单（只读下打开画布菜单）                                                                                                          |
| `Esc`                                   | 优先级：关菜单 → 退出编辑 → 取消橡皮在途擦除（undo 本手势且不切模式）→ 清选区 / 退回选择工具                                                    |

视口手势（非快捷键）：鼠标中键按住拖拽平移、按住 `Space` 临时平移（详见 [render-engine.md](render-engine.md) §3.1）。

### 2.2 统一输入闸门（`shortcutGateAllows`）

不依赖 `hotkeys-js` scope，所有按键经纯函数 `shortcutGateAllows` 统一裁决：

1. **编辑态隔离**：焦点在 `contentEditable` / `INPUT` / `TEXTAREA` 内时不触发画布快捷键；TipTap `.ProseMirror` 严格区分编辑态与非编辑态。
2. **富文本待装载窗口（`richAttachPending`）**：仅放行 `Esc` 退出会话，其余全静默，防止冷加载窗口内误删或切工具。
3. **模态浮层静默**：右键菜单（core 真源）或任意带 `data-spinth-ui-modal` 标记的宿主浮层（项目菜单、存储面板）打开时全静默，避免撤销/删除使已打开浮层状态失配。
4. **常驻铬件焦点隔离**：焦点位于带 `data-spinth-ui` 标记的常驻铬件子树（如 BPMN 校验面板）内时按焦点作用域全静默。
5. **只读与断网闸门**：只读态仅放行带 `allowInReadonly` 标记的视图键、`Esc` 与 `Shift+F10`；协同断网阻断态（`editBlocked`）同样拦截写操作键，保留视图键与 `Esc`。
