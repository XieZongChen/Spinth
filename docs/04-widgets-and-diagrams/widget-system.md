# 控件系统架构与基础控件

## 1. 架构目标与三件套契约

新增控件遵循「**三件套 + 注册表**」铁律，不修改 `DataEngineService` 与 `VmEngineService` 的分发主循环：

- **Model（`xxxModel.ts`）**：薄封装 `Y.Map`（唯一数据源），声明 `schema` 与 `capabilities`；`initialize(data)` 走本地新建，`initializeY(yData)` 走恢复/远端消毒，`update(patch)` 执行局部校验与 clamp 后交 `DataProcessor`，`toJSON()` 实时投影并将 `yRect` 摊平为 `x/y/width/height`。
- **Vm（`xxxVm.ts`）**：数据驱动的 PIXI 投影；`setState(partial)` 以「已应用 state + 待合批 partial」作 diff，经微任务合批先执行 `render(prev, next)`，再在 `afterUpdate` 广播 `onStateChanged$`（渲染同步规则 2）。需实现 `hitTestPoint / hitTestRect / getBounds / getLocalRect` 及交互几何覆写。
- **Service（`xxxService.ts`）**：交互与创建编排。创建型工具（`shape` / `sticky` / `symbol` / `frame` / `lifeline` / `activation` / `compartment`）继承 `DragCreateServiceBase`（单击与拖拽画图分界 `DRAG_TRACTION_SCREEN = 10` 屏幕 px，低于阈值以按下点为中心落默认尺寸且保持工具激活可连击；`sticky` 覆写为两轴各 `>= 24` 屏幕 px）。复合多图元工具（`sequence` / `uml` / `bpmn`）由主服务作为该 `CursorMode` 唯一注册者按 `kind` 转发。
- **工具默认参数**：会话态（不入文档），聚合于 `defaultToolOptions$` / `setDefaultToolOption(tool, key, value)`，供 `Toolbar`、`ToolFlyout` 与 `ActionBar` 同源消费。

## 2. 注册表与能力位体系

控件注册收敛为两张单源表（组合根装配）：

- **`WIDGET_REGISTRY`**（`packages/core/src/types/widgets/capabilities.ts`，经 `types/widget.ts` 统一导出）：声明全部 13 类控件的 `family`（`'widget' | 'tree'`）、`schema` 与静态 `capabilities`，`WidgetDataUnion` 从此表自动派生。
- **`WIDGET_RUNTIME`**（`packages/core/src/board/assembly/widgetRuntime.ts`）：组合根层单源映射各控件的 Model/Vm token 与工厂，类型层不反向依赖控件实现。

| 控件类型      | family | 旋转 | 编组 | 缩放            | 富文本编辑通道       | 参考线 | 橡皮 | 专题设计                                                                            |
| ------------- | ------ | ---- | ---- | --------------- | -------------------- | ------ | ---- | ----------------------------------------------------------------------------------- |
| `SHAPE`       | widget | ✓    | ✓    | ✓               | ✓                    | ✓      | —    | 本篇 §4.1、[flowchart.md](flowchart.md)                                             |
| `TEXT`        | widget | ✓    | ✓    | ✓               | ✓                    | ✓      | —    | [text-and-editing.md](../03-render-and-interaction/text-and-editing.md)             |
| `STICKY`      | widget | ✓    | ✓    | ✓               | ✓                    | ✓      | —    | 本篇 §4.2                                                                           |
| `IMAGE`       | widget | ✓    | ✓    | ✓（Shift 锁比） | —                    | ✓      | —    | [assets.md](../02-data-and-storage/assets.md)                                       |
| `PEN`         | widget | —    | ✓    | ✓               | —                    | —      | ✓    | 本篇 §4.3                                                                           |
| `LINE`        | widget | —    | ✓*   | —               | —（自有 html/plain） | —      | —    | [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md) |
| `SYMBOL`      | widget | —    | ✓    | ✓               | ✓（纯文本落库）      | ✓      | —    | [symbols-and-network.md](symbols-and-network.md)                                    |
| `FRAME`       | widget | —    | —    | ✓               | —（自有 plain）      | ✓      | —    | [containers-and-frames.md](containers-and-frames.md)                                |
| `LIFELINE`    | widget | —    | ✓    | ✓（对称整形）   | —（自有 plain）      | ✓      | —    | [sequence-diagram.md](sequence-diagram.md)                                          |
| `ACTIVATION`  | widget | —    | ✓    | ✓（仅纵轴）     | —                    | ✓      | —    | [sequence-diagram.md](sequence-diagram.md)                                          |
| `COMPARTMENT` | widget | —    | ✓    | ✓（下限整形）   | —（自有 plain）      | ✓      | —    | [uml-class-and-er.md](uml-class-and-er.md)                                          |
| `MIND_MAP`    | tree   | —    | —    | —               | —（自有 plain）      | —      | —    | [tree-diagrams.md](tree-diagrams.md)                                                |
| `ORG_CHART`   | tree   | —    | —    | —               | —（自有 plain）      | —      | —    | [tree-diagrams.md](tree-diagrams.md)                                                |

说明：

