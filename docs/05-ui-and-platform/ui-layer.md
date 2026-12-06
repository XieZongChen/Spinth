# UI 层架构、组件体系与移动端适配

## 1. 架构原则：只读镜像 + 命令分离

`@spinth/react` 是画布 SDK 与 DOM UI 之间的胶水层，遵循两条核心边界：

- **只读镜像（`spinthStore.ts` + `bridge.ts`）**：zustand 单 store 无 reducer/action，仅接收 `@spinth/core` `BoardPublicApi` 推送的 rxjs 输出流与拉取式聚合结果（`syncActionBar`、`syncMindButtons`）；高频视口流不经 React 渲染，由点阵与工具幽灵通过命令式订阅直接写入 DOM `ref`。
- **命令分离（`commands.ts`）**：纯转发 `createBoard()` 公开方法，不产生本地业务状态。
- **拖拽中隐藏浮层**：收到 `dragMove$` 时桥接层将 `actionBar` 与 `treeAddButtons` 置 `null`，避免拖拽期浮层遮挡落点；松手落库后随 `widgetsChanged$` 自动重算恢复。

## 2. 画布–DOM 坐标同步与浮层定位

不引入 `floating-ui`，全部浮层基于选区屏幕矩形采用纯算术定位 + `useLayoutEffect` 实测微调（渲染期零 DOM 读取）：

- **统一偏移常量**：`TOPBAR_HEIGHT = 44` 定义在 `@spinth/react` 唯一位置；`toScreenPoint` 输出 `<main>` 画布局部坐标，挂在 `<main>` 内的浮层直接使用局部坐标，仅「DOM 页坐标 ↔ 画布局部」互转才增减 44。
- **`ActionBar` 定位（`actionBarLayout.ts`）**：选区上方居中 + 左右视口/安全区夹取 + 顶部不足时向下翻转（按 `max(实测栏高, 40)` 判定，响应 `resize`/`orientationchange` 重算）。
- **`ContextMenu` 定位（`menuPlacement.ts`）**：首帧按估算尺寸同步定位夹取，挂载后在 `useLayoutEffect` 实测不同才重定位，按打开签名隔离实测缓存。
- **宿主浮层与铬件快捷键契约**：
  - 模态浮层（项目菜单、存储面板）根节点打 `data-spinth-ui-modal`（`UI_MODAL_ATTR`），由 `isHostUiModalOpen` 注入 core 快捷键闸门，打开期间静默画布快捷键；
  - 常驻可聚焦铬件（PWA 更新横幅、BPMN 校验面板）打 `data-spinth-ui`（`UI_CHROME_ATTR`），焦点落入其子树时按焦点作用域静默画布快捷键。

## 3. 组件体系与交互设计

### 3.1 核心画布 UI 组件（`@spinth/react`）

| 组件                                                                                | 职责与核心交互                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Board`                                                                             | `#stage-container` 挂载、StrictMode 双挂载防御、`createBoard()` 生命周期、主题注入、`role="application"` 可访问宿主；DEV 动态挂载 `__spinth` 与 `__spinthDebug`                                                         |
| `Toolbar` / `ToolFlyout`                                                            | 底部 14 钮工具坞（选择、抓手、形状 R、符号 N、文本 T、连线 L、画笔 P、橡皮 E、便签 S、树形图 M/O、容器 C、时序图 Q、类图/ER U、BPMN B）+ 常驻二级菜单（portal 挂 body，由 Toolbar 受控提供锚点坐标，测量失败 rAF 补帧） |
| `ActionBar` / `PopoverControl`                                                      | Schema v2 驱动浮动操作栏；多选含对齐六向、分布两向与编组单钮；只读态不渲染；一级栏宽护栏 480px，窄屏 `flex-wrap` 收纳                                                                                                   |
| `ContextMenu`                                                                       | 右键菜单（元素菜单含「移出容器」、画布菜单含「清理悬空连线」「导出画布 PNG」「适应屏幕」）；`role="menu"` 完整键盘协议                                                                                                  |
| `TreeAddButtons`                                                                    | 树形图焦点节点 `+` 按钮（由 `getTreeAddButtons` 产出槽位并两轴夹取）                                                                                                                                                    |
| `BpmnValidationPanel`                                                               | BPMN 可选校验结果浮层（0 告警显示通过条，多告警支持点击选中定位，Esc/写操作/离工具自动清空）                                                                                                                            |
| `ZoomControl`                                                                       | 右下角缩放胶囊（`−` / 百分比适应屏幕 / `＋`）                                                                                                                                                                           |
| `Icon`                                                                              | 语义名图标注册表（`lucideIcons` + `svgIcons` + `bpmnIcons`）；禁止业务组件直接 import 图标库                                                                                                                            |
| `Announcer`                                                                         | 全局唯一 `role="status"` polite live region（200ms 防抖播报加载完成/选中变化/工具切换/保存失败/只读切换）                                                                                                               |
| `Tooltip` / `ErrorState` / `ErrorBoundary` / `OfflineBar` / `ToolGhost` / `DotGrid` | 通用悬停提示（400ms、focus 可达）、共享 `role="alert"` 错误态（标题自动聚焦、详情可滚）、协同断网提示条（单机不可达）、指针幽灵与点阵背景                                                                               |

