# 产品路线图、能力基线与架构决策

## 1. 当前能力基线

单机本地优先基线与全部七类常见图能力已交付完成（版本 `1.0.x`）：

- **无限画布与渲染**：PIXI 8 无限画布、按需渲染、空间索引与视口 culling、点阵背景、浅/深双主题、2x PNG 导出（选区/全画布）。
- **基础与专题控件族（13 类注册控件 + 纯工具橡皮）**：
  - 基础图元：`SHAPE`（20 型 + 白底黑框样式 + 任务/子流程角标）、`TEXT`、`STICKY`、`LINE`（三线型 / 十一态箭头 / 避障 / 自环 / 线上文字与两端多重性标签 / quick-add）、`PEN`、`IMAGE`、`ERASER`（分段擦除）。
  - 常见图专题控件：`MIND_MAP` / `ORG_CHART`（树形图族）、`SYMBOL`（网络/存储/文档 13 图标 + BPMN 6 图标）、`FRAME`（容器 + 单层归属 + 多泳道 + 片段/包/池预设）、`LIFELINE` / `ACTIVATION`（UML 时序图）、`COMPARTMENT`（UML 类框 / ER 实体表）。
- **交互与编辑**：中键/空格平移、未选中悬停轮廓、`Alt+拖拽` 克隆、`Cmd+D` 智能等距复写、多选与编组、对齐/分布、多选联合等比缩放、参考线粘滞与等间距链、缩放实时尺寸胶囊、网格吸附、边缘/框选自动滚屏、双击/`Enter` 双内核统一编辑会话（TipTap 富文本懒加载 + 内联格式条 + plain textarea）、多选批量改样式、图片 Shift 比例锁、元素锁定、跨类型格式刷、四角外侧旋转热区与实时角度胶囊、1:1 工具轮廓幽灵预览、可折叠小地图。
- **数据与平台**：Yjs + IndexedDB 持久化 / undo / Worker compaction、内容寻址本地资产库与纹理保活、`.spinth.zip` 项目导出/导入、离线 Mermaid 双向导入导出（`flowchart` / `sequenceDiagram` / `mindmap` / `classDiagram` / `erDiagram` + 自动布局与柔和语义样式优化，按需懒加载）、本地画布管理抽屉（`BoardsDrawer`）与空画布 6 类专业图模板、多标签单写者与只读跟随、存储状态与配额面板。
- **可访问性与质量**：rem 字号护栏、WCAG AA 语义色对比度与键盘 roving 协议、桌面 200% 缩放布局、darwin / linux 双平台视觉基线、运行时公共面冻结投影（`createBoard()`）与首屏 JS 预算护栏。

## 2. 阶段总览

| 阶段 | 状态     | 主题                                 | 说明                                                                                           |
| ---- | -------- | ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| 1–2  | 已完成   | 单机基线、工程债收口与开源发布 `1.0` | 公共 API 收口、运行时收窄、多标签、项目文件、Linux 视觉基线                                    |
| 3    | 并行挂账 | 1.0 后平台与体验收口                 | 可访问性大项、低优先级可选增强                                                                 |
| 4    | 已完成   | 七类常见图能力                       | 标准流程图、组织架构/树、网络拓扑、容器/泳道、UML 时序、UML 类图/ER、BPMN 2.0 核心子集全部落地 |
| 5    | 远期后置 | 协同能力                             | 依赖真实公开使用反馈；不进入默认启动路径                                                       |

## 3. 阶段 4 常见图能力与共享底座总览（已完成）

七类图并非各自堆叠孤立实现，而是围绕共享底座渐进复用的架构设计：

