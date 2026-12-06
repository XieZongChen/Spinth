# 标准流程图设计

## 1. 功能定位与边界

标准流程图面向 ISO 5807 风格的程序与业务流程框图（步骤序列、条件分支、起止边界、跨页连接与循环回边），完全构建在既有 `SHAPE`（20 型）、`TEXT`、`STICKY` 与 `LINE` 之上，不引入额外图元枚举，聚焦自由手工排版 + 吸附避障 + 高质量 PNG 交付。

**明确非目标**：自动布局、流程语义校验（语义校验见 [bpmn.md](bpmn.md)）、线跳（line jump）、矢量 SVG 导出。

## 2. ISO 5807 形状映射与白底黑框样式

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

### 2.2 白底黑框样式与对比度自适应

- **独立样式字段（optional 零迁移）**：`color`（含纯白 `#ffffff`、纯黑 `#000000` 共 8 色填充板）、`fill`（`solid | none`）、`borderColor`（独立 6 色边框板，缺省由填充压暗 25% 派生）、`borderWidth`（`1 / 2 / 4`）、`borderStyle`（`solid | dashed | none`）；形状内部细节线（双竖线、圆柱弧、文件折角）在实线与虚线边框下均同步绘制并跟随线宽与边框色。
- **「白底黑框」标准流程观感**：通过填充 `#ffffff` + 边框 `#000000` + 边框宽 `2` 直接配出。
- **文字自适应对比度**：浅色填充默认 `#333333`，深色填充（对比度 `< 4.5:1`）自动切 `#ffffff`，无填充跟随当前画布主题默认墨色，显式 `textColor` 恒优先；渲染与编辑器样式解析同源。

## 3. 锚定、路由与交互设计

流程图依赖四项与全站共享的核心交互底座（底层算法详见 [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md) 与 [snapping-and-refline.md](../03-render-and-interaction/snapping-and-refline.md)）：

- **非矩形轮廓锚点**：`ShapeVm` 覆写 `getAnchorPoint` 走轮廓交点（`shapeOutline.outlineAnchor`，与 `shapePath` 共享 `shapeMetrics.ts` 参数单源），菱形、三角形、平行四边形、梯形、圆柱与折角文档的连线端点、悬停连接点与 quick-add 预览全部紧贴实际几何轮廓。
- **沿边端口与同边多线**：同边多线默认共享 `t = 0.5` 中点引出；需要手动错开时直接拖动端点沿边写入显式 `startPort / endPort`。
- **正交避障、自环与拐点**：新线默认 `ELBOWED`，自动避让第三方障碍节点（无填充注释/区域框豁免）；自环支持同边 U 形（同边多环按 id 嵌套不重叠）与异边紧凑矩形环；选中折线可拖动中间拐点方块手柄（正交保形、标记 `pinned`）或段胶囊微调路径。
- **网格吸附**：支持 16px 世界网格开关（视图偏好存 `localStorage`，不入文档），覆盖拖拽、缩放、创建（量化左上角便于对齐）与自由线端点，固定遵守「参考线（含等间距）先、网格后」。
- **断头线一键清理**：删除流程图节点后锚定连线自动解绑形成断头线（恰好一端为 `null`）；画布右键菜单提供「清理悬空连线」（`pruneDanglingLines`），前置 `stopCapturing()` 与前一删除操作隔离，单事务一步撤销。

## 4. 视觉验收样本定位

标准流程图以 `flowchart-sample`（白底黑框三步与跨列分支审批流样本）纳入 darwin / linux 双平台视觉基线与全链路 E2E 回归（创建、白底黑框、轮廓锚点、避障、自环、网格、断头线清理、撤销、项目文件往返与 PNG 导出）。
