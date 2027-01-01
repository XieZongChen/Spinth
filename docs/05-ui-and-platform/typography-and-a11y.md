# 字号单位体系、对比度规范与可访问性

## 1. 设计目标与 WCAG 2.2 AA 对齐

面向所有 UI 铬件（顶部悬浮岛、工具坞、图表库、二级菜单、操作栏、右键菜单、项目菜单、存储面板、缩放菜单、快捷键弹窗、提示条、错误态）建立可持续自动守卫的 WCAG 2.2 AA 基线：

- **文本与页面缩放（1.4.4）**：浏览器默认字号放大至 200%（16px → 32px）或桌面 1440×900 页面缩放 200%（720×450）时，全部铬件文字随根字号等比缩放，无裁切、无重叠、页面无二维滚动（`#stage-container` 画布本身属二维内容豁免）；
- **对比度（1.4.3 / 1.4.11）**：浅/深双主题下文本前景 `>= 4.5:1`，图形、焦点环与控件边界 `>= 3:1`；
- **键盘与屏读（2.1.1 / 2.4.3 / 4.1.2 / 4.1.3）**：全铬件键盘可达、工具栏与菜单统一 roving focus、稳定可访问名与状态播报。

## 2. 铬件 rem 字号体系

画布世界文字与 UI 铬件属于两套独立单位系统，**铬件内部字号严格统一为 `rem`**，禁止使用 `px`、`em`、`vw` 或 `clamp()`：

- **根字号锚点**：`packages/app/src/index.css` 显式声明 `html { font-size: 100% }`，尊重用户浏览器默认字号设置（禁止写死像素或 `62.5%`）。
- **令牌与刻度**（按 `px / 16` 换算，默认 16px 根字号下对应 10/11/13/15px）：
  - Tailwind 默认刻度：`text-xs`（`0.75rem`，带行高）、`text-sm`（`0.875rem`，带行高）；
  - 自定义只给字号令牌（不覆写行高，继承根 `1.5`）：`text-3xs`（`0.625rem` / 10px）、`text-2xs`（`0.6875rem` / 11px）、`text-md`（`0.8125rem` / 13px）、`text-brand`（`0.9375rem` / 15px 悬浮岛字标）；需要继承根行高的 12px 场景写 `text-[0.75rem]`。
- **弹性容器配套**：文字撑高的容器不写死 `px` 高度（菜单行使用 `min-h-[2.125rem]`、右键菜单宽 `13.5rem + max-w-[calc(100vw-1rem)]`、Tooltip `w-max` + 视口上限折行）；依赖面板尺寸的浮层采用实测重定位。
- **px 合理保留区**：文档世界字号（由视口 zoom 缩放）、PIXI 文本渲染、DOM 编辑浮层（须与画布逐像素对齐）、Canvas 测量字体串、交互几何阈值、1px 描边/阴影、媒体查询断点与图标尺寸。
- **自动化护栏**：`scripts/check-font-units.mjs` 纳入 `pnpm verify` 与 CI gate，拦截 `@spinth/core`、`@spinth/app` 两包源码与 `packages/app/index.html` 中四类非白名单 `px` 字号写法。

## 3. 语义色角色拆分与对比度规范

色彩令牌按**图形角色**与**前景文本/图标角色**严格拆分，杜绝浅/深主题对比度失效：

- **危险色**：`danger` 仅用于图形、圆点与描边（`>= 3:1`）；危险文字与图标一律使用 `danger-ink`（浅 `#b42318` / 深 `#ff6369`，`>= 4.5:1`），危险提示采用 `soft` 底 + `danger-ink` 字 + `danger` 描边，禁止白字压红底。
- **强调色**：`accent` 用于焦点环、图形与描边（`>= 3:1`）；填充主按钮一律使用 `accent-fill` + `on-accent`（组件禁止硬编码 `text-white`）。`accent-ink` 是 `accent-soft` 上的文字/图标前景（浅 `#5b3ad6` / 深 `#b3a1ff`，双主题对 `accent-soft` 均 `>= 5.9:1`），激活态统一 `bg-accent-soft text-accent-ink` 以与 hover 玻璃态区分；`accent-strong` 仅保留宿主兼容。
- **遮罩色**：`--spinth-backdrop`（浅 `rgba(24, 22, 44, 0.28)` / 深 `rgba(0, 0, 0, 0.56)`）是模态/抽屉唯一遮罩色，不承担文本前景；深色下保持纯黑半透明以维持底层对比度。
- **三级弱文本**：`text-3` 按最暗实际底面（`surface-hover`）定值（浅 `#67677a` / 深 `#9c9ca9`）。
- **工具主题色**：拆分为本体色（画布色点、幽灵预览）与 `tool-*-ink`（`soft` 激活底上的文字与图标前景，统一按 `>= 4.5:1` 定值，涵盖纯文本选项如字号与线宽数字）。
- **真机计算样式护栏**：`e2e/a11y.spec.ts` 从浏览器实时 `getComputedStyle` 提取双主题 22 组令牌配对与激活元素对比度断言，测试内不硬编码色值。
- **玻璃面合成对比度**：半透明 `surface-glass` 先按 source-over 合成到真实底色（`surface-glass` over `canvas`；`surface-glass-hover` over `surface-glass` over `canvas`）再计算。`text-1 / text-2 / text-3 / danger-ink` 在浅/深两主题的 glass 与 hover 四个面上均 `>= 4.5:1`；实测浅色 16.57/6.40/5.47/6.50 与 14.74/5.69/4.86/5.78，深色 13.18/6.39/5.67/5.30 与 11.37/5.51/4.89/4.57。
- **玻璃面上的色块**：前后景色块描边用 `border-ink/15`；激活色块底 `bg-accent-soft`，选中环 `ring-2 ring-accent` 不叠加 `ring-offset`，避免半透明玻璃上露出不透明底色。
- **动效降级**：`prefers-reduced-motion: reduce` 下全部 7 个入场与脉冲动画类（`.pop-fade-in` / `.backdrop-in` / `.modal-in` / `.drawer-in` / `.dock-in` / `.flyout-in` / `.spark-pulse`）统一置 `animation: none`，入场即时呈现；`active:scale-95` 仅作用于按下态，不改变闲置几何。
- **通透度护栏**：`a11y.spec.ts` 断言玻璃面 `backdrop-filter` 含 `blur(`/`saturate(` 且 blur 半径 `>= 20px`，浅色背景 alpha 0.74–0.84、深色 0.76–0.86；CSSOM 分别校验 `prefers-reduced-transparency` 与 `@supports ... backdrop-filter` 降级规则存在，不合并为单一布尔。