| 常见图种             | 复用与新增底座                                                                                                                                                    | 专题设计文档                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1. 标准流程图        | 20 型形状白底黑框样式、沿边端口 `startPort/endPort`、非矩形轮廓锚点、ELBOWED 全局避障与紧凑自环、拐点手柄、网格吸附、断头线清理                                   | [flowchart.md](../04-widgets-and-diagrams/flowchart.md)                         |
| 2. 组织架构 / 树     | 树形图族（`family: 'tree'`）共享骨架 + `TREE_KINDS` 策略注册、脑图竖向转置、子树折叠、`ORG_CHART` 层对齐与正交总线、跨种类搬移投影                                | [tree-diagrams.md](../04-widgets-and-diagrams/tree-diagrams.md)                 |
| 3. 网络拓扑 / 架构图 | `SYMBOL` 两段几何控件 + 13 个内置矢量图标 + 逐实例着色、无填充形状避障豁免（`isRouteObstacle` 探针）                                                              | [symbols-and-network.md](../04-widgets-and-diagrams/symbols-and-network.md)     |
| 4. 容器 / 泳道图     | `FRAME` 容器控件、显式单层 `parentId` 归属、`composeCascadeLookup` 级联移动/删除/复制、标题带与边框环命中                                                         | [containers-and-frames.md](../04-widgets-and-diagrams/containers-and-frames.md) |
| 5. UML 时序图        | `LIFELINE` / `ACTIVATION` 控件、轴锚定与条边让位、缩放整形探针 `constrainResize`、选中轮廓探针 `getSelectionOutline`、线上文字侧别 `textSide`、FRAME 组合片段预设 | [sequence-diagram.md](../04-widgets-and-diagrams/sequence-diagram.md)           |
| 6. UML 类图 / ER     | `COMPARTMENT` 分栏控件（类框 / ER 实体表）、十一态箭头族（空心三角/菱形 + ER 鸦爪）、两端多重性标签 `startLabel/endLabel`、FRAME 包预设                           | [uml-class-and-er.md](../04-widgets-and-diagrams/uml-class-and-er.md)           |
| 7. BPMN 2.0 核心子集 | `SYMBOL` 分池（+6 个 BPMN 事件/网关）、`SHAPE` 任务角标 `badge`、`FRAME` 多泳道 `lanes`、`hollow-circle` 空心圆箭头、纯函数四规则可选校验与校验面板               | [bpmn.md](../04-widgets-and-diagrams/bpmn.md)                                   |

## 4. 挂账项与远期边界

### 4.1 阶段 3 平台与体验挂账（按需推进）

- **可访问性大项**：画布元素级读屏内容层、`ToolFlyout` 在 portal 下的 Tab 顺序、画布图形与 `ToolGhost` 对比度产品口径、图标随字号缩放与字号刻度归一（详见 [typography-and-a11y.md](../05-ui-and-platform/typography-and-a11y.md)）。
- **后续可选能力（backlog）**：
  - 矢量导出（SVG）：需独立路径抽象，当前阶段只交付 PNG；
  - 拖放 `.spinth.zip` 到画布直接导入；
  - 独立 `SWIMLANE` 高级泳道控件（不等高泳道拖拽调整）；
  - `SYMBOL` 吸收用户自定义图标/符号包；
  - 树形图副标题、组织架构左右排列、文件树/放射脑图等新 `TREE_KINDS`。

### 4.2 阶段 5 协同（最后评估）

- 仅在单机 1.0 长期稳定且有真实多设备协同诉求时启动，详见 [collaboration-boundary.md](collaboration-boundary.md)。
- 禁止提前建设 `packages/server`、禁止把 `y-websocket` 放入默认启动路径。
- 启动协同前必须先补齐 `editBlocked`（物理断网）交互面矩阵与跨设备资产传输层协议。

## 5. 关键长期产品与工程决策

- **公开 API 语义化版本**：`1.0` 为首个公开 API 基线，运行时公共面为 `createBoard()` 返回的冻结投影；`1.0.x` 只修缺陷与做向后兼容增量，破坏性变更走主版本。
- **Schema 零迁移演进**：新能力字段一律 `optional()` 且不强写默认值，消费侧回退缺省，确保旧文档零迁移且渲染不变。
- **单层容器与扁平编组解耦**：`groupId` 始终是选择聚合层，`parentId` 始终是单层几何归属层，两者语义正交、不混用，不引入嵌套容器。
- **BPMN / UML 边界**：聚焦可视化建模与轻量可选校验，不做 BPMN 执行引擎、XML 导入导出或代码/SQL DDL 双向工程。
- **许可证策略**：仓库采用 MIT 协议；`THIRD_PARTY_NOTICES.md` 由脚本自动生成并由门禁守护。
