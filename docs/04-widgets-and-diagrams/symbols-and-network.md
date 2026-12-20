# 符号控件（`SYMBOL`）与网络拓扑图

## 1. 设计定位与承载边界

网络拓扑与 BPMN 事件/网关图元需要「**矢量图标 + 外置单行名称**」的双段形态，这与 20 型 `SHAPE`（轮廓 + 框内富文本）属于两套几何契约，也区别于位图 `IMAGE` + 独立 `TEXT` 的松散拼装。spinth 通过独立的 `SYMBOL` 控件统一承载此类符号图元：

- 矢量图标源自自绘单色 SVG，构建期内联为 TS 常量，运行时零解码、零网络请求、项目文件零资产条目；
- 外置单行标签固定计入控件 bbox，使命中、框选、对齐、参考线与导出天然一致；
- 存量 `eng-database / eng-queue / eng-file / eng-folder` 形状保持兼容不动，符号侧另提供标准图标版。

## 2. `SYMBOL` 控件架构与几何契约

### 2.1 数据模型与能力位

- **Schema**：`symbol: string`（图标 id，默认 `'net-server'`；不用硬枚举，未知 id 降级渲染占位图不阻断跨版本导入）、`label: string`（纯文本单行 ≤64 字素，空串只画图标）、`color?: string`（逐实例着色，缺省随主题墨色，写入后固定不随主题反转）、`groupId?`、`parentId?`。
- **能力位**：`selectable / movable / resizable / groupable / editable / referenceable` 为 true；`rotatable / keepRatio / erasable` 为 false；无 `autoHeight`（高度恒由用户控制）。

### 2.2 两段几何与锚点（`symbolGeometry.ts` 单源）

默认尺寸 `100 × 126`（软下限 `48 × 56`），在局部坐标系内划分为固定两段：

- **标签带（`labelRect`）**：底部恒定高 `24px`（字号 `16` / 行高 `24`，左右内边距 `4`），与图形区间距 `2px`；即使空标签也保持恒高，确保同排符号基线对齐、编辑不跳动。
- **图形区（`glyphRect`）**：顶部剩余区域（默认 `100 × 100`）；`48×48` 矢量图标按 `contain` 居中缩放，**绝不拉伸变形**。高度不足 `26px` 时隐藏图标，不足 `24px` 时隐藏标签。
- **图形区锚点**：覆写 `getAnchorPoint(join, t, geom?)`，锚点仅落在**图形区四边**（支持 `startPort/endPort` 沿边滑动），不落入下方标签带；已知取舍是从下方连入的线会经过标签带，拓扑布局推荐优先从侧/上方连入。
- **命中与编辑**：点选与框选覆盖完整 bbox（含标签带，点名称即选中）；再点已选中或双击进入统一编辑会话（标签带中心定位，单行 Enter 提交，提交清洗为单行纯文本，渲染超宽逐字素截断加省略号，数据保留完整 64 字素）；标签是纯文本渲染，不提供富文本格式条。

### 2.3 内置 SVG 资产管线与按域分池

- 源文件位于 `packages/core/src/widgets/symbol/assets/*.svg`，经 `scripts/build-symbol-glyphs.mjs`（`pnpm symbols:check` 进门禁）校验并内联至 `symbolGlyphs.generated.ts`。
- **资产硬护栏**：`viewBox="0 0 48 48"`；仅允许 `g / path / circle / rect / line`（禁 `polygon / polyline`，规避 PIXI SVG 解析缺陷）；仅允许 `fill/stroke` 为 `none` 或 `currentColor`（生成期归一为 `#ffffff` 以支持 PIXI 乘法 `tint`）；强制光学包围盒归一化（贴底对齐防止图标与标签间出现视觉断层）。
- **按域分池（共 19 个内置图标）**：
  - **网络/存储/文档池（13 项，`SYMBOL_OPTIONS`）**：按 `N` 或从图表库「网络拓扑 / 架构」组进入后在图表库按钮上方展开二级菜单，同时供普通符号 ActionBar 使用——网络设备（`net-server`、`net-router`、`net-switch`、`net-firewall`、`net-cloud`、`net-load-balancer`、`net-internet`、`net-user`）、数据存储（`net-database`、`net-storage`、`data-queue`）、文档（`doc-file`、`doc-folder`）；
  - **BPMN 池（6 项，`BPMN_SYMBOL_OPTIONS`）**：供 BPMN 工具与选中 BPMN 符号时的 ActionBar 使用（见 [bpmn.md](bpmn.md)），不膨胀普通符号工具菜单。
- **渲染缓存**：按 `symbol` id 共享 PIXI `GraphicsContext`，实例着色仅写 `tint`，颜色不进入缓存键。

## 3. 网络拓扑 / 架构图设计

### 3.1 图元组合与区域表达

- **设备节点**：直接使用 `SYMBOL`（快捷键 `N` 激活，支持连击放置），通过逐实例着色区分环境/角色（如生产、灾备、DMZ 防火墙）。
- **Quick-Add 续建**：从设备符号连接点生长出同尺寸、同种类、同着色的符号（标签留空），连线为开放箭头（见 [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md) §6.2）。
- **区域与集群**：
  - 使用 `FRAME` 容器（支持标题带、背景/虚线框与子元素归属级联移动），或兼容使用无填充虚线 `SHAPE` + `TEXT` 标题 + 编组组合；
  - **无填充形状避障豁免**：`ShapeVm.isRouteObstacle()` 对 `fill === 'none'` 返回 `false`，避免外围区域框或标注框被 `collectRouteObstacles` 当作实体障碍把内部连线全部逼出框外。

### 3.2 连线、避障与交互边界

- **连线与路由**：默认 `ELBOWED` 正交折线 + 全局避障（`OBSTACLE_PAD = 120`、`MAX_OBSTACLES = 32`）+ 拐点手柄，双向链路设双箭头，链路协议/端口标注走线上文字；同边多线默认 0.5 中点引出，需要分开时拖端点写显式端口。
- **对齐与吸附**：复用参考线（含粘滞与等间距链）、网格吸附与六向对齐/两向分布。
- **明确非目标**：不做自动拓扑布局、设备连接协议校验、端口实时告警状态、线跳（line jump）与自定义图标上传（自定义符号包列后续扩展）。
