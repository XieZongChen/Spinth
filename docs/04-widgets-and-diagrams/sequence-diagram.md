# UML 时序图设计

## 1. 功能定位与架构选型

UML 时序图采用**图元套件架构**（不建封闭式语义布局控件），通过两个轻量新控件（`LIFELINE`、`ACTIVATION`）复用既有 `LINE`（消息与分隔线）与 `FRAME`（组合片段预设），兼顾自由排版灵活性与时序图核心约束（轴锚定、时间高度保持、激活条随行与条边让位）。

**明确非目标**：不做自动时序编号/自动排版语义引擎、不做内置插入模板（真实登录时序样本 `sequence-sample` 作为 E2E 与双平台视觉基线夹具）。

## 2. 控件与图元设计

### 2.1 生命线（`LIFELINE`）

参与者图元，由**头区**与**竖直虚线轴**组成（几何单源 `lifelineGeometry.ts`，默认 `120 × 520`，最小 `60 × 120`）：

- **数据模型**：`label`（单行纯文本，落库清洗 ≤64 字素；新建默认 `Participant`）、`head`（`'box'` 矩形头高 `36px` / `'actor'` 小人头区高 `80px`）、`groupId?`；**不带 `parentId`**（时序图件不进容器）。
- **视觉与主题**：`box` 头浅色为 `#ffffff` 底 + `#333333` 描边与文字，深色为 `#26262f` 底 + 主题墨色 `#ededf2` 描边与文字；`actor` 无底框，头圆 `cy=9 / r=7`（2px 描边顶缘在 y=1，不压顶线），两腿下端到 y=46（`LIFELINE_ACTOR_HEIGHT + 2`），下方标签带 y=48、高 28（脚底留 2px、带底距头区底边 4px），小人线条与标签随主题墨色自适应；虚线轴随主题墨色绘制。
- **精准命中与选中轮廓**：点命中、框选与单选选中蒙层（`getSelectionOutline` 探针）均为**「头区 ∪ 轴带」**（轴带半宽为屏幕 `6px` 折算并钳在 `6..24` 世界 px），轴旁空白不拦截点击与框选。
- **对称缩放整形（`constrainResize`）**：左右拖边缩放时以轴为中心对称调整宽度（轴 x 坐标不动）；避障豁免（`isRouteObstacle() === false`），通用折线穿过生命线不绕行。
- **标签编辑与 ActionBar**：再点已选中头区（点轴不触发）进入 `plain` 单行编辑（矩形头编辑器底色与当前主题头框填充同源、actor 透明底）；ActionBar 提供「头部样式」（矩形 / 小人）切换。

### 2.2 时序图消息（复用 `LINE` + 轴锚定）

消息不是新控件，而是两端锚定在生命线轴上的 `LINE`，由纯函数 `lineAxisMessage.axisMessageKind` 实时派生识别（不落额外标记）：

- **水平消息（`horizontal`）**：`STRAIGHT` ∧ 非 `pinned` ∧ 两端锚在两条不同生命线轴上；
- **自消息（`self`）**：`ELBOWED` ∧ 两端锚在同一条生命线轴上（纵向间距 `>= 8px` 才成环）；`pinned` 不剥夺该身份——手调过跨度的自消息仍可沿轴上下平移（端口与环的点列同步平移）。

三类消息预设（均默认携带 `textSide: 'above'`，消息文字位于线上方不切线）：

| 消息种类 | 线型 | 箭头                    |
| -------- | ---- | ----------------------- |
| 同步消息 | 实线 | 终点实心三角（`solid`） |
| 异步消息 | 实线 | 终点开放箭头（`arrow`） |
| 返回消息 | 虚线 | 终点开放箭头（`arrow`） |

**轴锚定核心语义**：

- **按下高度即时间位置**：端口 `startPort / endPort` 以 4 位小数存轴上比例，起点与终点高度对齐按下高度（终点钳在目标轴范围内）；落空或同轴间距 `< 8px` 自动取消，无悬空消息。
- **草稿不污染撤销栈**：拉消息草稿使用非跟踪 origin（`'sequence-draft'`），松手才以非跟踪删草稿 + 跟踪事务建终线（一步撤销），取消零痕迹。
- **加长与切头保高度**：缩放生命线改变轴长，或切换 `box ↔ actor` 改变轴顶（`36 ↔ 80`）时，在**同一事务**内由 `rewirePortsAfterResize` / `SequenceService.onHeadChanged` 按旧锚点世界 y 反算重写消息端口并急切重路由（落出新轴范围的端钳到轴端点），确保消息时间位置不跳动、一步撤销全部回退。
- **沿轴平移**：拖动消息线身（hover 光标 `ns-resize`）或按 `↑/↓` 微移，单次事务同步更新 `{ startPort, endPort, points }`（`dy` 钳在两端均留轴内），横向位移与 `←/→` 无操作。

### 2.3 激活条（`ACTIVATION`）

表示参与者在某时间段内处于激活态的恒宽细条（默认宽恒 `10px`，高度下限 `16px`；浅色为白底 `#ffffff` + `#333333` 描边，深色为 `#2f2f3a` 填充 + 主题墨色 `#ededf2` 描边，无圆角、不带 `parentId`）：

