# 渲染引擎、视口与 PNG 导出

## 1. 设计目标与舞台分层

- **按需渲染**：静止画布零 GPU 消耗；同帧多次状态变更合并为一次 WebGL 渲染。
- **视口状态单一来源**：`vpScale$`、`vpBounds$`、`vpTransform$` 由视口统一派发并节流。
- **舞台分层解耦**：业务控件层、交互辅助层与页面背景层严格隔离。

```text
Stage（WebGL canvas 透明，backgroundAlpha: 0）
 └── Viewport（pixi-viewport）
      ├── widgetLayer   控件层（按 zOrder 字典序物理排序）
      └── optionLayer   交互层（悬停轮廓 / 选区框 / 缩放手柄 / 参考线 / 框选 / 协同光标，恒在上）

DOM 层（canvas 之下）：画布底色（--spinth-canvas）+ DotGrid 点阵背景
```

画布底色与点阵属于页面装饰而非画布内容：不进 WebGL、不参与 `zOrder` 与视口裁剪，也不混入 PNG 导出。

## 2. PIXI 8 适配与按需渲染管线

- **PIXI 8 核心适配**：异步 `app.init()` 初始化；`Graphics` 链式 `moveTo / roundRect + fill / stroke` 与原生抗锯齿；不引入 `@pixi/layers`，直接在 `widgetLayer` 按 `zOrder` 物理排序；采用 v8 内建 `eventMode` 与 `hitArea`。
- **脏计数按需调度**：关闭默认 `app.ticker`，由 `BoardApplication` 在 rAF 循环中比较全局 `renderId`（`common/render.ts`）：仅当 `renderId` 发生变化才调用 `app.render()`。所有 VM 在 `render()` 尾部、Service 在修改交互层视觉后显式调用 `markRender()`。

## 3. 视口交互与点阵网格

### 3.1 视口配置与平移缩放

- 缩放边界：`minScale: 0.05`、`maxScale: 4`。
- 手势约定：裸滚轮、按住 `Ctrl/Meta` 滚轮或触控板捏合缩放；`Shift+滚轮` 平移（普通纵向轮映射为横向平移，双轴输入按双轴）；`cursor` 模式暂停视口拖拽，`hand` 或按住空格键临时抓手允许拖拽平移。鼠标中键按住拖拽同样平移（只读可用，`preventDefault` 拦截浏览器自动滚屏）。空格临时抓手只切换视口内部 `spacePanning` 与 drag 插件、暂停工具指针派发，不写 `cursorMode$`，因此工具坞激活态与当前选区不丢失；`hand`/空格按压期光标为 `grabbing`，松开恢复。
- 状态派发：监听 `moved` 并微任务合并派发 `vpScale$` / `vpBounds$` / `vpTransform$`；程序化平移入口 `panBy`（供边缘自动滚屏逐帧驱动）同步派发状态流。
- `setPageScale` 必须显式传 `position`（缺省取当前视口中心世界坐标），避免 `pixi-viewport` 只改 scale 不触发 `moved` 导致状态流滞后。
- `zoomToFit` / `fitBounds` 按世界包围盒与画布 CSS 逻辑尺寸（`app.screen`，避免高 DPR 物理像素算大）取宽高较小缩放比并钳制至 `[minScale, 1]` 自适应居中（默认 padding `100`）；支持 `immediate` 跳过 200ms 动画并同步刷新状态流。
- **视口按文档持久化与空视口自动居中（`viewportPersist.ts` + `viewportContentFocus.ts`）**：`localStorage` 键 `spinth:vp:<docId>` 记录 `{ cx, cy, scale }`（世界中心 + 缩放，不进 Yjs / 项目文件；删除画布同步清理）。启动期先刷完恢复件首帧渲染再于 `culling.initialize()` 之前恢复视口：非空画布优先还原上次中心与缩放；若无记录、或恢复后的视口内没有任何画布内容（全部元素在视口外），则按空间邻近聚类（默认间距 `240`）找出面积最大的画布内容簇并立即 `fitBounds(target, 100, true)` 居中首帧与落盘；运行期防抖保存并在 `0→N` 首个控件落库、`pagehide` 与 `dispose` 时刷盘，清空画布后移除键。

### 3.2 DOM 点阵背景（`DotGrid`）

- 由 `@spinth/app` 的 `DotGrid` 以 CSS `radial-gradient` 承载：点距按世界坐标锚定 `P = W × scale`（基准 `W = 16px`，`P < 12` 屏幕 px 时 `W` 自动翻倍），点径钳制为 `clamp(scale, 1, 4)` 屏幕 px，格点对齐世界坐标 `0 (mod W)`。
- 平移时经 zustand 命令式订阅直接写 `transform: translate3d`，仅点距变化才更新背景尺寸，完全绕过 React 渲染。

## 4. 全局指针分发与工具状态机（`CursorMode`）

```ts
type CursorMode =
  | 'cursor'
  | 'hand'
  | 'shape'
  | 'symbol'
  | 'sticky'
  | 'text'
  | 'pen'
  | 'line'
  | 'eraser'
  | 'mind'
  | 'org'
  | 'frame'
  | 'sequence'
  | 'uml'
  | 'bpmn';
```

- `ViewportService.registerGlobalEventListener(mode, handlers)` 按模式注册 `onPointerDown / Move / Up / UpOutside / RightClick`；切换工具即切换当前活跃处理器集合，同时向旧模式派发手势取消事件。
- **单模式单注册者纪律**：每个 `CursorMode` 仅允许注册一组处理器。复合多图元工具（`sequence`、`uml`、`bpmn`）由对应主服务作为唯一注册者，事件到达时按当前选中 `kind` 转发给具体图元创建器、容器预设或连线拉线策略。
- 所有指针分发入口统一检查 `editable$` 与 `editBlocked$`；undo 边界（`stopCapturing()`）由各服务在自身手势收尾时控制。

## 5. 空间索引与视口裁剪（Culling）

- `SpatialIndexService` 以固定世界格宽 `512` 维护 `Map<cellKey, Set<widgetId>>`，随 VM 增删与几何变更增量更新，服务于点击命中、框选初筛与参考线候选收集。
- `CullingService` 订阅 `vpBounds$`，在视口外扩 `256px` 防抖边距内计算可见格并按 diff 翻转控件 `renderable`（不改 `visible`，保留事件与状态语义）。
- 豁免规则：
  - 树形图（`family: 'tree'`：`MIND_MAP` / `ORG_CHART`）整体豁免 culling；
  - 处于拖拽预览中的控件（`selector.previewIds`）使用实时 `getBounds()` 复核，避免边缘滚屏推远视口时误剔除被拖元素。

## 6. 导出 PNG

- **双入口**：ActionBar「导出 PNG」（仅选中集包围盒）与画布右键菜单「导出画布 PNG」（整张 `widgetLayer` 包围盒）；空画布或零选中为 no-op。
- **渲染管线**：`BoardCommands.exportPNG(mode)` 仅提取 `widgetLayer`（天然排除 `optionLayer` 的选中框与参考线），外扩 `32px` 呼吸边距，底色读取 `--spinth-canvas`（暗色主题导出暗底）。
- **culling 挂起**：导出前调用 `culling.suspendForExport()` 临时恢复全量 `renderable` 并在结束时复原，防止视口外控件缺失。
- **分辨率保护**：默认 `2x`；最长边超过 `8192px` 时按比例自动降分辨率；下载文件名分别为 `spinth-selection.png` / `spinth-board.png`。
- **边界**：当前阶段仅支持 PNG 导出，矢量导出（SVG）列为后续独立规划。
