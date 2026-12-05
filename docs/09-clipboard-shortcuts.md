# 09 — 剪贴板与快捷键

## 1. 剪贴板

写入双格式：

| 格式         | 内容                                                             | 用途                                                      |
| ------------ | ---------------------------------------------------------------- | --------------------------------------------------------- |
| `text/html`  | `<span data-spinth="base64(JSON.stringify(IWidgetSnapshot[]))">` | 结构化复制主载体（跨 tab / 跨设备）                       |
| `text/plain` | `JSON.stringify(IWidgetSnapshot[])`（与 HTML 标签同源）          | 粘贴解析的第一优先源；外部编辑器看到的是 JSON，属已知取舍 |

### 粘贴优先级

```
图片文件（png/jpg → imageService 资产入库）
  > 内部缓冲 buffer（同文档刚复制）
  > text/plain 的 JSON 快照
  > text/html（data-spinth 标签）
  > 纯文本建 TEXT
```

- 纯文本粘贴：非 JSON 纯文本 → `textService.pasteText`（经
  `clipboardService.onPastePlainText` 回调，platform 不反向 import widgets）——
  转义 `<>&` + 换行转 `<br>` 包 `<p>`，视口中心落点，默认宽 240 ×
  `measureDoc` 实测高度，单事务 + 选中。
- 粘贴落点 = 视口中心（`vpBounds` 中心）；相对布局保持；换 id；
  修正连线 `startNodeId/endNodeId` 引用（同批 idMap 映射，批外解绑 null）；
  粘贴件 zOrder = `genInitialOrder`（置顶）。
- 容器带子复制（specs/container-frame §4.7）：复制/剪切快照前级联展开
  （容器并入全部存活子元素）；粘贴 `parentId` 按桶重映射（同批旧父 → 新容器
  id，一拷贝一容器；批外父置空——原归属不随副本走，否则副本被原容器级联带走）；粘贴批
  **容器先入批**——zOrder 按入批序递增生成，副本容器天然在批内子元素之下
  （I3；不做事后钳制写入，见 docs/02 容器归属不变量末条）；粘贴批之后另起事务做
  落点归属：无父副本完全落进存活容器即归属（与拖放落点同款判据；同一捕获窗
  = 一步 undo），带父副本与画笔 / 连线副本不参与。右键菜单「移出容器」= 选中集清
  parentId（经 `updateSelectedStyle({parentId: undefined})` 通用通道分流
  FrameService.detachSelection，I5 唯一写入口）。
- 激活条随生命线复制（specs/sequence-diagram §5.4）：复制 / 剪切经同一个级联复合
  查找展开（生命线并入其绑定的激活条）；粘贴时 `lifelineId` 同批生命线 → 指向副本、
  批外 → 删键，随后在落点归属那一步按落点重绑（无绑定的条落在轴上即绑定并归中，
  同一事务重路由宿主消息）。粘贴入批序是层级排序：容器最先，其后生命线先于激活条，
  其余保持快照序。消息不在级联内——只复制生命线时锚定其上的消息不随行。
- 落点超出视口 → `zoomFromClipboard` 平移找回。
- 通道：
  - 快捷键：document 原生 copy/paste/cut 事件（可读 Files）；
  - 右键菜单：Async Clipboard API（`navigator.clipboard.write/read`）；
  - 脑图复制：节点按 Y 排序；粘贴 = 作为目标节点的子节点插入。
- 守卫：右键菜单打开 / 断网 / 只读时一票否决。

## 2. 快捷键

声明式注册表：

```ts
interface IShortcutDef {
  id: string; // 'tool.shape' / 'edit.undo'
  keys: string; // 'r' / 'cmd+z' / 'up+right'
  description: string;
  allowInReadonly?: boolean; // 视图类键 + esc
}
```

- `DEFAULT_SHORTCUTS`（shortcuts.ts 唯一权威）+ `KeyboardService.bindAll`
  按 id 分发到 `IShortcutHandlers`（组合根注入）。当前是 switch 分发，
  无用户改键能力。
- 编辑器内外分区：不走 hotkeys-js scope，靠 filter 闸门（`isEditableTarget` +
  capture 相快照）统一裁决。

