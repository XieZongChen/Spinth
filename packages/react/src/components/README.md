# components/ — DOM UI 组件（规格见 [`ui-layer.md`](../../../../docs/05-ui-and-platform/ui-layer.md)）

样式不自包含——宿主 app 必须提供语义令牌、工具类映射、动效类、字体与 Tailwind 源扫描五项契约。

- `Board.tsx`：画板容器——`#stage-container` 挂载、`createBoard()` 生命周期（StrictMode 双挂载防御）、主题注入、可访问宿主语义与 DEV 调试句柄。
- `Toolbar.tsx` / `ToolFlyout.tsx`：底部 14 钮工具坞 + 常驻二级菜单（portal 挂 body，roving 键盘焦点，390px 内部横滚）。
- `ActionBar.tsx` / `PopoverControl.tsx`：选中浮动操作栏（schema v2 驱动、Popover 单源互斥、纯算术 + `useLayoutEffect` 实测定位，只读态隐藏）。
- `ContextMenu.tsx`：右键菜单（`role="menu"` 键盘协议、边缘翻转与安全区夹取）。
- `TreeAddButtons.tsx`：树形图焦点节点 `+` 按钮（按种类与排列方向出槽并两轴夹取）。
- `BpmnValidationPanel.tsx`：BPMN 可选校验结果轻浮层（支持点击条目选中定位）。
- `ZoomControl.tsx`：右下角缩放胶囊。
- `Announcer.tsx`：全局唯一 `role="status"` polite live region 状态播报器。
- `Tooltip.tsx`：通用悬停提示（400ms 延迟、focus 可达、disabled 抑制）。
- `ErrorState.tsx` / `ErrorBoundary.tsx`：共享 `role="alert"` 错误态与渲染异常边界。
- `OfflineBar.tsx`：离线提示条（协同宿主专用，单机不可达）。
- `ToolGhost.tsx` / `DotGrid.tsx`：指针跟随幽灵与 CSS 点阵背景（命令式订阅直写 ref，不进 React 渲染）。
- `Icon.tsx` 与 `icons/`：统一语义名图标注册表（`iconNames.ts`、`lucideIcons.tsx`、`svgIcons.tsx`、`bpmnIcons.tsx`）；业务组件禁止直接 import 图标库。
