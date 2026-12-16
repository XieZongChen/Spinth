# UI 层架构与组件体系

## 1. 架构原则：只读镜像 + 命令分离

`@spinth/react` 是画布 SDK 与 DOM UI 之间的胶水层，遵循两条核心边界：

- **只读镜像（`spinthStore.ts` + `bridge.ts`）**：zustand 单 store 无 reducer/action，仅接收 `@spinth/core` `BoardPublicApi` 推送的 rxjs 输出流与拉取式聚合结果（`syncActionBar`、`syncMindButtons`）；高频视口流不经 React 渲染，由点阵与工具幽灵通过命令式订阅直接写入 DOM `ref`。
- **命令分离（`commands.ts`）**：纯转发 `createBoard()` 公开方法，不产生本地业务状态。
- **手势期隐藏浮层**：公开 `dragMove$` 汇聚选择器拖拽、`RectEditor.resizeMove$` 缩放预览与旋转预览（缩放/旋转不回灌 `selector.dragMove$`），收到后桥接层将 `actionBar` 与 `treeAddButtons` 置 `null`，避免手势期遮挡；松手落库后随 `widgetsChanged$` 自动重算恢复。

## 2. 画布–DOM 坐标同步与浮层定位

不引入 `floating-ui`，全部浮层基于选区屏幕矩形采用纯算术定位 + `useLayoutEffect` 实测微调（渲染期零 DOM 读取）：

- **零顶栏偏移**：画布 `<main>` 占满 `100dvh`，顶边为 0；`toScreenPoint` 输出画布局部坐标，与页面坐标在默认视口下重合，挂在 `<main>` 内的浮层直接使用局部坐标。
- **`ActionBar` 定位（`actionBarLayout.ts`）**：选区上方居中 + 左右视口夹取；上方让位覆盖 SHAPE/STICKY/TEXT/IMAGE/SYMBOL/COMPARTMENT 的外置连接点与快捷按钮，下翻时为上述类型及 FRAME 让出底部 34px；顶栏左右悬浮岛作为横向相交障碍提高上方最小留白；按 `max(实测栏高, 40)` 翻转，下翻后按画布可视高度夹住底边避免越出可视区。测量记录栏宽高、画布宽高与顶栏障碍并响应 `resize` 重算。
- **`ContextMenu` 定位（`menuPlacement.ts`）**：首帧按估算尺寸同步定位夹取，挂载后在 `useLayoutEffect` 实测不同才重定位，按打开签名隔离实测缓存。
- **`PopoverControl` 定位**：面板水平跟随触发钮并夹取视口；垂直按触发钮上下剩余空间自适应翻转（`bottom-full mb-2` / `top-full mt-2`），`open` 期间监听 `window.resize` 重算，限高 `calc(100dvh - 5rem)` 内滚；选项超过 8 项且无自定义取色时采用 5 列规则网格，其余保持 `flex-wrap`。
- **顶栏下拉面板**：项目菜单与存储面板在打开期间监听 `window.resize` 与 `visualViewport.resize`，基于最新锚点矩形重算 fixed 定位与视口夹取，关闭或卸载时清理监听。
- **宿主浮层与铬件快捷键契约**：
  - 模态浮层（项目菜单、存储面板、缩放预设菜单、快捷键速查）根节点打 `data-spinth-ui-modal`（`UI_MODAL_ATTR`），由 `isHostUiModalOpen` 注入 core 快捷键闸门，打开期间静默画布快捷键；
  - 常驻可聚焦铬件（如 BPMN 校验面板）打 `data-spinth-ui`（`UI_CHROME_ATTR`），焦点落入其子树时按焦点作用域静默画布快捷键。

### 2.1 毛玻璃浮层分层

毛玻璃颜色、边框、阴影、内高光与 filter 全部收敛在 `styles/tokens.css`（`--spinth-surface-glass` / `--spinth-surface-glass-hover` / `--spinth-border-glass` / `--spinth-shadow-glass` / `--spinth-glass-rim` / `--spinth-glass-filter`），经 `@theme inline` 暴露为 `surface-glass` 语义类。

