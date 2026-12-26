# components/ — DOM UI 组件（规格见 [`ui-layer.md`](../../../../docs/05-ui-and-platform/ui-layer.md)）

样式不自包含——宿主 app 必须提供语义令牌、工具类映射、动效类、字体与 Tailwind 源扫描五项契约。

- `Board.tsx`：画板容器——`#stage-container` 挂载、`createBoard()` 生命周期（StrictMode 双挂载防御）、主题注入、可访问宿主语义与 DEV 调试句柄。
- `toolbar/`（`Toolbar.tsx` / `ToolFlyout.tsx` / `ToolGhost.tsx` / `ToolUsageHint.tsx`）：底部 8 核心工具坞 + 图表库入口、二级菜单（portal 挂 body，roving 键盘焦点）、工具幽灵与拒用轻提示。
- `radialMenu/`（`RadialMenuHost.tsx` / `RadialMenu.tsx`）：单键 `W` 原地唤起的多同心圆组件轮盘（1 圈 8 大类 + 2/3 圈按需子图元）。
- `library/`（`DiagramLibraryPanel.tsx` / `BpmnValidationPanel.tsx`）：左侧非模态可搜索图表库抽屉与 BPMN 可选校验浮层。
- `actionBar/`（`ActionBar.tsx` / `PopoverControl.tsx` / `ActionBarRichControls.tsx`）：选中浮动操作栏（schema v2 驱动、Popover 单源互斥、富文本格式条与纯算术定位，只读态隐藏）。
- `menus/`（`ContextMenu.tsx` / `ZoomControl.tsx` / `dropdownPlacement.ts` / `menuPlacement.ts` / `menuStyles.ts`）：右键菜单、右下缩放岛、下拉菜单定位纯函数与 L3 列表菜单共享样式常量。
- `minimap/`（`Minimap.tsx`）：可折叠 2D 画布小地图（命令式订阅 rAF 合批重绘）。
- `TreeAddButtons.tsx` / `treeAddLayout.ts`：树形图焦点节点 `+` 按钮（按种类与排列方向出槽并两轴夹取）。
- `HistoryControl.tsx` / `DotGrid.tsx`：左下角历史岛与 CSS 点阵背景。
- `feedback/`（`Announcer.tsx` / `Tooltip.tsx` / `ShortcutHelpModal.tsx` / `ErrorState.tsx` / `ErrorBoundary.tsx` / `OverlayErrorBoundary.tsx` / `OfflineBar.tsx`）：状态播报、通用提示、快捷键速查模态与全局/局部异常边界。
- `Icon.tsx` 与 `icons/`：统一语义名图标注册表（`iconNames.ts`、`lucideIcons.tsx`、`svgIcons.tsx`）；业务组件禁止直接 import 图标库。