### 3.2 ActionBar Popover 单源互斥协议

为避免多个样式下拉面板同时打开（因 `ActionBar` 容器 `stopPropagation` 阻断了向 window 冒泡），开合状态上提为 `ActionBar` 单一受控状态 `openPopoverId: string | null`：

- 容器 `onPointerDown` 发现点击落在当前打开 popover 之外时先收起并回焦触发钮；
- `schema` 变化或 `editable` 切换往返时自动清空 `openPopoverId`；
- `PopoverControl` 经 latest-ref 透传回调，保证 Esc 与画布外点监听只随 `open` 挂卸。

### 3.3 应用壳组件与启动链路（`@spinth/app`）

- **单编辑页路由**：URL 参数 `?doc=<docId>`（缺省生成 8 位随机 id 并稳定于 `sessionStorage`）。
- **顶栏（44px）**：左侧品牌标 + `spinth` 字标 + `docId` 胶囊；右侧依次为只读徽标、`StorageStatusButton`（点击开受控 `StoragePanel`）、复制链接、新建画布、`ProjectMenu`（导出/导入 `.spinth.zip`）、主题切换。
- **启动链路**：`index.html` 静态首帧 + 内联防闪烁 `data-theme` 预置 → 生产注册 Service Worker → `TabSessionService` 判定写者角色 → 挂载 `Board` 与加载覆盖层 → `docState === 'synced'` 后展示画布与空画布快捷引导（只读态隐藏），同时 idle 预取富文本内核与（仅可写标签）资产维护链；初始化失败统一落入共享 `ErrorState`。

## 4. 主题令牌与宿主契约

- **唯一色源**：`packages/app/src/styles/tokens.css` 以 CSS 变量定义 canvas/surface/edge/ink/accent/danger/warning/工具色/阴影，`index.css` 通过 `@theme inline` 映射 Tailwind 类，`data-theme` 切换即整站换肤。
- **宿主五项契约**：使用 `@spinth/react` 的宿主必须提供语义令牌、工具类映射、动效类、字体（Nunito Variable `@fontsource`，离线可用，CJK 回退系统字）以及 Tailwind `@source '../../react/src'` 源扫描。

## 5. 移动端（390px）与窄视口重排设计

- **390px 布局矩阵**：`docId` 胶囊 `min-w-0 + truncate` 防止顶栏换行横滚；工具坞按钮保持 `40×40`（`w-max + shrink-0`）并在坞内横向滚动（页面级零横滚）；二级菜单、存储面板、项目菜单与右键菜单均采用 `fixed` + 视口/安全区夹取 + 最大高度内部滚动（项目菜单与存储面板先定位后挂载）；所有交互触控目标 `>= 24×24`。
- **320px 紧凑顶栏（WCAG 1.4.10 Reflow）**：`max-[379px]` 断点下减半顶栏间距、隐藏字标、存储按钮折叠为圆点并补 `title/aria-label`，避开 390px 截断基线，同时保障 320×640 重排与 720×450（200% 缩放代理）页面无二维滚动。
- **安全区变量**：通过 `--spinth-safe-top/right/bottom/left` 封装 `env(safe-area-inset-*)`，顶栏、工具坞、缩放胶囊、只读提示条、项目/存储面板、右键菜单与 ActionBar 全部计入安全区边距。