- **遮罩与色块边界**：模态/抽屉遮罩统一走 `bg-backdrop`（`--spinth-backdrop`：浅 `rgba(24, 22, 44, 0.28)` / 深 `rgba(0, 0, 0, 0.56)`），不从 ink/black 混色；玻璃面上的前后景色块描边用 `border-ink/15`，激活色块底用 `bg-accent-soft`、选中环用 `ring-2 ring-accent` 且不叠加 `ring-offset`，避免半透明玻璃上露出不透明底色。
- **叶子玻璃**用 `.spinth-glass`（`blur(26px) saturate(...)`）：右键菜单、项目菜单、缩放预设、工具二级菜单、Popover、存储面板、图表库、BPMN 校验、只读提示，以及底部工具坞、左下历史岛、BoardsDrawer、快捷键速查弹窗、空画布模板容器。自身不再嵌套子毛玻璃菜单。
- **含子弹出菜单的宿主条**（顶部左右岛、`ActionBar`、右下缩放主胶囊）用 `.spinth-glass-host`：玻璃底板由 `::before`（`inset:0`、`z-index:-1`、`border-radius:inherit`）承载；宿主元素本身不写 `backdrop-filter` 与 `isolation`，否则会成为 Backdrop Root 与 `position:fixed` 包含块，导致子 `ProjectMenuPanel` / `StoragePanel` 的视口坐标偏移且无法模糊画布。宿主只提供局部 `position:relative; z-index:0`，`absolute/z-10` 等 utilities 仍可覆盖。
- **保持实底**：小地图、画布标题输入、搜索/重命名输入框、`kbd` 键帽、`docId` 胶囊、只读/状态徽标、Tooltip 与 `ErrorState` 继续用 `bg-surface` 系，不参与玻璃。
- **右上角层级**：项目菜单/存储面板等顶栏下拉使用 `z-30`，BPMN 校验浮层降到 `z-20` 礼让。
- **降级**：`@supports not (...backdrop-filter...)` 与 `prefers-reduced-transparency: reduce` 下玻璃变量回退为 `surface / surface-hover / border`，filter 置 none，rim 置 transparent，阴影回退 `shadow-pop`。

## 3. 组件体系与交互设计

### 3.1 核心画布 UI 组件（`@spinth/react`）