## 4. 键盘导航协议、焦点管理与屏读语义

### 4.1 统一 Roving Focus 协议

`packages/app/src/a11y/rovingFocus.ts`（纯函数：方向步进、跳过禁用项、首尾环绕）与 `useRovingFocus` hook 为菜单容器提供单一键盘焦点协议：

- `Toolbar`（`role="toolbar"`，单 Tab 停靠，方向键在工具间移动）；
- `ActionBar`（`role="toolbar"`，`aria-label="元素操作栏"`，单 Tab 停靠、左右方向键在一级按钮间移动；Popover 面板内按键 `stopPropagation` 不冒泡到工具栏）；
- `ToolFlyout`（`role="menu"`，支持双向方向键，工具按钮声明 `aria-haspopup / aria-expanded / aria-controls`）；
- `ContextMenu`（`role="menu"` + `menuitem / separator`，打开聚焦首非禁用项，支持方向键、`Home`/`End`、`Esc`/`Tab` 关闭并归还触发前焦点，点外部关闭不强抢焦点）；
- `PopoverControl` 面板、`ProjectMenu` 与缩放预设菜单（`role="menu"`，`autoFocus` 仅在挂载/清空重建时一次性触发，防止忙碌文案重渲染抢走焦点）。

### 4.2 右键与编辑焦点保护

- 模态对话框（`ShortcutHelpModal` / `BoardsDrawer` / `MermaidImportModal` / `MermaidExportModal`）统一经 `useFocusTrap(containerRef, active)` 约束 Tab 与 Shift+Tab 在可聚焦项首尾环绕，焦点在容器外时拉回对应首/末项，无可用项阻止默认行为，`active=false` 即解除；过滤 disabled / `aria-hidden` / hidden 且不依赖 `offsetParent`；
- 视口指针分发层过滤非主键（`e.button != null && e.button !== 0`），防止右键已选中图元同时触发内联编辑器抢走菜单焦点；`ContextMenuService` 打开菜单前先关闭活动编辑会话；
- 焦点归还记录排除菜单自身内部元素，防 StrictMode 双挂载污染回焦目标；
- 模态抽屉（我的画布）Escape 先取消行内重命名再关闭，遮罩点击关闭归还焦点到左上岛触发钮。

### 4.3 屏读宿主与状态播报

- **画布宿主**：`#stage-container` 声明 `role="application"`、中文可访问名称与快捷键帮助描述，内部 WebGL `<canvas>` 标记 `aria-hidden="true"`；
- **状态播报（`Announcer`）**：唯一 `role="status"` `aria-live="polite"` 区域，200ms 防抖差分播报（工具切换优先级高于选区清空，避免换工具清选时播报噪音）；
- **错误态（`ErrorState`）**：唯一 `role="alert"`，挂载自动聚焦标题，错误信息支持任意换行与滚动。
- **悬浮岛 Tab 序**：左上岛标题 / 我的画布 / 项目菜单、右上岛存储 / 主题共 5 个按钮，第 6 次 Tab 到达 `#stage-container`，下一次 Tab 进入工具坞单停靠；左下历史岛与右下缩放岛在工具坞之后。`ProjectMenu`、存储面板、缩放预设菜单、`BoardsDrawer`、`ShortcutHelpModal`、`MermaidImportModal` 与 `MermaidExportModal` 均挂 `data-spinth-ui-modal`，Escape 独占关闭并回焦触发钮。

## 5. 已知可访问性挂账

以下大项需要独立架构或产品决策，保持透明挂账：

- **画布元素级读屏朗读**：需要独立于 WebGL 的语义镜像内容层与虚拟游标；
- **`ToolFlyout` 键盘 Tab 顺序**：为避免被工具坞横向滚动容器裁剪而采用 portal 挂载至 `body`，面板位于文档 Tab 序末尾（已通过 `aria-controls` 关联）；
- **画布图形与 `ToolGhost` 对比度**：幽灵预览属半透明非文本图形，是否提升至 `3:1` 视产品视觉判断；
- **图标随根字号缩放与字号刻度归一**：列为独立设计评审项；
- **桌面 VoiceOver 人工巡检**：按需在 macOS 真实设备验证。