### 快捷键清单

| 键                    | 动作                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------ |
| v / h                 | 选择 / 抓手                                                                          |
| r / n / t / l / p / s | 形状 / 符号 / 文本 / 连线 / 画笔 / 便签（脑图 m、组织架构 o；橡皮 e）                |
| c                     | 容器（specs/container-frame；f 已被「适应屏幕」占用）                                |
| q                     | 时序图（specs/sequence-diagram；图元种类经工具坞二级菜单选）                         |
| u / b                 | 类图 / ER、BPMN（specs/uml-er §5、specs/bpmn.md §4；图元与流经工具坞二级菜单选）     |
| ] / [                 | 橡皮增大 / 减小（步进 4 屏幕 px，4~40 钳制；仅 eraser 模式）                         |
| space（按住）         | 临时抓手                                                                             |
| cmd/ctrl+z            | 撤销；shift+cmd/ctrl+z 重做                                                          |
| cmd/ctrl+c / v / x    | 复制 / 粘贴 / 剪切                                                                   |
| delete / backspace    | 删除选中                                                                             |
| 方向键（+shift）      | 1px（10px）微移，支持八向组合                                                        |
| cmd/ctrl+= / - / 0    | 放大 / 缩小 / 100% 精确归位                                                          |
| f                     | 适应屏幕                                                                             |
| cmd/ctrl+] / [        | 上移 / 下移一层（alt = 置顶 / 置底）                                                 |
| cmd/ctrl+g            | 编组；shift+cmd/ctrl+g 解组                                                          |
| tab / enter           | 树子节点 / 同级节点（无树焦点时不吞键，Tab 走原生焦点序列）                          |
| cmd/ctrl + .          | 折叠/展开焦点子树（specs/tree-diagrams §8.2；无子 no-op）                            |
| 方向键                | 树焦点下为节点导航（mind 横竖向/org 语义见 docs/22 §7），不落回 1px 微移             |
| shift+f10 / menu      | 打开右键菜单（只读可用，画布菜单；锚点 = 选中外接矩形中心/页面中心）                 |
| esc                   | 退出编辑 / 清选 / 取消工具（橡皮拖动中 = undo 本手势且不切模式）；菜单开着时只关菜单 |

### filter 闸门

- contentEditable / INPUT / TEXTAREA 内不触发；TipTap `.ProseMirror` 区分编辑/选中态。
- 富文本内核待 attach（`richAttachPending`，docs/17 §3.1）：编辑器尚未出现、焦点
  仍在画布，闸门按 pending 判定——除 Esc 外全静默；Esc 退出会话。剪贴板
  document 通道同窗口内 no-op（不建件、不改内部 buffer）。
- UI 模态浮层（右键菜单 / 项目菜单 / 存储面板）开着时全静默——浮层内容基于打开
  瞬间的状态，撤销/删除会让它指向已失效对象；浮层内操作走浮层自身控件。闸门在
  `shortcutGateAllows` 纯函数（shortcuts.ts，真值表单测在彼）；来源双源取或：
  右键菜单开合（core `contextMenu`）∥ 宿主浮层谓词（`IBoardConfig.isUiModalOpen`
  注入，`@spinth/react` 的 `isHostUiModalOpen` 查询面板根节点
  `data-spinth-ui-modal` 标记——面板条件渲染，标记存在 ⟺ 打开）。
- 焦点在宿主铬件（`data-spinth-ui` 子树，如 PWA 更新横幅）内时全静默——铬件内
  的按键是控件语义，不得落到画布（横幅常驻故不走 modal 闸门，按焦点作用域判定，
  判定函数 `isHostChromeTarget` 与模态源同在 shortcuts.ts）。
- 树 Tab/Enter 无图可建时放行原生键序（handler 返回 false = 未消费）。
- 断网态可用：视图类缩放键 + f + esc；工具键被拦；space 临时抓手指在 hotkeys 体系外。
- 只读态：视图四键 + esc 可用；工具/删除/undo 被拦。
- 只读态右键：菜单降级为画布菜单（不建选区、粘贴与元素项不可达，docs/21 §4）。