| 组件                                                                                | 职责与核心交互                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Board`                                                                             | `#stage-container` 挂载、StrictMode 双挂载防御、`createBoard()` 生命周期、主题注入、`role="application"` 可访问宿主；DEV 动态挂载 `__spinth` 与 `__spinthDebug`                                                                                                                                                                                                                                                                                                                                                                                       |
| `Toolbar` / `ToolFlyout`                                                            | 底部 8 核心工具（选择、抓手、形状、便签、文本、连线、画笔、橡皮）+ 图表库入口；专业模式（符号/容器/树/时序/UML/BPMN）仍由单字母快捷键激活，二级菜单在图表库按钮上方按需挂载（portal 挂 body，测量失败 rAF 补帧）                                                                                                                                                                                                                                                                                                                                      |
| `HistoryControl`                                                                    | 左下角撤销/重做悬浮岛（`data-spinth-history`），只读或历史空时禁用，Tooltip 带快捷键键帽                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `DiagramLibraryPanel`                                                               | 左侧非模态图表库抽屉（按需 `React.lazy`）：中文标签 + 中英文搜索 + 7 组可折叠卡片；打开时全组默认收起，搜索词非空自动展开命中组、清空恢复手动态；点选只写工具默认参数，不关闭面板                                                                                                                                                                                                                                                                                                                                                                     |
| `ShortcutHelpModal`                                                                 | `?` 快捷键速查模态（按需 `React.lazy`）：消费 `DEFAULT_SHORTCUTS` 并补 `D` / `?` / `Shift+M`，挂 `UI_MODAL_ATTR`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ActionBar` / `PopoverControl`                                                      | 独立懒加载 chunk（选中后出现，守住首屏预算）；Schema v2 驱动浮动操作栏；相邻 `group` 变化插竖分隔线；多选「对齐与分布 ▾」收拢六向/两向并附编组单钮与公共样式交集；追加锁定/格式刷动作，全锁 `lockedOnly` 只留「解锁」；`allowRichFormat !== false` 的 html 编辑态追加 B/I/U/S/无序列表格式组（SYMBOL/LINE 不出现）；激活态使用 `bg-accent-soft text-accent-ink` 区分玻璃 hover，Popover 色块选中环用无 offset 的 `ring-accent`，选项级禁用与 Mixed 图标兜底；上下自适应翻转与 >8 项 5 列网格；只读态不渲染；一级栏宽护栏 480px，窄屏 `flex-wrap` 收纳 |
| `BoardsDrawer`                                                                      | 左上岛「我的画布」入口（按需 `React.lazy`）：搜索/新建空白/当前高亮/行内重命名/二次确认删除；挂 `UI_MODAL_ATTR`，打开自动聚焦搜索、Escape 关闭回焦；当前画布删除先释放 Board 再删库并导航。                                                                                                                                                                                                                                                                                                                                                           |
| `EmptyCanvasTemplates`                                                              | 空画布 6 类模板卡（标准流程图/思维导图/组织架构/UML 时序/类图与 ER/BPMN 流程）；按需动态 import 模板数据，单事务 + 一步撤销；快捷键提示用行内 `kbd`，模板按钮为 `text-2xs` 字号并带悬挂色托与按压反馈；仅 cursor/hand 可交互，创作工具态整层透传指针。                                                                                                                                                                                                                                                                                                |
| `ContextMenu`                                                                       | 按打开状态懒加载的面板；元素菜单含「锁定/解锁」「复制样式」「粘贴样式」「创建副本」「移出容器」，画布菜单含「全选」「清理悬空连线」「导出画布 PNG」「适应屏幕」；全选在空画布/只读禁用；`role="menu"` 完整键盘协议                                                                                                                                                                                                                                                                                                                                    |
| `TreeAddButtons`                                                                    | 树形图焦点节点 `+` 按钮（由 `getTreeAddButtons` 产出槽位并两轴夹取）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `BpmnValidationPanel`                                                               | 按需懒加载的 BPMN 可选校验结果浮层（0 告警显示通过条，多告警支持点击选中定位，Esc/写操作/离工具自动清空；关闭钮用 `Icon close`）                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ZoomControl`                                                                       | 右下角缩放岛（`−` / 百分比预设菜单 / `＋` / `?`）；缩放预设菜单按需懒加载，含 50/100/200、适应屏幕、网格吸附与小地图开关，开关项以行尾固定宽 check 图标表达勾选并保留 `menuitemcheckbox`/`aria-checked`，打开时挂 `UI_MODAL_ATTR`；菜单打开时小地图左移避让；`Shift+M` 切换小地图（输入态/宿主模态静默，只读可用）                                                                                                                                                                                                                                    |
| `Minimap`                                                                           | 右下缩放岛正上方按需 `React.lazy` 的 176×112 2D canvas：缩略块 + 视口框（描边读 `--spinth-accent`，`data-theme` 变化经 MutationObserver 触发重绘），命令式订阅 `widgetsChanged` / `vpBounds` 并 rAF 合批重绘（不进入 React 渲染循环）；点击/拖动 `panToWorld`，零 Yjs 写；缩放菜单打开时向左错开并带右上角关闭钮。                                                                                                                                                                                                                                    |
| `Icon`                                                                              | 语义名图标注册表（`lucideIcons` + `svgIcons`）；禁止业务组件直接 import 图标库                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Announcer`                                                                         | 全局唯一 `role="status"` polite live region（200ms 防抖播报加载完成/选中变化/工具切换/保存失败/只读切换）                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Tooltip` / `ErrorState` / `ErrorBoundary` / `OfflineBar` / `ToolGhost` / `DotGrid` | 通用悬停提示（portal 挂 body + fixed 自动翻转/视口夹取，400ms、focus 可达，不撑滚动容器）、共享 `role="alert"` 错误态（标题自动聚焦、详情可滚）、协同断网提示条（单机不可达）、工具幽灵与点阵背景；sticky/shape/frame/mind/org 输出 1:1 缩放感知轮廓（pageScale 订阅直写 width/height/transform，零 React 重渲染），其余工具保持 32×32 徽标                                                                                                                                                                                                           |

### 3.2 ActionBar Popover 单源互斥协议

为避免多个样式下拉面板同时打开（因 `ActionBar` 容器 `stopPropagation` 阻断了向 window 冒泡），开合状态上提为 `ActionBar` 单一受控状态 `openPopoverId: string | null`：

- 容器 `onPointerDown` 发现点击落在当前打开 popover 之外时先收起并回焦触发钮；
- `schema` 变化或 `editable` 切换往返时自动清空 `openPopoverId`；
- `PopoverControl` 经 latest-ref 透传回调，保证 Esc 与画布外点监听只随 `open` 挂卸。