- **贴轴自动绑定（`lifelineId`）**：条中心距生命线轴 `<= 6px` 且与轴段纵向重叠即绑定（多命中取 `zOrder` 最上者），绑定同时将条 `x` 精确归中到轴；解绑写 `lifelineId: undefined`；孤儿 `lifelineId` 按未绑定处理不改写文档。
- **随生命线级联（`IActivationLookup`）**：经 `composeCascadeLookup` 与容器钩子合成为统一 `IFrameLookup`，拖动、微移、对齐分布、删除与复制生命线时自动携带绑定激活条；剪贴板粘贴按「容器 → 生命线 → 激活条」入批，同批生命线重映射 `lifelineId`，批外删键按落点重绑。
- **条边让位**：生命线 `getAnchorPoint` 查询该高度是否存在绑定激活条（预览敏感）——有条时锚点额外让出条半宽使消息箭尖紧贴条边，无条时停在轴留隙处；新建、拖动、缩放、微移、对齐、粘贴与删除激活条均自动触发宿主生命线上的消息重路由（拖动与缩放期间实时预览跟随）。
- **仅纵轴缩放**：实现 `constrainResize` 锁宽 10 与 `resizeAxis() === 'v'`，吸附与热区仅保留纵轴（无左右边热区），配合平台边热区让出中段规则，极矮激活条也易于抓取拖动。
- **连线透明**：`isConnectionTarget() === false`（拉消息穿过激活条直接拾取下层生命线）、`isRouteObstacle() === false`。

### 2.4 组合片段与分隔线（复用 `FRAME` 与 `LINE`）

- **组合片段（`alt / opt / loop / par`）**：复用 `FRAME` 预设 `{ title: 关键字, fill: 'none' }`（无填充、带预设创建自动置底，避免遮挡轴与消息）；守卫条件直接写入标题（如 `alt [令牌有效]`）；因生命线与激活条不带 `parentId`，片段不收养、不带动时序图件，内部空白不拦截指针，视觉上可自由嵌套。
- **分隔线**：复用 `LINE` + `DIVIDER_POLICY`（`freeEnds` 两端自由、虚线直线无箭头），忽略控件命中，拖拽不足 `4px` 取消，配合独立 `TEXT` 标注分支（如 `else`）。

## 3. 工具坞入口与交互编排

- 按快捷键 `Q` 或从图表库「UML 时序图」组进入（`CursorMode: 'sequence'`），`SequenceService` 为唯一指针注册者，图表库按钮上方展开二级菜单并按三组组织：**图元**（生命线 / 激活条 / 分隔线）、**消息**（同步 / 异步 / 返回）、**片段**（`alt / opt / loop / par`）。
- 激活条创建须按下在生命线轴段内（距轴底不足 `16px` 不建），拖拽定高、单击默认向下 `80px`（不量化网格）。
- 切离 `'sequence'` 模式或切换非片段种类时，释放自身持有的 `FrameService.claimCreatePreset` 租约（`IDisposable`），不污染容器、UML 或 BPMN 工具。

### 3.9 并行生命线快捷创建

单选未锁生命线时，画布内浮层在头框右侧 `12` 屏幕 px 处显示圆形 `+`（半径 `10` 屏幕 px；`optionLayer` 上 `eventMode:'none'` 图形）；指针按下经 `GestureArbiterService` 按优先级降序分发（同优先级按注册先后、首个返回 `true` 者消费手势），`SequenceService` 在构造期以 `GESTURE_PRIORITY.LIFELINE_OVERLAY` 自注册（高于容器泳道浮层的 `LANE_OVERLAY` 与连线端点手柄的 `LINE_HANDLE`），与容器泳道浮层同范式；ActionBar 同步提供「添加并行生命线」动作项。

创建规则：新生命线 `y / width / height / head` 与源完全一致（等高同头），`x` 默认 `源 x + max(宽 + 60, 180)`，与右侧纵向重叠的生命线逐个让到「其右缘 + 180」保证零重叠；`label: 'Participant'`。单事务 + `stopCapturing`，创建后选中并自动进入头部 `plain` 标签编辑（直接打字、Enter 提交）。

浮层模块按需动态加载（首次进入时序图工具或首次选中生命线时 `import`），不计入首屏 JS 预算；加载失败时降级为「只有 ActionBar 动作」。

### 3.10 返回消息一键生成

选中水平消息（`axisMessageKind === 'horizontal'`：`STRAIGHT`、非 `pinned`、两端锚定在不同轴宿主）且非虚线时，ActionBar 提供「生成返回消息」动作项。

反向创建一条虚线消息：`startNodeId = 源.endNodeId`、`endNodeId = 源.startNodeId`，`dashed: true`、`startArrow: 'none'`、`endArrow: 'arrow'`、`lineType: 'STRAIGHT'`、`textSide: 'above'`，`startPort / endPort` 取 4 位小数，两端点经 `nodeAnchorPoint` 单源（激活条让位同源）。

高度 `yRet = min(y0 + 36, min(两端轴底) - 4)`；剩余空间不足 `20px` 时，同一事务内把不足端生命线高度 `+48`，经 `rewirePortsAfterResize` 按旧锚点高度重写既有消息端口并重路由——既有消息的世界高度不漂移；整体单事务 + `stopCapturing` + 选中新消息。
