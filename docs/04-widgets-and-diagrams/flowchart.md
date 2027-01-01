# 标准流程图设计

## 1. 功能定位与边界

标准流程图面向 ISO 5807 风格的程序与业务流程框图（步骤序列、条件分支、起止边界、跨页连接与循环回边），完全构建在既有 `SHAPE`（20 型）、`TEXT`、`STICKY` 与 `LINE` 之上，不引入额外图元枚举，聚焦自由手工排版 + 吸附避障 + 高质量 PNG 交付。

**明确非目标**：自动布局、流程语义校验（语义校验见 [bpmn.md](bpmn.md)）、线跳（line jump）、矢量 SVG 导出。

## 2. ISO 5807 形状映射与流程图样式

### 2.1 20 型形状语义映射

| 流程语义                 | 对应 `ShapeType`                                      |
| ------------------------ | ----------------------------------------------------- |
| 起止 / 终止              | `stadium`（胶囊形）                                   |
| 处理 / 步骤              | `rect`、`round-rect`                                  |
| 条件判断 / 分支          | `diamond`（出边配「是/否」线上标签）                  |
| 输入输出 / 数据          | `parallelogram-right` / `parallelogram-left`          |
| 子过程 / 预定义处理      | `predefined-process`                                  |
| 文档 / 存储 / 延时       | `document`、`eng-database`、`delay`                   |
| 准备 / 手动操作 / 连接点 | `hexagon`、`trapezoid-up/down`、`ellipse`、`off-page` |
| 注释与分区               | `TEXT`、`STICKY`、无填充 `rect` 或 `FRAME` 容器       |

### 2.2 流程图样式与对比度自适应

- **样式体系单源**：`SHAPE` 完整样式字段（10 色柔和语义填充板、`fill`、`borderColor` 的 `LIGHT_SEMANTIC_BORDERS` / `darkSurfaceOf` / `darkenHex` 派生、`borderWidth` 四档 `1 / 1.5 / 2 / 4` 与 `borderStyle`）及字色自适应规则见 [widget-system.md](widget-system.md) §4.1；实体填充自带纯矢量轻投影，形状内部细节线（双竖线、圆柱弧、文件折角）在实线与虚线边框下均同步绘制。
- **「白底黑框」标准流程配法**：新建形状默认采用云蓝柔和卡片（`#e8f0fb`），需要经典 ISO 5807「白底黑框」观感时，通过填充 `#ffffff` + 边框 `#000000` + 边框宽 `2` 直接配出。
- **暗色材质投影与文字自适应对比度**：深色主题下，内置浅色语义填充与柔和浅边框经 `darkSurface.ts` 投影为同色相暗面与通透边框（纯渲染层投影，不修改 Yjs 实例 hex，自定义非内置色原样保留）；文字色基于有效底色自动满足 AA 对比度（显式 `textColor` 恒优先）。

## 3. 锚定、路由与交互设计

流程图依赖以下与全站共享的核心交互底座（底层算法详见 [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md) 与 [snapping-and-refline.md](../03-render-and-interaction/snapping-and-refline.md)）：

- **非矩形轮廓锚点**：`ShapeVm` 覆写 `getAnchorPoint` 走轮廓交点（`shapeOutline.outlineAnchor`，与 `shapePath` 共享 `shapeMetrics.ts` 参数单源），菱形、三角形、平行四边形、梯形、圆柱与折角文档的连线端点、悬停连接点与 quick-add 预览全部紧贴实际几何轮廓。
- **沿边端口与同边多线**：同边同样式多线默认在 `t = 0.5` 中点汇合；同边异类连线（虚实、端头或进出方向不同）按对端正交中心排序在边中段收紧分开以消除交叉；拖动端点沿边写入显式 `startPort / endPort` 时显式值恒优先。
- **正交避障、自环与拐点**：新线默认 `ELBOWED`，自动避让第三方障碍节点（无填充注释/区域框豁免）；自环支持同边 U 形（同边多环按 id 嵌套不重叠）与异边紧凑矩形环；选中折线可拖动中间拐点方块手柄（正交保形、标记 `pinned`）或段胶囊微调路径。
- **网格吸附**：支持 16px 世界网格开关（视图偏好存 `localStorage`，不入文档），覆盖拖拽、缩放、创建（量化左上角便于对齐）与自由线端点，固定遵守「参考线（含等间距）先、网格后」。
- **断头线一键清理**：删除流程图节点后锚定连线自动解绑形成断头线（恰好一端为 `null`）；画布右键菜单提供「清理悬空连线」（`pruneDanglingLines`），前置 `stopCapturing()` 与前一删除操作隔离，单事务一步撤销。
- **节点风格延续与快捷选型**：Quick-Add 生成的新节点继承源节点完整显式样式（白底黑框流程图节点点 `+` 仍是白底黑框），尺寸同源；选中形状后 ActionBar 一级「图形类型」可在形状型之间切换（矩形 / 圆角矩形 / 判断菱形 / 起止胶囊等），几何与样式不变，锚定连线在同一撤销单元内按新轮廓重路由。
- **键盘连续生长**：`Mod+Alt+方向键` 以连接点同款管线建出下一个节点并自动选中；`Enter` 进文字编辑、`Esc` 退回选中态继续敲方向键，可只用键盘连出整张流程图。
- **锚定跟随与重路由收口**：`LineAnchorFollowService`（`widgets/line/anchor/lineAnchorFollowService.ts`）是锚定连线预览跟随、手势提交重路由、端口重写与宿主几何变化重算的唯一常驻服务——预览期跟随拖拽/缩放/旋转手势输出（零写库）；`selector.dragCommitted$`、`rectEditor.resizeCommitted$`、`rectEditor.rotateCommitted$` 提交时在 `stopCapturing()` 前重路由；`resizeCommitted$` 先经 `rewirePortsAfterResize` 重写轴宿主消息端口；订阅非连线 VM 的 `onStateChanged$` 几何键变化（含 `shapeType`）做宿主几何变化重算，并经 `resolveAnchorFollowHosts` / `delegatedAnchorHostsOf` 覆盖激活条委托宿主。

## 4. 视觉验收样本定位

标准流程图以 `flowchart-sample`（白底黑框三步与跨列分支审批流样本）纳入 darwin / linux 双平台视觉基线与全链路 E2E 回归（创建、白底黑框、轮廓锚点、避障、自环、网格、断头线清理、撤销、项目文件往返与 PNG 导出）。