- `SHAPE / TEXT / STICKY / IMAGE` 均开启 `rotatable: true`，由四角外侧旋转热区与实时角度胶囊承载旋转交互（详见 [selection-and-transform.md](../03-render-and-interaction/selection-and-transform.md)）；全部 13 类控件均支持 optional `locked` 字段。
- `*`：`LINE` 类型级可编组，锚定态在运行时由 `groupOps` 排除。
- `ERASER` 为纯工具型特例，无 Model/Vm，不入控件注册表。

## 3. VmEngine 与 ActionBar Schema

- **VmEngine 生命周期**：订阅 `dataEngine.onModelCreated$` → 按 `WIDGET_RUNTIME` 工厂构造 VM → `vm.setModel(model)` → 设置 `root.zOrder` 并挂入 `widgetLayer`；订阅 `onModelRemoved$` 卸载并释放。空间查询 `getVmByPoint / getVmByRect` 先经 `SpatialIndex` 粗筛，再按 `hitTest` 与 `zOrder` 精判。
- **纯数据 ActionBar Schema**：Model 不持有 UI 面板描述；由 `buildActionBarSchema`（按控件委托给 `frameActionBar`、`lineActionBar`、`lifelineActionBar`、`compartmentActionBar` 等子模块）产出纯数据 `IActionBarSchema`，React 侧统一渲染。

## 4. 基础控件与纯工具设计

### 4.1 形状（`SHAPE`）

- **20 型单源清单**：`SHAPE_TYPE_OPTIONS` 定义 4 基础型（矩形、圆角矩形、椭圆、菱形）与 16 流程/工程扩展型；绘制几何、内接文本框（`insetRectOf`）与非矩形轮廓锚点（`outlineAnchor`）共享 `shapeMetrics.ts` 参数单源。
- **样式体系（optional 零迁移）**：`color`（填充色，10 色柔和语义色板：云蓝/薄荷绿/樱花粉/奶油黄/薰衣草紫/柔杏橙/晴青蓝/暖云灰/纯白/纯黑）、`fill`（`solid | none`）、`borderColor`（缺省规则：内置浅语义色取 `LIGHT_SEMANTIC_BORDERS` 柔和同色系边框，暗色主题经 `darkSurfaceOf` 映射暗面配对边框，非内置自定义色按 `darkenHex(color, 0.18)` 派生，可自定义 `#RRGGBB`）、`borderWidth`（`1 / 1.5 / 2 / 4`，缺省 `1.5`）、`borderStyle`（`solid | dashed | none`），由 `shapeStyle.resolveShapeStyle` 统一解析；实体填充卡片附带纯矢量轻投影，默认初始创建型为 `round-rect`（圆角上限 `12px`，默认尺寸 `140×72`，默认字号 `14px`）。无填充形状自动豁免连线避障障碍（`isRouteObstacle() === false`）。所有内置色板 tooltip/aria 使用中文语义名，无映射的自定义色回落 hex。
- **自适应文字色与撑高**：默认文字色按填充亮度自适应（浅填 `#333333`、深填 `#ffffff`、无填充跟随主题默认，显式 `textColor` 恒优先）；`autoHeight` 默认开启（只撑不缩，手动改高后关闭）。
- **BPMN 任务/子流程角标**：optional `badge`（`bpmn-user | bpmn-service | bpmn-subprocess`），由 `shapeBadge.ts` 绘制纯描边角标（框小于 `48×36` 时隐藏），仅在 `round-rect` 且带 `badge` 时在 ActionBar 展示「任务标记」切换项。

### 4.2 便签（`STICKY`）

共享三态富文本测量与渲染管线：8 色柔和纸感色板（奶油黄/蜜桃橙/樱花粉/薰衣草紫/晴空蓝/薄荷绿/浅青绿/暖云灰；历史 `yellow/green/blue/pink` 语义名兼容）、`16px` 内边距、`8px` 圆角、纯 Graphics 双层柔和底影与明暗自适应轻边；文字默认色不随主题反转。创建默认尺寸 `180×180`，拖拽画图阈值覆写为两轴各 `>= 24` 屏幕 px 且支持回缩冻结。高度只撑不缩：输入短文本/删字不缩回，内容超出当前高度才增高；手动缩放的高度不会被文字回缩。

### 4.3 画笔（`PEN`）与橡皮（`ERASER`）

- **画笔（`PEN`）**：60ms 采样，`points` 以 `Y.Array<[number, number]>` 增量写入（落笔 `stopCapturing()` 一步撤销）；交互几何按世界坐标点集平移与重映射，缩放不改变线宽字段。
- **橡皮（`ERASER`）**：纯工具型（Service + 圆形指示器），仅作用于 `erasable === true` 的 `PEN` 笔迹，执行交点级**分段擦除**（纯函数 `common/geometry.eraseStrokeAgainstSweep`）：
  - 默认半径 `16` 屏幕 px（五档 `4 / 8 / 16 / 24 / 40`，按 `vpScale` 折算），`[` / `]` 按 4 屏幕 px 步进（钳制 `4..40`）；
  - 单次事务分三路落库：全擦除删除 / 剩一段 `setPoints` / 裂多段原件设首段 + 新建其余段（继承 `parentId`），由捕获窗合并为一步撤销；
  - 擦除拖动中按 `Esc` 立即撤销本手势并保持橡皮模式。