### 3.3 应用壳组件与启动链路（`@spinth/app`）

- **单编辑页路由**：URL 参数 `?doc=<docId>`（缺省生成 8 位随机 id 并稳定于 `sessionStorage`）。
- **四角悬浮岛**：`<header>` 为 `pointer-events-none` 的 fixed 语义地标，两座岛自身 `pointer-events-auto`，中间空白透传画布。左上岛 = 品牌标 + `spinth` 字标 + 行内可编辑 `CanvasTitle`（localStorage `spinth.boards.v1` 并镜像 `spinth:title:<docId>`，默认回显 docId）+ 「我的画布」抽屉入口（`BoardsDrawer`）+ `ProjectMenu`；右上岛 = 只读徽标（仅只读）+ `StorageStatusButton` + 主题切换。顶部两岛外框保持 `rounded-2xl`，岛内图标按钮统一 `h-8 w-8 rounded-xl`，存储触发钮 `min-h-8 rounded-xl px-2.5`，只读胶囊 `min-h-7 rounded-lg`；画布标题胶囊保持不透明 `bg-surface-hover` 与既有可访问名。左下 `HistoryControl`，底部中央 `Toolbar`，右下 `ZoomControl`（含按需懒加载的 `Minimap` 与 `ShortcutHelpModal`）。
- **ProjectMenu 聚合**：新建画布、复制本文档链接、导出/导入 `.spinth.zip`、导出画布 PNG、网格吸附；面板按需 `React.lazy`，左对齐触发钮并夹取视口。
- **启动链路**：`index.html` 静态首帧 + 内联防闪烁 `data-theme` 预置 → `TabSessionService` 判定写者角色 → 挂载 `Board` 与加载覆盖层 → `docState === 'synced'` 后展示画布与空画布快捷引导（只读态隐藏），同时 idle 预取富文本内核与（仅可写标签）资产维护链；初始化失败统一落入共享 `ErrorState`。

## 4. 主题令牌与宿主契约

- **唯一色源**：`packages/app/src/styles/tokens.css` 以 CSS 变量定义 canvas/surface/edge/ink/accent/danger/warning/工具色/阴影/滚动条，`index.css` 通过 `@theme inline` 映射 Tailwind 类，`data-theme` 切换即整站换肤。
- **遮罩与强调前景**：`--spinth-backdrop` 映射 `bg-backdrop` 专供模态/抽屉遮罩；`--spinth-accent-ink` 映射 `text-accent-ink`，作为 `accent-soft` 上的文字/图标前景（浅 `#5b3ad6` / 深 `#b3a1ff`），激活态统一 `bg-accent-soft text-accent-ink` 以区别 hover 玻璃态；`--spinth-accent-strong` 保留宿主兼容，不用于新组件。
- **动效类**：`.pop-fade-in`（仅透明度 0.12s，挂菜单/弹出面板/Tooltip 根节点，禁用 transform/scale/translate 以保护首帧实测定位）、`.backdrop-in`（0.14s）、`.modal-in`（scale 0.97→1，0.15s）、`.drawer-in`（translateX -8px→0，0.16s），后三者挂模态/抽屉；按钮按压统一 `active:scale-95` 且过渡覆盖 `scale`。`prefers-reduced-motion: reduce` 下四个入场动画全部 `animation: none`。
- **细窄滚动条**：`--spinth-scrollbar-thumb` / `--spinth-scrollbar-thumb-hover` 提供浅/深双主题半透明滑块色；`index.css` 的 `@layer base` 对 `*` 同时声明标准 `scrollbar-width/color` 与 6px WebKit 滚动条，覆盖所有滚动容器。
- **宿主五项契约**：使用 `@spinth/react` 的宿主必须提供语义令牌、工具类映射、动效类、字体（Nunito Variable `@fontsource`，本地打包，CJK 回退系统字）以及 Tailwind `@source '../../react/src'` 源扫描。
- **窄窗口防溢出保护**：左上岛标题与顶部两岛均 `min-w-0 + truncate` 并夹取视口；工具坞在视口较窄时允许内部横向滚动（页面级零横滚）；图表库抽屉、二级菜单、项目菜单、存储面板、右键菜单与 ActionBar 均带视口边缘夹取与最大高度内部滚动，确保桌面分屏与 200% 浏览器缩放下交互完整。
