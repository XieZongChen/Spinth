# UML 时序图（4.5）技术方案

> 对应 docs/13 阶段 4.5「UML 时序图」，走该节「补足 / 开发」的 A 路线（图元套件）；
> B 路线（SEQUENCE 语义控件：参与者 / 消息序列 / 自动布局 / 编号）明确后置。
>
> 状态：**五批全部落地**——批次 1 地基 + 生命线 / 批次 2 轴锚定 + 消息 / 批次 3 激活条 /
> 批次 4 组合片段 + 打磨 / 批次 5 视觉基线 + 选中蒙层 + 收尾；批次划分见 §12、实施
> 记录见 §19。十项拍板（2026-11-26）全部按推荐方案定稿，结论见 §0.2，
> 取舍理由见 §15；被否决的分支已从正文删除。
>
> 依据：docs 00–22 相关篇目；specs/container-frame、specs/symbol-widget、
> specs/flowchart-closeout 三份先例；代码事实核对到函数级（2026-11-25；行数与
> 切回折线路由于 2026-11-26 复核）。

## 0. 摘要

### 0.1 一句话

新增 `LIFELINE`（参与者头 + 竖直虚线轴）与 `ACTIVATION`（绑定生命线的激活条）两个
控件；消息复用 `LINE`，在连线子系统补「轴锚定」一簇能力（按下点定端口、消息恒
水平、沿轴平移、加长保高度、自消息）；组合片段复用 `FRAME` 预设。全部写入走既有
Yjs 事务，旧文档零迁移，流程图连线行为逐字节不变。

### 0.2 关键决策（先看结论）

D1–D14 连同 §15 的十项拍板，已于 2026-11-26 全部按推荐方案定稿。

| 编号 | 分叉         | 结论                                                                                                    | 主要理由                                                                                     |
| ---- | ------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| D1   | 消息承载     | 复用 `LINE` + 拉线策略，不新建 MESSAGE 控件                                                             | 线型 / 箭头 / 虚线 / 标签 / 剪贴板 / 撤销 / 导出 / 只读全部现成；新控件要把这一圈重做        |
| D2   | 轴锚点       | 生命线覆写 `getAnchorPoint`，任何 join 都落在轴上；port = 轴上高度比例                                  | SYMBOL 图形区锚点先例；端口字段、跟随、落库零新增                                            |
| D3   | 端口来源     | 轴宿主上的按下点 / 松开点直接写显式 port                                                                | 新线缺省落 0.5 中点，否则全部消息堆在生命线中点                                              |
| D4   | 消息方向     | 时序工具建出的消息恒水平（终点取起点高度）                                                              | 消息是水平箭头；要斜线用通用连线工具                                                         |
| D5   | 消息移动     | 直线轴消息可拖线身、可上下微移，两端同步                                                                | 「线不可整体拖动」让改时间位置只能逐个拖端点                                                 |
| D6   | 高度稳定     | 生命线顶边或高度变化后重写其上端口，保住绝对高度                                                        | port 是比例；加长生命线不该把已有消息按比例推走                                              |
| D7   | 激活条       | 独立控件，`lifelineId` 绑定生命线，随生命线移动 / 复制；删生命线连带删条，消息只解绑                    | 纯 SHAPE 不跟随，且会被片段容器收养；连子删同 FRAME，一步 undo 可回                          |
| D8   | 消息附着     | 消息只附生命线轴；轴被激活条覆盖时锚点让到条边                                                          | 调整激活条不该拖走消息端点                                                                   |
| D9   | 组合片段     | `FRAME` 预设（无填充 + 标题即类型）；分隔线 = 两端自由的虚线                                            | 4.4 底座已交付标题、边框、命中；专用五角标签页收益低                                         |
| D10  | 线上文字侧别 | `LINE` 增 optional `textSide`（上方 / 下方），本批做                                                    | 消息标签按惯例在线上方；流程图、类图的连线标签同受益                                         |
| D11  | 工具入口     | 工具坞单入口「时序图 (Q)」+ 三组二级菜单，单一 `CursorMode 'sequence'`；第 12 钮，主题色沿用 shape 槽位 | 一个模式只能注册一组指针处理器；树形图单入口先例；Q 是空闲字母里唯一能让人联想到 sequence 的 |
| D12  | 模板         | 不做；样本进 E2E 夹具与视觉基线                                                                         | 用户面没有插入示例的机制；不在 4.5 完成标志内                                                |
| D13  | actor 头     | 本批做（批次 4）：`head: 'box' \| 'actor'`，ActionBar「头部样式」切换                                   | 登录时序样本用到；成本是一个小人群制 + 一项 ActionBar                                        |
| D14  | 范围         | §0.3 范围外清单照单确认，本批不追加                                                                     | 十项拍板时一并确认                                                                           |

### 0.3 不做什么

- 语义模型：不做 SEQUENCE 语义控件（参与者 / 消息序列 / 自动布局 / 编号 / 校验）。
- create / destroy 消息、丢失 / 发现消息、时长约束、门、交互引用（ref）专用形状。
- 嵌套激活条；消息自动回水平；激活条与片段的自动排布。
- 逐实例着色（生命线与激活条外观固定）；模板 / 示例库；SVG 导出。
- 不改 dataEngine / vmEngine / culling / 空间索引 / 导出 / 项目文件管线；
  `FrameService` 的归属逻辑不改（只加一个创建预设读取）。
- 不新增 `BoardPublicApi` 成员（71 不变）；`CursorMode` 增 `'sequence'` 属类型面 additive。

### 0.4 分工

- **设计 / 审查**：本文件作者。实施偏差、口径歧义、新增分叉回写 §19 并找设计者确认，
  不得自行扩大范围。
- **实施**：另一 agent。顺序见 §12，硬约束见 §17，交付前自检 §18。

## 1. 现状审计

### 1.1 能力地图与现状基线

gap 编号 G-01…G-11 贯穿全文；`—` = 无缺口。

| #   | 能力            | 现状基线                                                  | 时序图需要                           | gap       |
| --- | --------------- | --------------------------------------------------------- | ------------------------------------ | --------- |
| A   | 参与者与生命线  | 无（SHAPE + 竖直虚线可拼，但两件、不跟随、轴上不可锚）    | 头 + 轴一件，轴上任意高度可锚        | G-01 G-02 |
| B   | 激活条          | 无                                                        | 贴轴细条，随生命线走                 | G-03      |
| C   | 消息线型        | 三线型 × 首尾独立四态箭头 × 虚线 × 线宽                   | 同步 / 异步 / 返回三种配出来         | —         |
| D   | 消息创建        | 拉线落边中点 0.5，端口只能事后拖端点                      | 按下点 / 松开点即端口，消息恒水平    | G-04      |
| E   | 消息移动        | 线不可整体拖动；纯线选区不建拖拽会话                      | 拖线身、上下键改时间位置，两端同步   | G-05      |
| F   | 高度稳定        | 宿主缩放后锚点按比例重算                                  | 加长生命线，消息不动                 | G-06      |
| G   | 自消息          | 同边自环仅 ELBOWED 且端口缺省 0.5；直线同节点是两点间线段 | 同轴不同高度的小环                   | G-07      |
| H   | 消息标签        | 单标签居中镂空，只能沿路径滑                              | 标签在线上方                         | G-08      |
| I   | 组合片段        | FRAME：标题带 + 边框 + 命中带                             | 透明框 + 类型标题 + else 分隔        | G-09      |
| J   | 容器归属        | 七类可归属；FRAME / 树 / 画笔 / 连线不参与                | 生命线、激活条不进容器               | G-10      |
| K   | 对齐 / 吸附     | 参考线 + 等间距 + 对齐分布                                | 顶对齐、等间距；对齐分布时激活条随行 | G-11      |
| L   | 目标拾取 / 避障 | 非 LINE / PEN 即连线目标与 quick-add 宿主；缺省入障碍集合 | 激活条不拦指针；生命线不作障碍       | G-10      |
| M   | 工具入口        | 工具坞 11 钮；一模式一组指针处理器；无模板机制            | 单入口多图元                         | —         |
| N   | 数据            | Yjs + undo + IndexedDB + 项目文件 + 只读                  | 新类型、新字段零迁移                 | —         |

### 1.2 缺口逐条（代码事实）

- **G-01 生命线图元不存在**。20 型 SHAPE 都是「轮廓 + 框内文字」（specs/symbol-widget
  §1.1 的审计同样成立）。用 SHAPE + 竖直虚线拼是两个控件：移动不跟随，虚线也不能作
  锚定宿主（`lineHitTest.hitWidget` 只认控件 bbox 边）。
- **G-02 锚点只在 bbox 边上**。锚点单源是 `IBaseWidgetVm.getAnchorPoint(join, t, geom?)`，
  基类按 bbox 边插值。`lineGeometry.nearestJoin` 用归一化偏移判最近边，
  `|dx| > |dy|` 才返回 left / right——落在高瘦矩形中部的按下点会被判成 top 或 bottom。
- **G-03 激活条不存在**。`frameOps.isAutoAdoptableType('SHAPE')` 为真：在片段内画出的
  窄矩形会被 FRAME 收养，拖片段时条跟走、生命线不动。
- **G-04 拉线不写端口**。`LineDrawSession.pointerDown` / `applyMove` 经
  `nodeAnchorPoint(..., join)` 取点，t 恒 0.5；`startPort` / `endPort` 只有端点拖拽
  （`LineEndpointDrag.onMove`）会写，且只保留两位小数。
- **G-05 线不可整体拖动**（docs/08 §3 成文边界）。`LineVm` 的四个交互几何覆写是空
  操作；`selectorDragOps.createDragState` 对纯线选区直接返回 null；线身抓取
  （`lineSegTextSlide.maybeSegmentSlideGrab`）只认 ELBOWED。
- **G-06 端口是边长比例**。宿主高度变化后 `LineAnchorFollow.routeLinePoints` 按
  `t × 新边长` 重算。缩放期间没有连线跟随（`resizeMove$` 唯一订阅者是 `followQuickDots`）；
  松手后的 `rectEditor.onResizeCommitted` 只给新矩形，拿不到旧几何。
- **G-07 自消息路由不完整**。`routeSelfLoop` 同边分支在两端点相距 ≥ 8 世界 px 时原样
  保留两端并出 4 点环（深度 `NODE_MARGIN` 30）——这部分可用。但该分支只在 ELBOWED、
  非 pinned、两端 join 齐备时进入；`routeLinePoints` 对 STRAIGHT 同节点线只在两锚点
  之间连一条直线（与轴重合，不可见）；端口缺省两端 0.5，会走「锚点重合、跨度 80」分支。
- **G-08 线上文字只有骑线镂空一种形态**。`lineVmText.computeLineTextKnockout` 把文字
  中心放在路径点上并挖空线身；`LineSchema` 注释写明「align 恒 center，不加字段」。
- **G-09 FRAME 离「片段」差三项**：建出来缺省是不透明白底且在最上层，会盖住先画的
  生命线与消息；没有「类型 + 守卫」的预设入口；else 分隔没有对应物。
- **G-10 新类型的缺省行为对时序图件不合适**。`isAutoAdoptableType` 只排除
  FRAME / PEN / LINE / 树；`hitWidget` 只跳过 LINE / PEN；`lineQuickAdd.maybeAnchorGrab`
  对任何旋转为 0 的非线单选都出四向连接点与 quick-add；`lineRoute.collectRouteObstacles`
  只豁免 `isRouteObstacle()` 返回 false 的宿主（目前仅无填充 SHAPE）。
- **G-11 对齐 / 分布按参与体逐件位移**。`alignCommands` 把 FRAME 整体剔除（「容器子集
  移动」接进 delta 分摊是后置能力）。生命线需要参与对齐分布（顶对齐、等间距），
  其激活条必须随行，否则「分布水平」一次就把全部激活条留在原地。

### 1.3 为什么消息复用 LINE 而不是新建 MESSAGE 控件

| 维度                        | 复用 LINE                                         | 新建 MESSAGE 控件           |
| --------------------------- | ------------------------------------------------- | --------------------------- |
| 线型 / 箭头 / 虚线          | 现成（`dashed`、`startArrow` / `endArrow`）       | 重做渲染与 ActionBar        |
| 标签                        | 现成（双击建文字、沿路径滑、编辑会话）            | 重做                        |
| 删除宿主                    | 现成（`unbindFrom` 解绑不删）                     | 重做                        |
| 剪贴板                      | 现成（端点同批重映射、批外解绑）                  | 加一条重映射分支            |
| 撤销 / 持久化 / 导出 / 只读 | 现成                                              | 逐项接入                    |
| 测试护栏                    | lineCreate / lineEndpoint / lineText 等 7 个 spec | 从零写                      |
| 代价                        | 连线子系统 5 处增量，全部以「轴宿主」为门         | §9 清单约 40 处触点再走一遍 |

B 路线的语义控件另有价值（自动布局、编号），不属于 A，本 spec 不预造它的抽象。

### 1.4 为什么激活条是独立控件

| 维度           | 纯 SHAPE 窄矩形                  | 生命线内嵌数据             | 独立控件 + 绑定（本 spec）   |
| -------------- | -------------------------------- | -------------------------- | ---------------------------- |
| 随生命线移动   | 否                               | 是                         | 是（级联展开）               |
| 调整范围       | 通用缩放手柄                     | 要自造子元素手柄与焦点体系 | 通用缩放手柄（只开纵向）     |
| 被片段容器收养 | 是（误收）                       | 不适用                     | 否（schema 不带 `parentId`） |
| 与消息端点关系 | 会被当成锚定宿主，改条即拖走端点 | 消息只认轴                 | 消息只认轴，条只影响箭头让位 |
| 剪贴板 / 删除  | 通用                             | 随生命线，最省             | 桶映射 + 连带删除            |
| 新增交互面     | 无                               | 子元素选中、手柄、删除拦截 | 无（全是通用控件交互）       |
| 主要风险       | 条与线分家                       | 第三套子元素编辑体系       | 绑定写入的时序               |

### 1.5 与既有引擎的接缝

| 接缝                      | 时序图件如何接                                                | 是否改平台层                   |
| ------------------------- | ------------------------------------------------------------- | ------------------------------ |
| Model / VM                | 标准三件套 + `WIDGET_RUNTIME` 注册两行                        | 否                             |
| 空间索引 / culling        | 普通 widget，按 bbox 入索引                                   | 否                             |
| 命中                      | `LifelineVm.hitTestPoint` = 头框 ∪ 轴带；`hitTestRect` 同口径 | 否                             |
| 连线目标拾取              | `hitWidget` 增「不是连线目标则跳过」探针                      | lineHitTest 一处               |
| 拖拽 / 微移 / 删除 / 复制 | 激活条随生命线：经 `IFrameLookup` 复合查找                    | 调用方零改动，注入点换对象     |
| 对齐 / 分布               | 生命线照常参与；随行激活条按宿主位移                          | alignCommands 一处             |
| 连线跟随                  | 宿主几何变化照常触发；激活条变化时重路由其生命线              | 钩子里多问一个探针             |
| 缩放松手                  | 多传起始矩形，供端口重写                                      | rectEditorService 一处         |
| 剪贴板                    | `lifelineId` 桶映射（LINE 端点先例）                          | clipboardService 一个分支      |
| 容器归属                  | 不参与（无字段 + 双重拒绝）                                   | frameOps / frameService 各一行 |
| 项目文件 / 导出 PNG       | 字节级复制 / 舞台通用渲染                                     | 否                             |
| 只读                      | 工具钳制 + 指针分发丢弃 + 命令守卫                            | 否                             |
| 参考线                    | `referenceable: true`                                         | 否                             |

### 1.6 代码硬约束

- **行数余量**：`lineService.ts` 368（批次 1 瘦身后；原 397）、`selectorService.ts` 398、`rectEditorService.ts` 398、
  `boardActionBar.ts` 382、`lineVm.ts` 362、`lineAnchorFollow.ts` 347。400 行铁律没有
  自动门禁（eslint 无 `max-lines`，scripts 无检查），靠人工与审查。本 spec 对
  `selectorService.ts` 零改动；`lineService.ts` 只许净增 ≤ 2 行，新增行为全部落新
  协作者；`rectEditorService.ts` 批次 1 接整形探针后 399 行，之后要改
  `onResizeCommitted` 签名（§4.7），改前先把旋转手势拆成协作者腾行数（缩放的单帧
  计算已在 `resizeMath.planResize`，没有余量可挪）。
- **`types/widget.ts` 已 551 行**，是唯一超限的非测试源码（另有 react `Icon.tsx`）。
  本 spec 按约定仍把 schema 写在这里，行数债登记在 §14，不在本批拆。
- **一模式一组指针处理器**：`viewportPointerInput.register` 是 `handlers.set(mode, …)`。
  一个 CursorMode 只能有一个注册者。
- **平台层不 import widgets**：selector / clipboard / layer 只依赖 `IFrameLookup`。
  `alignCommands` 例外地经 `IBoardCommandHost.frame` 拿到具体类型 `FrameService`。
- **服务层不得按 type 分支**（docs/14 规则 6）：宿主差异一律走 VM 可选探针。
- **事务内不读 vm**（specs/container-frame §6.6 陷阱 1）；**同一事务内「创建新件后紧接
  写入」对新件的 vm 观察者不可见**（同表陷阱 11）——新件的事实必须写进创建数据。

### 1.7 审计副产物（存量问题，不属本 spec 范围）

写本 spec 时登记的五个存量问题，已按人类指令于 2026-11-26 全部修完并推送（每项
一笔提交；X2 / X5 的口径由人类拍板）。

| #   | 现象                                                                             | 依据与修法                                                                                                                               | 提交      |
| --- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| X1  | 线型从 STRAIGHT 切到 ELBOWED 时，已有自环被改写成非环路径                        | `rerouteLine` 改走 `routeLinePoints` 单源；触发点收进切型事务（顺带修掉撤销裂项、重做丢失、pinned 被覆盖），specs/flowchart-closeout §24 | `f6c2ea0` |
| X2  | 混合选区拖拽时，未移动的自由线按「虚拟位移」参与容器归属判定，可能被误收或误清父 | `reconcileOne` 对全部连线早退；人类拍板「连线一律不参与」，specs/container-frame §16                                                     | `aabe2a8` |
| X3  | 切到容器、组织架构工具时不播报                                                   | react `announcement.ts` 的 `TOOL_NAMES` 补 `frame` / `org` 并加编译锁                                                                    | `625d7ac` |
| X4  | `FrameService` 不在销毁序列                                                      | `boardTeardown.ts` 补 `frame` 行（早于 engine），specs/container-frame §16                                                               | `ba9ef82` |
| X5  | `IMAGE` 的 `keepRatio` 在手柄缩放时不生效                                        | 人类拍板「普通拖拽自由、按住 Shift 锁比例」，specs/image-ratio-lock                                                                      | `0d57861` |

## 2. 数据模型

### 2.1 LIFELINE schema

```ts
/** 生命线（specs/sequence-diagram §2.1）：参与者头 + 竖直虚线轴。轴上高度是连线
 *  端口参数 t 的定义域（§3.2）。optional 无 default 的字段缺省由消费侧常量兜底。
 *  不带 parentId：生命线不进容器（§2.5 S5） */
export const LifelineSchema = z.object({
  id: z.string(),
  type: z.literal('LIFELINE'),
  zOrder: z.string(),
  /** 参与者名（纯文本单行 ≤ 64 字素，非 HTML）；空串 = 只有头框 */
  label: z.string().default(''),
  /** 头部样式：box（缺省，矩形）/ actor（小人）。未知值 = schema 校验失败，整件不装载
   *  （枚举字段同口径） */
  head: z.enum(['box', 'actor']).optional(),
  ...GroupIdField,
});
export type LifelineData = z.infer<typeof LifelineSchema>;
```

几何走独立 rect（SHAPE / SYMBOL 同一扁平化路径）：`x / y / width / height` 是整条
生命线（头 + 轴）的 bbox，轴在水平中心。

### 2.2 ACTIVATION schema

```ts
/** 激活条（specs/sequence-diagram §2.2）：贴在生命线轴上的细条，宽度恒定（§3.4）。
 *  不带 parentId：激活条不进容器（§2.5 S5） */
export const ActivationSchema = z.object({
  id: z.string(),
  type: z.literal('ACTIVATION'),
  zOrder: z.string(),
  /** 绑定的生命线；缺省 = 未绑定（孤儿 / 批外粘贴 / 自由条） */
  lifelineId: z.string().optional(),
  ...GroupIdField,
});
export type ActivationData = z.infer<typeof ActivationSchema>;
```

外观固定（§3.6），不设颜色字段。

### 2.3 LINE 增量

```ts
// LineSchema 追加
/** 线上文字侧别（§4.9）：缺省 = 骑线镂空（旧文档逐字节不变）；
 *  above / below = 线上方 / 线下方，不镂空 */
textSide: z.enum(['above', 'below']).optional(),
```

不新增线型、不新增箭头值、不新增「是否消息」标记——轴消息是纯派生判定（§2.5 S2）。

### 2.4 注册与能力位

```ts
LIFELINE: {
  family: 'widget',
  schema: LifelineSchema,
  capabilities: {
    rotatable: false,
    groupable: true,
    resizable: true,
    movable: true,
    selectable: true,
    keepRatio: false,
    editable: false,      // 标签走自有 plain 内核会话（FRAME 先例，§3.7）
    referenceable: true,  // 顶对齐 / 等间距 / 激活条吸中心线
    erasable: false,
  },
},
ACTIVATION: {
  family: 'widget',
  schema: ActivationSchema,
  capabilities: {
    rotatable: false,
    groupable: true,
    resizable: true,
    movable: true,
    selectable: true,
    keepRatio: false,
    editable: false,
    referenceable: true,
    erasable: false,
  },
},
```

`WIDGET_RUNTIME` 增两项。`widgetRegistry.test.ts` 的类型清单与 `TYPES_WHERE` 期望集同步。

### 2.5 不变量

| 编号 | 不变量                                                                                                                              | 保障点                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| S1   | 轴宿主唯一：`getAxisAnchor` 只由 `LifelineVm` 实现；轴长 < 1 时返回 null（按普通件处理）                                            | 单测 + 注册表锁                                        |
| S2   | 轴消息判定纯派生、不落标记：`horizontal` = STRAIGHT ∧ 两端锚定在两个不同的轴宿主；`self` = ELBOWED ∧ 非 pinned ∧ 两端锚定在同一条轴 | `sequenceOps.axisMessageKind`                          |
| S3   | 轴宿主上的端口在创建时即写入显式值，保留 4 位小数；缺省仍按 0.5 解读                                                                | 拉线策略落库 + 单测                                    |
| S4   | 激活条至多绑定一个存活 LIFELINE；孤儿 `lifelineId` 读取侧按未绑定处理、不改写数据                                                   | 读取侧过滤（group「消解不清理」同款，undo 后绑定复活） |
| S5   | 时序图件不进容器：两类 schema 不带 `parentId`，自动归属与拖放判定双重拒绝                                                           | `isAutoAdoptableType` + `reconcileOne`                 |
| S6   | 激活条宽度恒为 `ACTIVATION_WIDTH`，任何缩放路径落库不变                                                                             | `ActivationVm.constrainResize` 探针（整形单源）        |
| S7   | 绑定写入与触发操作同一事务（拖放 / 微移）或同一撤销捕获窗（创建 / 粘贴收尾）                                                        | `reconcileActivations` 只在事务内调；粘贴收尾另起事务  |
| S8   | 策略缺省时拉线行为逐字节不变；旧文档（无新类型、无 `textSide`）渲染逐字节不变                                                       | 单测锁创建数据 + 视觉基线全量不变                      |

### 2.6 兼容与降级

- **旧文档零迁移**：新类型是增量；`textSide` 是 optional，老线缺字段走原渲染分支。
- **老客户端打开新文档**：LIFELINE / ACTIVATION 进未知类型隔离区（+warning），
  `textSide` 作为未知键保留——老客户端看到的是一张少了生命线、消息线留在原位的图。
- **孤儿激活条**（生命线被隔离、批外粘贴、跨文档剪贴板）：按未绑定细条渲染与交互。
- **项目文件**：`document.yjs` 字节级复制，导入不逐件校验（docs/20 §7）。
- **跨表粘贴**：`lifelineId` 在 schema 内，经 `text/html` / `text/plain` 往返不丢。

## 3. 生命线：几何与渲染

### 3.1 常量（单源 `widgets/sequence/lifelineGeometry.ts`）

| 常量                         | 值        | 含义                                    |
| ---------------------------- | --------- | --------------------------------------- |
| `LIFELINE_HEAD_HEIGHT`       | 36        | box 头高（世界 px）                     |
| `LIFELINE_ACTOR_HEAD_HEIGHT` | 72        | actor 头区高（小人 44 + 标签带）        |
| `LIFELINE_DEFAULT_WIDTH`     | 120       | 单击创建默认宽                          |
| `LIFELINE_DEFAULT_HEIGHT`    | 520       | 单击创建默认高（含头）                  |
| `LIFELINE_MIN_WIDTH`         | 60        | 手柄缩放下限                            |
| `LIFELINE_MIN_HEIGHT`        | 120       | 手柄缩放下限（保证轴长 ≥ 84）           |
| `LIFELINE_LABEL_FONT_SIZE`   | 14        | 标签字号                                |
| `LIFELINE_LABEL_LINE_HEIGHT` | 20        | 标签行高（编辑器与画布同源）            |
| `LIFELINE_LABEL_PAD_X`       | 8         | 标签左右内边距                          |
| `LIFELINE_AXIS_HIT_SCREEN`   | 6         | 轴命中半宽（屏幕 px，命中时折算世界值） |
| `LIFELINE_AXIS_HIT_MAX`      | 24        | 折算后的世界值上限                      |
| `LIFELINE_HEAD_COLOR`        | `#ffffff` | 头框填充                                |
| `LIFELINE_HEAD_BORDER`       | `#333333` | 头框描边与标签色                        |
| `LIFELINE_AXIS_DASH`         | `[6, 6]`  | 轴虚线（世界 px）                       |

标签落库清洗沿用 SYMBOL 口径（连续空白折一空格、trim、截 64 字素）与渲染截断
（超宽逐字素截断加省略号）。两者上提为通用纯函数，落点
`platform/textEngine/labelText.ts`：`clampSingleLineLabel(raw, maxChars)`、
`truncateWithEllipsis(text, maxWidth, measure)`、`truncateLabelToWidth(label,
maxWidth, style, measurer)`。不放 `common/`——`common/README.md` 约定本目录不
依赖 platform / widgets，而截断依赖文字测量。SYMBOL 与 FRAME 改引用（原
`clampSymbolLabel`、`truncateTitle` 留作薄包装），行为不变。

### 3.2 轴锚点

**批次**：本节整体属批次 2（轴锚定 + 消息）。批次 1 的生命线不覆写 `getAnchorPoint`，
对既有连线工具是普通矩形控件——连接点画在 bbox 边上、线也落在 bbox 边上，前后一致；
轴锚定与悬停反馈、quick-add 资格（§4.8）同批落地，避免过渡期不一致。

```ts
// widgets/line/lineAxisAnchor.ts —— 纯函数（连线层通用；生命线与消息共用。
// 连线层不能反向依赖 sequence，所以轴上几何不放 lifelineGeometry）
/** 轴上高度 ↔ 点 */
export function axisAnchorPoint(axis: IAxisAnchor, t: number): IPoint;
export function axisJoinFor(axis: IAxisAnchor, p: IPoint): JoinDir; // p.x ≥ axis.x ? 'right' : 'left'
export function axisPortFor(axis: IAxisAnchor, y: number): number; // clamp01((y − top) / (bottom − top))，r4
/** 轴锚点：y = 轴上高度；x = 轴 + sign(join) × (barHalf − LINE_END_GAP) */
export function axisAnchorWithInset(
  axis: IAxisAnchor,
  join: JoinDir,
  t: number,
  barHalf: number,
): IPoint;

// widgets/sequence/lifelineGeometry.ts
/** 轴的世界坐标；轴长 < 1 返回 null（按普通件处理） */
export function lifelineAxis(rect: IRect, head: LifelineHead | undefined): IAxisAnchor | null;
// { x: rect.x + rect.width / 2, top: rect.y + 头高, bottom: rect.y + rect.height }
```

- `sign(join)`：right = +1、left = −1、top / bottom = 0。
- **`barHalf`**：绑定在本生命线上、且纵向覆盖该高度的激活条的半宽（多条取最大），
  无覆盖为 0。由 `LifelineVm` 经构造注入的 `getBars()` 现查（返回各条 `getBounds()`，
  预览敏感），VM 不持服务引用。**批次 2 里 `barsOf` 恒空，barHalf = 0**（锚点让出一个
  留隙）；激活条在批次 3 接入后让位量随之生效。
- **为什么减 `LINE_END_GAP`**：连线两端视觉各收缩一个留隙（`linePath.insetEnds`）。
  锚点向内让出一个留隙后，线身与箭头恰好停在条边或轴上；不让位则箭头悬在轴外
  5px，或被激活条盖住半个箭头。常量留在 `linePath.ts`（只有连线层用它，不上提 common）。
- `LifelineVm.getAnchorPoint(join, t, geom)` 覆写为上式（SYMBOL 图形区锚点同款）：
  对四个 join，`t` 都是轴上高度比例。旋转恒 0，无 θ 回投。`lifelineAxis` 返回 null
  （轴长 < 1 的退化件）时回落基类的 bbox 锚点。
- `LifelineVm.getAxisAnchor(geom)` 实现 §4.1 探针。

### 3.3 命中

- `hitTestPoint(p)` = 点在头框内 ∨（`|p.x − axis.x| ≤ half` ∧ `axis.top ≤ p.y ≤ axis.bottom`）。
  `half = clamp(LIFELINE_AXIS_HIT_SCREEN / scale, LIFELINE_AXIS_HIT_SCREEN, LIFELINE_AXIS_HIT_MAX)`，
  每次命中现算（FRAME 边框环同款）。
- `hitTestRect(r)` = r 与头框相交 ∨ r 与轴带（宽 `2 × half`）相交。不用缺省的整 bbox：
  生命线 bbox 有 120 宽，框选擦过轴旁空白不该选中它。
- `getBounds()` / `getLocalRect()` / `getHostGeom()` 与 `FrameVm` 同构（pivot = 中心，
  `getHostGeom` 预览敏感）。
- 选中反馈：单选生命线时蒙层画「头区 ∪ 轴带」，不是整 bbox——`LifelineVm.getSelectionOutline(rect?)`
  探针（§9.4）返回世界坐标多边形（┬ 形；轴带半宽与命中同源 `lifelineAxisHitHalf`，即
  蒙层 = 命中区域；无轴的退化件只有头区），`SelectionVm.showOutline` 绘制，拖拽 / 缩放
  跟随时按目标矩形现算。编辑框与手柄仍按 bbox，多选仍画 union 框；不实现该探针的控件
  蒙层不变。

### 3.4 激活条几何

| 常量                      | 值  | 含义                            |
| ------------------------- | --- | ------------------------------- |
| `ACTIVATION_WIDTH`        | 10  | 恒定宽度（世界 px）             |
| `ACTIVATION_MIN_HEIGHT`   | 16  | 高度下限                        |
| `ACTIVATION_DEFAULT_DROP` | 80  | 单击创建时向下延伸的长度        |
| `ACTIVATION_BIND_TOL`     | 6   | 绑定判定的中心线容差（世界 px） |

```ts
/** 落点绑定判定：条中心线在容差内贴合某条生命线的轴，且与轴段有纵向重叠 */
export function resolveActivationHost(
  bar: IRect,
  hosts: ReadonlyArray<{ id: string; axis: IAxisAnchor }>,
): string | undefined;
```

### 3.5 缩放语义

整形走缩放服务的可选探针，不在 VM 的预览 / 落库方法里各做一遍：
`IBaseWidgetVm.constrainResize?(start, next, dir)` 返回整形后的目标矩形，
`rectEditorService.onWindowMove` 在 `resizeMath.planResize` 末位应用——预览、编辑框、
选区框、落库拿到的是同一个矩形，拖拽中框与图形始终贴合（VM 层各自整形会让编辑框按
未整形的矩形画）。θ ≠ 0 的旋转态不调用整形：需要整形的控件都不可旋转。

- **生命线**：宽度变化以轴为对称轴（`x = axisX − width / 2`，轴的 x 永不因缩放移动，
  绑定的激活条因此不需要跟随）；高度钳到 `LIFELINE_MIN_HEIGHT` 以上。整形函数
  `constrainLifelineResize(start, next)` 是纯函数。
- **激活条**：只保留高度变化。整形函数 `constrainActivationResize(start, next, dir)`
  是纯函数：`width` 恒为 `ACTIVATION_WIDTH`，`x = 中心 − 半宽`，被拖的上下边跟手、
  高度下限 `ACTIVATION_MIN_HEIGHT`。四角手柄照常（拖它们编辑框与条一起不动）；
  左右两条边热区对 `resizeAxis` 件隐藏——热区不渲染像素、外观不变，但它们对锁宽件
  无作用，却会盖满恒宽 10 的条身，使已选中的条按哪里抓到的都是缩放、拖不动。
  吸附只沿纵轴（探针 `resizeAxis()`，§4.1）：条的东西沿距生命线中心参考线恰为一个
  `LINE_END_GAP`，横向参与吸附会常亮一条竖参考线却吸不上。

### 3.6 绘制

- **生命线**：头框（`LIFELINE_HEAD_COLOR` 填充 + 1px `LIFELINE_HEAD_BORDER`）居中
  单行标签；轴自头框底边到 bbox 底边，1px 虚线，颜色 = 主题墨色 `defaultTextColor()`。
  `head: 'actor'` 时不画框，画小人（头圆 + 躯干 + 两臂 + 两腿，主题墨色
  `defaultTextColor()`，线宽 2 圆头），标签在小人下方。小人以轴为中线、总高 44：头圆
  半径 7（圆心在头区顶下 7）、躯干 14、两臂自颈部斜下各 11、两腿自胯部斜下各 9
  （`lifelineActorFigure` 纯几何单源）。命中与标签编辑入口仍取 72 高的整条头区。
- **退化不抛错**：高度 < 头高时轴长 ≤ 0，不画轴；宽度 < 24 时标签截断为空。
- **激活条**：矩形，`#ffffff` 填充 + 1px `#333333` 描边，无圆角。绑定与否外观相同。
- 重绘守卫键：`label / head / width / height / themeVersion / _labelEditing`；纯平移
  走快速路径。
- 两类都实现 `isRouteObstacle()` 返回 false（无填充 SHAPE 同款豁免，否则通用折线
  会绕开每一条生命线）。

### 3.7 标签编辑

`lifelineLabelEditor.ts`，`frameTitleEditor.ts` 同款：plain 内核、`nodeKey: 'label'`、
Enter 恒提交、空文本 keep、`onExit` 时写过才 `stopCapturing`、只读早退在入口。
`getRect()` = 头框内缩 `LIFELINE_LABEL_PAD_X`（实时求值）；actor 头取标签带。
进入入口：再点一次**头框**（§7.2）；点轴不算。

## 4. 连线子系统增量

本节每一项都以「端点宿主是轴宿主」为门；门外的线行为逐字节不变（S8）。
**批次**：§4 整体属批次 2 及之后；批次 1 对连线子系统只有 `lineService.ts` 的零行为
瘦身（§7.1）与生命线的 `isRouteObstacle()` 豁免（§3.6）。

### 4.1 宿主探针（`types/base.ts`，`IBaseWidgetVm` 的可选成员）

```ts
/** 轴的 world 几何：x = 轴，top / bottom = 轴段两端 */
export interface IAxisAnchor {
  x: number;
  top: number;
  bottom: number;
}

// IBaseWidgetVm 的可选成员（缺省 = 不是轴宿主 / 不具备该语义）
/** 轴锚定宿主（LifelineVm 实现）；null = 无轴或非轴宿主 */
getAxisAnchor?(geom?: IHostGeom): IAxisAnchor | null;
/** false = 不作连线目标：hitWidget 跳过它继续取下层（ActivationVm 实现，批次 3） */
isConnectionTarget?(): boolean;
/** 本件移动 / 缩放 / 新建 / 删除后需要重路由的锚定宿主；缺省 = [自身 id]
 *  （ActivationVm 返回 [lifelineId]，未绑定返回 []；**读模型不读 vm.state**——
 *  state 是微任务合批的投影，拖入绑定的事务刚写完就会被问到） */
anchorFollowHosts?(): string[];
/** 两端都锚在生命线轴上的直线，可沿轴平移（LineVm 实现） */
isAxisMessage?(): boolean;
/** 缩放整形（§3.5；批次 1 已落地）：吸附后末位应用，θ ≠ 0 不调用 */
constrainResize?(start: IRect, next: IRect, dir: ResizeDir): IRect;
/** 只沿纵轴缩放的件（ActivationVm 实现，批次 3）：缩放吸附只取手柄方向的纵向
 *  分量（se → s），横向不参与参考线吸附与网格量化 */
resizeAxis?(): 'v' | null;
```

探针都是可选成员、以方法形式调用（`this` = vm）；服务层不按 type 分支（docs/14
规则 6）。批次 2 落 `getAxisAnchor` / `isAxisMessage` 与 `isConnectionTarget` 的跳过
判定（实现者是批次 3 的激活条）；`anchorFollowHosts` 随批次 3。

### 4.2 落点策略：按下点 / 松开点写显式端口

```ts
// widgets/line/lineAxisAnchor.ts —— 纯函数
export function isAxisHost(vm): boolean;
export function resolveAnchorPick(
  vm,
  geom: IHostGeom,
  p: IPoint,
): { join: JoinDir; port: number | undefined };
```

- 轴宿主：`join = axisJoinFor`（指针在轴的哪一侧），`port = axisPortFor`（r4）。
- 其他宿主：`join = nearestJoin`，`port = undefined`——与今日逐字节一致。创建数据只在
  port 有值时才写 `startPort` / `endPort` 键（写 `undefined` 会在 Yjs 里留下键，
  不再与今日逐字节相等）。
- 消费点三处：`LineDrawSession.pointerDown` / `applyMove`（新增：port 有值即写入
  `startPort` / `endPort`）、`LineEndpointDrag.onMove`（替换其内联投影）。
- **为什么是 4 位小数**：端点拖拽今天写两位小数。两位小数在 520 高的轴上量化到 5px，
  在 1000 高的轴上量化到 10px——「加长保高度」重写端口时消息会可见地跳。普通件维持
  两位小数不变。

### 4.3 拉线策略

```ts
// widgets/line/lineAxisAnchor.ts
export interface ILineDrawPolicy {
  /** 建线样式预设（字段优先于会话默认） */
  style: Partial<Pick<LineData, 'lineType' | 'startArrow' | 'endArrow' | 'dashed' | 'textSide'>>;
  /** 终点高度锁定为起点高度（钳到目标轴范围） */
  horizontal: boolean;
  /** 两端必须落在轴宿主上：起点不是 → 不建线；终点不是 → 松手删除草稿 */
  requireAxisTargets: boolean;
  /** 忽略控件命中，两端都落自由点 */
  freeEnds: boolean;
  /** 同一宿主松手 = 自消息：纵向间距 ≥ 8 落 ELBOWED 自环，否则取消 */
  selfMessage: boolean;
}
```

`ILineDrawHost` 增 `getDrawPolicy?(): ILineDrawPolicy | undefined`。缺省 undefined =
既有行为。`style` 含线型 / 箭头 / 虚线 / 线上文字侧别五个字段（`textSide` 随批次 4
并入，§19.4）。`LineService` 把自己的「line 模式处理器对象」提为只读属性 `drawHandlers`
（注册与被转发共用同一对象），`SequenceService` 直接转发（§7.1）。

| 预设     | lineType | startArrow | endArrow | dashed | textSide | horizontal | requireAxisTargets | selfMessage |
| -------- | -------- | ---------- | -------- | ------ | -------- | ---------- | ------------------ | ----------- |
| 同步消息 | ELBOWED† | none       | solid    | false  | above    | 是         | 是                 | 是          |
| 异步消息 | ELBOWED† | none       | arrow    | false  | above    | 是         | 是                 | 是          |
| 返回消息 | ELBOWED† | none       | arrow    | true   | above    | 是         | 是                 | 是          |
| 分隔线   | STRAIGHT | none       | none     | true   | —        | 否         | 否（freeEnds）     | 否          |

† 三类消息的草稿都按 ELBOWED 建；落定时按 §4.4 第 3 步定线型——跨轴消息改
STRAIGHT，自消息保留 ELBOWED。

### 4.4 消息创建与落定

1. **按下**：命中轴宿主 → 起点 = 按下高度（§4.2），建草稿；命中非轴宿主或空白 →
   不建线，零写入。
2. **拖动**：指针在另一条轴上 → 终点 = 钳到该轴范围的起点高度，预览为两点直线；
   在起点那条轴上且纵向间距 ≥ 8 → 预览为自消息环（§4.6），间距 < 8 不画环
   （既有 `routeSelfLoop` 会把重合锚点撑成 80 的环，一按下就闪一个大环）；不在轴
   宿主上 → 终点跟指针（既有自由端预览）。
3. **松手**（`settle`）：
   - 在**另一条**轴上 → 写 `endNodeId / endJoin / endPort`，并把两端 join 按方向
     归一（起点 = 去向侧，终点 = 来向侧），线型改 STRAIGHT；一步撤销；工具保持激活。
   - 在**同一条**轴上且纵向间距 ≥ 8 → 自消息（§4.6）。
   - 其他 → 取消，什么都不留。时序图没有悬空消息。

**草稿不入撤销栈**（批次 2 开工前拍板，人类确认）：草稿的创建与逐帧移动走非跟踪
origin 的事务（`engine.transact(fn, 'sequence-draft')`——`Y.UndoManager` 只跟踪 origin
为 null 的事务）。落定时在同一帧内先以非跟踪事务删草稿、再以跟踪事务建终线，之后才
`onSettled` → `stopCapturing` → 选中：一步撤销 = 建出这条消息。取消 = 非跟踪删除，
撤销栈零变化。原因：草稿入栈后取消会留一个空撤销步；拖动超过 0.5 秒（captureTimeout）
时创建与删除落在不同撤销项，撤销会把已取消的草稿复活成悬空线。只在有策略时启用，
默认连线路径不变（S8）。

join 归一的理由：箭头让位方向由 join 决定（§3.2），而 `axisJoinFor` 取的是指针侧；
不归一的话从轴右侧按下、向左画的消息，箭头会让向远侧。

### 4.5 轴消息平移（G-05）

- **判定**：S2。`LineVm.isAxisMessage()` 在 render 时按锚定字段重算并缓存。
- **拖线身**：`createDragState` 的规则由「纯线选区不建会话」改为「没有任何可平移件
  的线选区不建会话」。线选区里只要有轴消息就建会话：轴消息上下移动，普通线原地不动
  （混选口径，批次 2 开工前拍板，人类确认）。线选区恒置 `DragState.axis = 'v'`：
  `applyDragMove` 把 dx 置 0、只做纵向吸附、选区框只动 y（只有轴消息会动，它们只动
  纵向）；含形状的混合选区照常（形状移动带动线跟随）。纵向吸附经 `snapForDrag` 的
  轴向实参：消息端点本就对齐生命线中心线，不限制轴向的话每帧都会画竖参考线、还会把
  dx 拉偏 5px。
- **预览**：`LineVm.applyDragPreview` 对轴消息写 `root.position = (0, dy)`，其余线仍空操作。
- **落库**：`LineVm.commitDrag` 写 `{ startPort, endPort, points }` 单次 update。dy 先
  钳到「两端都留在各自轴内」的范围（`lineAxisMessage.shiftedAxisPorts`）；dy = 0 不写。
  points 由现有 points 整体加 dy（水平消息与自消息都是纯平移）；组合根在
  `onDragCommitted` 里对轴消息调 `lineService.refreshLine(id)` 按锚点兜底重算
  （批次 3 的条边让位由此生效，samePoints 守卫零幻影写）。
- **键盘**：`nudgeSelected` 已对所有选中件逐个调 `commitDrag`，↑ / ↓ 自动生效；
  ← / → 因 dy = 0 零写入。
- **端点手柄照旧**：拖单个端点只改那一端（消息可以变斜）。
- 线身抓取范围：距两端点 > 12 屏幕 px（端点手柄优先）。STRAIGHT 不进段滑移分支，
  `lineService.handleGestureDown` 无需改动。
- **悬停光标**（批次 2；原定批次 4，人类拍板提前——拖线身落地却没有悬停提示，用户
  不知道线身能拖）：轴消息线身——距两端 > 12 屏幕 px 且距线身 ≤ 8 屏幕 px——hover
  显示 `ns-resize`，不出胶囊高亮；其余 STRAIGHT 线维持无光标。`resolveLineHover`
  增可选实参 `axisMessage`（缺省 false = 现状），只在光标分支多一条；
  `lineHoverOverlay.ts`（已 397 行）只多传一个实参。

### 4.6 自消息（G-07）

- 触发：§4.4 第 3 步。保留草稿的 ELBOWED，两端 join = 按下点所在侧，
  `startPort` = 按下高度，`endPort` = 松手高度。
- 路由走既有 `routeSelfLoop` 同边分支（两端相距 ≥ 8 时原样保留、4 点环、深度 30）。
- **草稿按 ELBOWED 建**（新线默认即 ELBOWED，docs/08 §4）；跨轴消息在落定事务内
  改 STRAIGHT。自环路由 `routeSelfLoop` 的同边分支只对 ELBOWED、非 pinned 的线生效
  （§1.2 G-07），按 STRAIGHT 建的草稿拿不到环。落定时的全量重排（`reattachAll`）
  走同一路由，环点不变即零写入。切回 ELBOWED 的重路由只由 `updateSelectedStyle`
  在用户切型时触发（X1 已修，§1.7），拉线落定不经过它。
- 自消息不可拖线身平移（ELBOWED 线身是段滑移）；上下微移经 `commitDrag` 有效
  （S2 的 `self` 分支同样位移两端 port）。

### 4.7 加长保高度（G-06）

- `IRectEditorService.onResizeCommitted` 签名增起始矩形：`(id, next, start)`
  （`rectEditorService.onWindowUp` 作用域内 `start` 现成可得）。
- 组合根在既有急刻重路由之前调用
  `rewirePortsAfterResize(id, { rect: start }, { rect: next })`（`LineAnchorFollow`
  的新协作者）：宿主是轴宿主时，对其上每个锚定端——旧锚点 = 旧几何 + 旧 port 求点，
  新 port = 新轴上同高度的 port（r4）——有变化才写。
- 调用位置在 `commitResize` 之后、`stopCapturing` 之前 = 与缩放同一撤销项。
- 钳到底：新轴变短时，落到轴外的端钳到 t = 1。用户把生命线拖短到消息以下属误操作，
  不做阻止。
- 纯平移（拖拽、微移、对齐、分布）不改 t，不需要重写。

### 4.8 目标拾取、quick-add、避障

- `lineHitTest.hitWidget` 两段循环都加一条：`isConnectionTarget() === false` 的件跳过
  （与 LINE / PEN 并列）。指针落在激活条上时取到下层的生命线（判定批次 2 落地，
  实现者是批次 3 的激活条）。
- 容差环对轴宿主按「到轴段的距离」算，不按包围盒：生命线包围盒 120 宽，贴包围盒
  外沿 8px 按下离轴还有 50 多 px，不该起消息。头框是实心块，严格命中已覆盖。
- `lineQuickAdd.maybeAnchorGrab` 与选中态连接点绘制共用资格判定 `canQuickAdd(vm)`：
  轴宿主与 `isConnectionTarget() === false` 的件返回 false——不出四向连接点，
  点击也不触发 quick-add。拉线悬停反馈（轴上的点）保留。
- 避障：§3.6 的 `isRouteObstacle` 豁免，`lineRoute.ts` 零改动。

### 4.9 线上文字侧别（G-08）

- `lineVmText` 增 `textAnchorOf(pts, style, 盒高)`：缺省 = 路径点（现状）；`above` /
  `below` = 路径点沿法向偏移 `盒高 / 2 + KNOCKOUT_PADDING`。法向 = 路径方向的左侧法向
  （屏幕系 y 向下，左→右的水平线其上方为 y 负向）；路径朝左（`dir.x < 0`）时翻转——
  近水平线段的「上方」恒为视觉上方，右→左画的消息与左→右同款；竖直线段的侧别退化为
  沿线一侧（向下为右侧、向上为左侧）。文字不旋转。渲染、编辑框（`lineTextEditor.getRect`）、
  文字命中（`lineVmHit`）三处改用这一单源，各给自己的盒高：渲染与命中 = Text 实测高，
  编辑期 = 编辑器框高（编辑框没有 Text 节点）。
- 侧别文字**不切线**（`knockout` 为空），但文字盒仍作胶囊手柄与 `lineKnockout` 探针的
  参照——手柄与探针都骑在 `knockoutRectDebug` 上，置空会让有字线丢手柄、探针返回 null。
  侧别的文字盒 = **字形盒不外扩**（留隙已经落在字形与线之间：带内边距的盒边恰好压回
  线上，`capsuleAnchors` 拿它切路径会把整条线切没）；盒不与线相交，胶囊回到路径中点
  口径。文字命中同口径（侧别 = 字形盒，留隙里的点不算文字）。
- 编辑框首帧定位：富文本编辑器在会话开始时读一次 `getRect()` 定位、随后才量框高。
  `getRect` 依赖框尺寸的描述符（侧别文字的编辑框离线 = 框高 / 2 + 留隙）靠
  `EditingService.begin` 量到首帧框高后重取一次 `getRect` 并重定位
  （`RichTextEditor.move`：只重放几何 / 样式、不回灌内容；矩形没变不动，其余描述符
  零行为变化）。
- ActionBar：LINE 增「文字位置」popover（线上 / 上方 / 下方，id = `textSide`，
  走 `updateSelectedStyle` 通用通道）。选项 id 是字符串，「线上」的 id `on` 不是合法
  枚举值——`styleCommands` 把它转写为 `textSide: undefined`（Yjs 对 undefined 不删键：
  键以 undefined 值留存，读回即缺省，§19.3 同款）。

## 5. 激活条绑定

### 5.1 绑定判据

对激活条 A 与生命线 L（L ≠ A）：`|A.cx − L.axis.x| ≤ ACTIVATION_BIND_TOL` ∧
A 与 `[L.axis.top, L.axis.bottom]` 有纵向重叠 → 绑定 L（多条命中取 zOrder 最上者）；
否则不绑定。绑定成立时同事务把 `A.x` 归中（`L.axis.x − ACTIVATION_WIDTH / 2`）。
判定在事务内只读 `rectOf` 与模型：宿主轴 = `lifelineAxis(rectOf(宿主 id), head)`——
生命线与它的条同选同拖时 vm 几何还是拖拽前的旧值。解绑写
`update({ lifelineId: undefined })`（Yjs 对 undefined 不删键，`groupId` / `parentId`
清除同款，读取按值判）。

### 5.2 写入时机

| 触发        | 时机                                       | 事务                                    |
| ----------- | ------------------------------------------ | --------------------------------------- |
| 工具创建    | 创建数据直接带 `lifelineId`，x 即归中      | 与创建同一步（陷阱 11：不走创建后写入） |
| 拖放 / 微移 | 落库事务内，对**展开前选区**中的激活条判定 | 与移动同一事务（S7）                    |
| 粘贴收尾    | 粘贴批之后另起事务，只处理无绑定的副本     | 与粘贴同一捕获窗                        |
| undo / redo | 不重判                                     | 既有状态还原                            |

参考线会把条的垂直中心线吸到生命线的中心参考线（两者都 `referenceable`），
沿轴上下拖时天然保持贴合；横向拖出容差即解绑。

### 5.3 级联复合查找

容器的级联钩子经 `IFrameLookup` 注入，selector / clipboard / layer 的调用点都不认
具体类型（`alignCommands` 是例外，它拿的是具体类型，见下）。激活条的
「随生命线」做成同一接口上的**复合查找**，三处注入点换成它，调用方零改动：

```ts
// widgets/sequence/sequenceCascade.ts
export interface IActivationLookup {
  /** 生命线 → 并入其绑定的激活条 */
  expandActivations(ids: string[]): string[];
  /** 落点绑定判定并落库。只在事务内调用 */
  reconcileActivations(ids: string[], rectOf: (id: string) => IRect): void;
  /** 粘贴收尾：无绑定的激活条落在轴上即绑定。只在事务内调用 */
  adoptActivationsByLanding(ids: string[]): void;
}

export function composeCascadeLookup(
  frame: IFrameLookup,
  seq: IActivationLookup | null,
): IFrameLookup;
// expandForCascade = 两者并集去重保序；reconcileParents / adoptByLanding = 两者依次调用；
// 其余五个方法直通 frame
```

随之落地的三处：

- `IBoardCommandHost` 增 `cascade: IFrameLookup | null`（缺省回落到 `frame`），
  `alignCommands` 改读 `cascade`。`BoardSDK` 同步增字段并归入内部成员分类。
- `layerService` 的注入点也换成复合查找（`computeLayerClamps` 直通 frame，行为不变）。
- 复合查找的三项激活条方法由 `SequenceService` 实现，平台层仍不 import widgets。

### 5.4 复制 / 剪切 / 粘贴

- **复制 / 剪切**：`expandForCascade` 已含「生命线 → 其激活条」，快照自动带上。
- **粘贴入批序**：层级排序（稳定）——容器最先，其后生命线先于激活条，其余保持
  快照序；选区序可能条在前，白底条必须压在生命线的虚线轴之上。
- **粘贴**：`pasteSnapshots` 增一个分支（LINE 端点同款）——`lifelineId` 同批 → 新
  生命线 id；批外 → 删键。随后 `adoptByLanding`（复合）给无绑定的副本做落点绑定。
- 消息不在级联内：只复制生命线时，锚定其上的消息不随行，与「复制形状不复制
  连线」一致。

### 5.5 删除

- 删生命线 → 连带删除其激活条（`removeSelected` 经 `expandForCascade`，
  单事务一步 undo，FRAME 连子删同款）。
- 锚定其上的消息保持既有语义：端点解绑、points 不动，「清理悬空连线」可一键清。

## 6. 组合片段

### 6.1 片段 = FRAME 预设

- `FrameService` 增会话态 `createPreset: (() => Partial<FrameData>) | null`，
  `createWidget` 合并它的返回值；缺省 null，容器工具行为不变。`FrameService.handlers`
  与容器工具（C）共用同一对象：`SequenceService` 在**每个指针事件**转发前刷新预设
  （片段种类 = 该种类的预设，其余种类置 null），并在离开 `sequence` 模式时清空——
  否则切到容器工具会建出无填充的片段。
- 片段预设：`{ title: 关键字, fill: 'none' }`。关键字：alt / opt / loop / par。
  守卫文本直接写进标题（「alt [密码正确]」），经既有的标题 plain 编辑修改。
- 创建手势与容器工具相同：单击 320×220 按下点居中，拖拽画框。

### 6.2 else 分隔

分隔线是「两端自由的虚线直线」（§4.3 预设），从第一条生命线左侧的空白拖到最后
一条右侧的空白。需要标签时放一个 TEXT 写「else」。片段内部空白不拦截指针
（FRAME 命中只在标题带与边框环），起止点落在片段内不会被吸走。

### 6.3 与时序图件的关系

| 对象     | 建片段之后                                   | 拖动片段 |
| -------- | -------------------------------------------- | -------- |
| 生命线   | 不被收养（S5）                               | 不动     |
| 激活条   | 不被收养（S5）；片段内新建的也不归属         | 不动     |
| 消息     | 锚定线本就不参与归属                         | 不动     |
| 片段自身 | 缺省在最上层；无填充，只有边框与标题压在图上 | 只动自己 |

### 6.4 嵌套

两个 FRAME 都不带 `parentId`，视觉上可以嵌套，外层不带动内层。ALT 套 LOOP 时
用户分别摆、分别移。这是 4.4「单层归属」的直接后果，不在本批解。

## 7. 交互

### 7.1 创建

`SequenceService` 是 `CursorMode 'sequence'` 的**唯一**指针注册者，按当前图元种类
转发（§1.6：一模式一组处理器）。种类是会话态（不落库），经
`setDefaultToolOption('sequence', 'kind', v)` 记忆，缺省 `lifeline`。

| kind id                                             | 名称   | 手势                       | 转发到                            | 落库                                  |
| --------------------------------------------------- | ------ | -------------------------- | --------------------------------- | ------------------------------------- |
| `lifeline`                                          | 生命线 | 单击 / 拖拽画图            | `LifelineService.handlers`        | LIFELINE                              |
| `activation`                                        | 激活条 | 轴上按下，纵向拖           | `ActivationService.handlers`      | ACTIVATION（创建数据带 `lifelineId`） |
| `message-sync` / `message-async` / `message-return` | 消息   | 轴上按下，拖到另一条轴松手 | `lineService.drawHandlers` + 策略 | LINE                                  |
| `divider`                                           | 分隔线 | 空白处按下拖出             | `lineService.drawHandlers` + 策略 | LINE（两端自由）                      |
| `fragment-alt` / `-opt` / `-loop` / `-par`          | 片段   | 单击 / 拖拽画框            | `sdk.frame.handlers` + 预设       | FRAME                                 |

两项前置重构（零行为变化，单独提交）：

- `DragCreateServiceBase` 把 `initialize()` 里注册的处理器对象提为只读属性
  `handlers`，注册与被转发共用同一对象。
- `LineService` 同款提 `drawHandlers`；六个协作者（悬停浮层、拉线状态机、quickAdd、
  anchorFollow、endpointDragCtl、segTextSlide）的构造迁入 `lineCollaborators.ts` 的
  工厂（只构造、不登记），`initialize()` 只做一次按序登记，397 → 368 行。释放顺序
  等于登记顺序（`Disposable` 正向遍历），`lineServiceWiring.test` 锁定；工厂只在
  `initialize()` 里调用，构造函数不碰依赖（`lineDefaultType.test.ts` 有断言）。

`LifelineService.initialize()` 直接抛错而不是靠约定「不调」：它注册的 `scope` 就是
`'sequence'`，误调会覆盖 `SequenceService` 的注册（§9.6 第 6 条）。

各创建手势的收尾口径：

- **生命线**：同形状工具——单击默认尺寸、按下点居中、工具保持可连击；拖拽画图
  松手选中并回选择工具；滑移 < 10 屏幕 px 仍按单击。
- **激活条**：按下必须命中轴宿主且按下高度在轴段内（点头框、轴旁空白、压在轴上
  的普通件都不建），否则不建。拖拽：x 归中、y = 按下高度、高度跟手（钳 ≥ 16，底
  不出轴底；向上拖钳到 16），松手选中并回选择工具。单击：从按下高度向下 80，
  工具保持。按下点距轴底不足 16 时单击与拖拽都不建（两条钳制不可同时满足）；创建
  不量化网格（恒宽条的网格量化无意义）。
- **消息 / 分隔线**：§4.4；落定后选中该线、工具保持激活。

激活条手势在 `activationService.ts`（`DragCreateServiceBase` 子类）：基类留出四个
零行为钩子——按下门禁（子类不调 super = 本次手势不建）、单击矩形、草稿矩形、
落库后收尾（在 `stopCapturing` 之前）。`SequenceService` 持有该服务并按种类转发，
它同 `LifelineService` 一样不注册指针（`initialize()` 抛错）。

### 7.2 交互矩阵（实施者按此逐行自检）

| 手势                            | 生命线                                           | 激活条（已绑定）              | 消息                 | 片段             |
| ------------------------------- | ------------------------------------------------ | ----------------------------- | -------------------- | ---------------- |
| 单击头框 / 条身 / 线身 / 标题带 | 选中                                             | 选中                          | 选中（线身）         | 选中             |
| 单击轴旁空白                    | 不命中（清选区）                                 | —                             | —                    | 不命中（清选区） |
| 再点一次（已选中）              | 头框 → 进标签编辑；轴 → 无                       | 无                            | 无（双击才建文字）   | 进标题编辑       |
| 拖动                            | 带激活条；消息跟随                               | 自由拖；松手判绑定并归中      | 只动 y，两端同步     | 只动自己         |
| 线身上下键                      | 四向微移，带激活条                               | 四向；绑定中被 reconcile 归中 | ↑ ↓ 有效，← → 零写入 | 四向             |
| 拖底边手柄加长                  | 消息高度不变                                     | 不适用                        | —                    | —                |
| 缩放手柄                        | 宽度对称、高度有下限                             | 只改高度                      | 不适用               | 通用             |
| 拖端点圆点                      | —                                                | —                             | 只改该端             | —                |
| 框选                            | 头框或轴带相交才入选                             | 相交即入选                    | bbox 相交即入选      | 全含才入选       |
| 对齐 / 分布                     | 参与且带激活条                                   | 参与                          | 不参与（锚定线）     | 不参与           |
| 删除                            | 连带激活条                                       | 单删                          | 单删                 | 单删             |
| 复制                            | 带激活条                                         | 单独复制，粘贴后按落点重绑    | 端点同批重映射       | 通用             |
| 进容器                          | 否                                               | 否                            | 否（锚定线本就否）   | —                |
| 只读                            | 不可建 / 不可拖 / 不进编辑                       | 同左                          | 同左                 | 同左             |
| ActionBar 切「头部样式」        | 头区高变、轴顶移动；其上消息高度不变（端口重写） | —                             | —                    | —                |

切换头部样式（§7.2 末行）：轴顶随头区高移动（36 ↔ 72）。`updateSelectedStyle` 在写入
`head` 的**同一事务内**按新轴重写锚定在这条生命线上的消息端口并急刻重路由——加长保
高度（§4.7）同款，一步撤销同时回 head / 端口 / points；落在旧轴顶下方那条带里的消息
钳到新轴顶。不走几何观察者：它的 diff 键不含 `head`，等它来算消息会停在旧位置。

### 7.3 只读与离线

指针驱动的工具走中央闸门（`viewportPointerInput` + `setCursorMode` 只读钳制），
`SequenceService` 无非指针入口，不需要自检。标签编辑入口自检 `editable$`。
离线无额外分支。

### 7.4 工具与快捷键

- `CursorMode` 增 `'sequence'`；`CURSOR_STYLES.sequence = 'crosshair'`。
- 快捷键 **Q**：`DEFAULT_SHORTCUTS` 增 `{ id: 'tool.sequence', keys: 'q' }`，
  `KeyboardService.bindAll` 增对应 `case`。Q 当前未被占用（已占用 13 个字母：
  v h r n t l p e s m o c f）。只读闸门自动覆盖。

## 8. UI

### 8.1 工具坞

- 单一按钮：id `sequence`、mode `'sequence'`、标题「时序图 (Q)」、排在树形图之后
  （第 12 钮）。主题色沿用 shape 槽位（不新增 `tool-sequence-*`，避免对比度护栏扩散）。
- 二级菜单用动态组（树形图先例 `buildSubMenuGroups`），三组共用一个当前值——
  静态组每组各有一个 current，会出现两组同时点亮：

| 组   | 选项                                         |
| ---- | -------------------------------------------- |
| 图元 | 生命线 / 激活条 / 分隔线                     |
| 消息 | 同步消息 / 异步消息 / 返回消息               |
| 片段 | alt / opt / loop / par（文字项，显示关键字） |

片段四项在二级菜单以**文字**呈现（`IActionBarOption.text` = 关键字）：菜单是图标位，
四个同形的框图标区分不出关键字。分隔线图标 `sequence-divider`（内联 SVG：一条横向
虚线）；「头部样式」的「小人」图标 `sequence-actor`。

- 种类记忆走工具参数通道：`SequenceService.kind$` → 组合根
  `sdk.syncToolOption('sequence', 'kind', v)`，Toolbar 读 `defaultToolOptions`
  （符号按钮同款，缺省值在 Toolbar 兜底）。不新增 store 字段——`treeKind` 是从
  `cursorMode$` 派生的，带不了工具参数。批次 1 的图元组只有「生命线」，其余组与
  选项随各自批次追加。
- `ToolGhost` 增 `sequence` 条目（静态图标）；`IconName` 增 `'sequence'`
  （内联 SVG：三条竖向虚线 + 一条横向箭头；lucide 1.59 无贴切导出）。
- 播报：react `announcement.ts` 的 `TOOL_NAMES` 增 `sequence: '时序图'`。

### 8.2 ActionBar

| 单选类型   | 项                     | 说明                                                          |
| ---------- | ---------------------- | ------------------------------------------------------------- |
| LIFELINE   | 头部样式（`head`）     | 矩形 / 小人；项定义抽 `widgets/sequence/lifelineActionBar.ts` |
| ACTIVATION | （无样式项）           | 走 `default` 分支的空栏即可                                   |
| LINE       | 文字位置（`textSide`） | §4.9；LINE 项同批抽 `widgets/line/lineActionBar.ts`           |

`boardActionBar.ts` 已 382 行：LIFELINE 分支只留一行委托。

### 8.3 其余

右键菜单、ToolFlyout 键盘协议、PopoverControl 不新增组件。工具坞 390px 下按既有
`w-max + shrink-0` 内滚，不新造布局。

## 9. 引擎边界与改动清单

### 9.1 不改

`dataEngine` / `vmEngine` / `cullingService` / `spatialIndex` / `exportCommand` /
`projectImport` / `projectExport` / `historyService` / `selectorService.ts` /
`lineRoute.ts` / `lineRouteSelfLoop.ts` / `FrameService` 的归属逻辑。

### 9.2 改动点（文件级，按实施顺序）

| #   | 文件                                                                                                     | 改动                                                                                                                                                              | 批次      |
| --- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | `widgets/base/dragCreateServiceBase.ts`                                                                  | 处理器对象提为 `handlers`（前置重构）                                                                                                                             | 1         |
| 2   | `widgets/line/lineService.ts` + `lineCollaborators.ts`                                                   | `drawHandlers`；协作者构造迁工厂（前置重构，净减行）                                                                                                              | 1         |
| 3   | `platform/textEngine/labelText.ts`、`widgets/symbol/symbolGeometry.ts`、`widgets/frame/frameGeometry.ts` | 标签清洗 / 截断上提（前置重构）                                                                                                                                   | 1         |
| 4   | —（无改动）                                                                                              | `LINE_END_GAP` 留在 `linePath.ts`：只有连线层用它，不上提 common                                                                                                  | 2         |
| 5   | `types/widget.ts`                                                                                        | 两个 schema、`LineSchema.textSide`、注册表两项                                                                                                                    | 1 / 3 / 4 |
| 6   | `types/base.ts`                                                                                          | `IAxisAnchor` + 四个可选探针；`constrainResize` 整形探针                                                                                                          | 1 / 2 / 3 |
| 7   | `types/services.ts`                                                                                      | `CursorMode`；`onResizeCommitted` 三参；`IActivationLookup`；`ILineDrawPolicy`（`ISequenceLookup` 实际落在 `types/base.ts`——加进 services.ts 会到 402 行，§19.2） | 1 / 2 / 3 |
| 8   | `types/index.ts`、`index.ts`                                                                             | 类型与选项常量导出                                                                                                                                                | 1 起      |
| 9   | `tokens.ts`、`widgetRuntime.ts`                                                                          | `Tokens.SequenceLookup`；两项工厂（Vm 注入只读查询）                                                                                                              | 1 / 2 / 3 |
| 10  | `widgets/sequence/lifelineGeometry.ts`                                                                   | 常量 + §3.1–3.2 纯函数                                                                                                                                            | 1 / 2     |
| 11  | `widgets/sequence/lifelineModel.ts` / `lifelineVm.ts`                                                    | 三件套前两件；命中、轴锚点、缩放整形、避障豁免                                                                                                                    | 1 / 2     |
| 12  | `widgets/sequence/lifelineLabelEditor.ts`                                                                | plain 内核标签会话                                                                                                                                                | 1         |
| 13  | `widgets/line/lineAxisAnchor.ts`                                                                         | 轴上几何（`axisAnchorPoint` / `axisJoinFor` / `axisPortFor` / `axisAnchorWithInset`）、`isAxisHost`、`resolveAnchorPick`、`ILineDrawPolicy` 与预设、join 归一     | 2         |
| 14  | `widgets/line/lineDrawSession.ts` + `lineMessageDraft.ts`                                                | 策略接入（§4.2–4.4、§4.6）；消息路径的终点 / 草稿路由 / 落定在 `lineMessageDraft.ts`（实施时拆出，§19.2）                                                         | 2         |
| 15  | `widgets/line/lineEndpointDrag.ts`                                                                       | 改用 `resolveAnchorPick`                                                                                                                                          | 2         |
| 16  | `widgets/line/lineHitTest.ts` / `lineQuickAdd.ts` / `lineHoverOverlay.ts` / `lineHoverMath.ts`           | 连接目标跳过、轴容差环、`canQuickAdd` 资格单源、轴点悬停反馈、轴消息悬停光标                                                                                      | 2 / 3     |
| 17  | `widgets/line/lineAxisMessage.ts`                                                                        | 轴消息判定、端口平移（纯函数；LineVm 在连线层，不能反向依赖 sequence）                                                                                            | 2         |
| 17a | `widgets/sequence/sequenceOps.ts`                                                                        | 绑定判定（纯函数）                                                                                                                                                | 3         |
| 18  | `widgets/line/lineVm.ts`                                                                                 | 轴消息平移两覆写 + `isAxisMessage`                                                                                                                                | 2         |
| 19  | `platform/selector/selectorDragOps.ts`                                                                   | `createDragState` 规则；纵向会话                                                                                                                                  | 2         |
| 20  | `widgets/line/lineAxisResize.ts`                                                                         | `rewirePortsAfterResize`；`previewFollow` 的宿主扩展                                                                                                              | 2 / 3     |
| 21  | `platform/rectEditor/rectEditorService.ts` + `rectEditorRotate.ts`                                       | 整形探针接线（批次 1）；旋转手势拆出协作者（前置重构，零行为）；`onResizeCommitted` 传 `start`（公开字段，无接口类型）                                            | 1 / 2     |
| 22  | `widgets/line/lineVmText.ts` / `lineTextEditor.ts` / `lineVmHit.ts`                                      | `textAnchorOf` 单源（§4.9）                                                                                                                                       | 4         |
| 23  | `widgets/sequence/activationModel.ts` / `activationVm.ts`                                                | 激活条控件；锁宽缩放；三个探针（`isConnectionTarget` / `anchorFollowHosts` / `resizeAxis`）                                                                       | 3         |
| 23a | `widgets/sequence/activationService.ts`                                                                  | 轴上按下纵向拖的创建手势（`DragCreateServiceBase` 子类；`SequenceService` 持有并转发）                                                                            | 3         |
| 24  | `widgets/sequence/sequenceCascade.ts`                                                                    | `composeCascadeLookup`（`IActivationLookup` 的实现在 `SequenceService`）                                                                                          | 3         |
| 25  | `platform/clipboard/clipboardService.ts`                                                                 | `lifelineId` 桶映射                                                                                                                                               | 3         |
| 26  | `alignCommands.ts`、`boardHost.ts`、`boardPublicApi.ts`                                                  | `cascade` 成员；随行件按宿主位移                                                                                                                                  | 3         |
| 27  | `widgets/frame/frameOps.ts` / `frameService.ts`                                                          | 归属排除两类（批次 1 排除 LIFELINE、批次 3 排除 ACTIVATION）；`createPreset`（批次 4）                                                                            | 1 / 3 / 4 |
| 28  | `widgets/sequence/sequenceService.ts`、`sequenceOptions.ts`                                              | 工具注册与转发、种类记忆；激活条绑定实现（`IActivationLookup` / `barsOf`，批次 3）                                                                                | 1 起      |
| 29  | `widgets/sequence/lifelineActionBar.ts`、`boardActionBar.ts`                                             | ActionBar 两项                                                                                                                                                    | 4         |
| 30  | `app.ts`、`boardAssemblyInteraction.ts`、`boardAssemblyTools.ts`、`boardCommands.ts`、`boardTeardown.ts` | 装配、`onActivate` 分支（在 `boardAssemblyInteraction.ts`）、`setDefaultToolOption` 分支（在 `boardCommands.ts`）、销毁；`cascade` 组合与 Token 注册随后续批次    | 1 起      |
| 31  | `platform/keyboard/shortcuts.ts` / `keyboardService.ts`、`platform/viewport/viewportService.ts`          | 快捷键 Q、光标                                                                                                                                                    | 1         |
| 32  | react：`Toolbar.tsx`、`ToolGhost.tsx`、`Icon.tsx`、`a11y/announcement.ts`                                | 工具坞与播报                                                                                                                                                      | 1 起      |
| 33  | `__tests__/widgetRegistry.test.ts` 及各新单测                                                            | §11.1                                                                                                                                                             | 1 起      |
| 34  | `packages/app/e2e/sequence.spec.ts`、`helpers/sequenceE2e.ts`、`visual.spec.ts`                          | §11.2–11.3                                                                                                                                                        | 1 / 5     |
| 35  | `docs/*`、`AGENTS.md`                                                                                    | §13；每批落地后同步该批事实                                                                                                                                       | 1 起      |

### 9.3 公开面

- `BoardPublicApi` 71 成员**不变**：时序图没有必须暴露的命令。`BoardInternalMember`
  增 `sequence`、`lifeline`（服务字段，批次 1）与 `cascade`（复合查找，批次 3），
  分类编译锁会逼出遗漏。
- `CursorMode` 增 `'sequence'`（类型面 additive）。
- 包入口新增导出：`LifelineData`、`ActivationData`、`SequenceKind`、
  `SEQUENCE_ELEMENT_OPTIONS`、`SEQUENCE_MESSAGE_OPTIONS`、`SEQUENCE_FRAGMENT_OPTIONS`。
- DEV 探针：`vmStates` 透传 `vm.state`，`label / head / lifelineId / startPort /
endPort / textSide` 自动可断言，零新增探针。

### 9.4 接口签名（实施按此落地，签名不得漂移）

```ts
// ---- types/base.ts（与 ISequenceLookup 同域；§19.3） ----
export interface IActivationLookup {
  expandActivations(ids: string[]): string[];
  reconcileActivations(ids: string[], rectOf: (id: string) => IRect): void;
  adoptActivationsByLanding(ids: string[]): void;
}

// 实际落在 types/base.ts（VM 侧只读查询契约，与轴锚定探针同域；§19.2）
/** VM 只读查询（LifelineVm / LineVm 经构造注入；组合根晚绑定注册 Tokens.SequenceLookup） */
export interface ISequenceLookup {
  /** 轴宿主的轴；非轴宿主或未组装返回 null */
  axisOf(id: string): IAxisAnchor | null;
  /** 绑定在某条生命线上的激活条的世界矩形（预览敏感） */
  barsOf(lifelineId: string): IRect[];
}

// IBaseWidgetVm：可选整形探针（§3.5；批次 1）——planResize 吸附后末位应用，θ ≠ 0 不调用
constrainResize?(start: IRect, next: IRect, dir: ResizeDir): IRect;
// RectEditorService 的公开字段（无接口类型）；批次 2 起带起始矩形
onResizeCommitted: ((id: string, next: IRect, start: IRect) => void) | null;
// IBaseWidgetVm：可选选中轮廓探针（§3.3；批次 5）——缺省 / null = 用 bbox 圆角框。
// 传入 rect 时按该矩形现算（拖拽 / 缩放跟随的目标矩形），缺省取含预览的视觉矩形
getSelectionOutline?(rect?: IRect): IPoint[] | null;
// widgets/sequence/lifelineGeometry.ts（批次 5）：头区 ∪ 轴带的 ┬ 形多边形
export function lifelineSelectionOutline(
  rect: IRect,
  head: LifelineHead | undefined,
  half: number,
): IPoint[];
// platform/selection/selectionVm.ts（批次 5）：project 把跟随时的目标矩形投影回轮廓，
// 返回 null 回落 bbox 圆角框；只读 outline = 当前轮廓点列（圆角框态 null）
export type SelectionOutlineProject = (rect: IRect) => IPoint[] | null;
showOutline(points: IPoint[], project: SelectionOutlineProject): void;

// ---- widgets/line/lineAxisMessage.ts（纯函数） ----
export type AxisMessageKind = 'horizontal' | 'self' | null;
export function axisMessageKind(
  data: { lineType: string; pinned: boolean; startNodeId: string | null; endNodeId: string | null },
  axisOf: (id: string) => IAxisAnchor | null,
): AxisMessageKind;
/** 两端 port 同移 dy；返回钳制后的 dy 与新 port（r4） */
export function shiftedAxisPorts(
  ends: ReadonlyArray<{ axis: IAxisAnchor; port: number }>,
  dy: number,
): { dy: number; ports: number[] };
// widgets/sequence/lifelineGeometry.ts（批次 1 已落地，带手柄方向）
export function constrainLifelineResize(start: IRect, next: IRect, dir: ResizeDir): IRect;

// ---- widgets/sequence/sequenceService.ts ----
export class SequenceService extends Disposable implements IActivationLookup, ISequenceLookup {
  readonly kind$: BehaviorSubject<SequenceKind>;
  initialize(): void; // 唯一注册 'sequence' 模式；订阅 cursorMode$，离开即清片段预设
  expandActivations(ids: string[]): string[];
  reconcileActivations(ids: string[], rectOf: (id: string) => IRect): void;
  adoptActivationsByLanding(ids: string[]): void;
  axisOf(id: string): IAxisAnchor | null;
  barsOf(lifelineId: string): IRect[];
  // 批次 4（§7.2 末行）：只在 updateSelectedStyle 的事务内、写入 head 之后调用
  onHeadChanged(id: string, oldHead: LifelineData['head']): void;
}

// SequenceService 的构造注入（批次 3 激活条 / 批次 4 片段）
export interface ISequenceTools {
  engine: IDataEngineService;
  history: IHistoryService;
  selector: ISelectorService;
  frame?: Pick<FrameService, 'handlers' | 'createPreset'> | null;
}

// ---- widgets/line/lineAxisResize.ts ----
export function rewirePortsAfterResize(
  hostId: string,
  prev: IHostGeom,
  next: IHostGeom,
  ctx: { engine; vmEngine },
): void;
```

### 9.5 装配与晚绑定

- `sdk.lifeline = new LifelineService(...)` 与 `sdk.sequence = new SequenceService(...)`
  放在 `sdk.frame` 与 `sdk.lineService` 之后（后者随批次 2 起要转发两者的处理器）。
  `LifelineService` **不调 `initialize()`**（方法本身抛错，§7.1），只 `bindGridSnap`；
  `SequenceService.initialize()` 是 `'sequence'` 模式的唯一注册。
- `sdk.cascade = composeCascadeLookup(sdk.frame, sdk.sequence)`；selector、clipboard、
  layer 三处 `getFrames` 与命令宿主的 `cascade` 都指向它。
- `Tokens.SequenceLookup` 在 `SequenceService` 构造后注册；Vm 工厂在锚点求值时
  才 `resolve`（此时已注册），`axisOf` 对未注册返回 null。
- `onDragCommitted` / `onResizeCommitted` 里对每个 id 调 `anchorFollowHosts()`，
  对返回的每个宿主重路由（缺省探针 = 自身，既有行为不变）。同款取宿主的还有三处：
  几何观察者（`boardAssemblyCore` 的 vm diff 订阅——批量路径与 undo·redo 恢复）、
  对齐分布的急刻重路由、键盘微移；都夹在各自的 `stopCapturing` 之前。
- `onActivate`（`boardAssemblyInteraction.ts`）增分支：`type === 'LIFELINE'` 且 `world`
  落在头框内 → 进标签编辑。`boardCommands.ts` 只加 `setDefaultToolOption` 的
  `'sequence'` 分支。
- 销毁序列加 `host.sequence?.dispose()` 与 `host.lifeline?.dispose()`（两行都带
  `?.`：`boardSdkDispose.test.ts` 的桩只注入部分字段）。

### 9.6 必须避开的陷阱（逐条对账）

| #   | 陷阱                                     | 正确做法                                                                                                                                                                                        |
| --- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 自消息草稿按 STRAIGHT 建、落定切 ELBOWED | 草稿按 ELBOWED 建；按 STRAIGHT 建的草稿拿不到自环路由，落定再切还多一次切型事务（§4.6）                                                                                                         |
| 2   | 轴宿主端口沿用两位小数                   | 轴宿主 r4；普通件维持 r2（§4.2）                                                                                                                                                                |
| 3   | 用 `nearestJoin` 给轴宿主选边            | `axisJoinFor`；前者对高瘦矩形返回 top / bottom                                                                                                                                                  |
| 4   | 锚点直接取轴上点                         | 让出一个 `LINE_END_GAP`，方向随 join（§3.2）                                                                                                                                                    |
| 5   | 多个服务各自注册 `'sequence'`            | `handlers.set` 后者覆盖前者；只有 SequenceService 注册                                                                                                                                          |
| 6   | `LifelineService.initialize()`           | 它的 scope 也是 `'sequence'`，会覆盖注册；方法直接抛错（§7.1）                                                                                                                                  |
| 7   | 激活条创建后再写 `lifelineId`            | 写进创建数据（陷阱 11）                                                                                                                                                                         |
| 8   | 绑定写在拖拽事务之外                     | undo 裂项；在 `commitDrag` 的 transact 内（S7）                                                                                                                                                 |
| 9   | 对齐 / 分布只位移参与体                  | 生命线的随行激活条按宿主 delta 同事务位移（§1.2 G-11）                                                                                                                                          |
| 10  | `previewFollow` 只认 `selected$`         | 拖激活条时把其生命线并入「移动宿主集」（§4.1 探针）                                                                                                                                             |
| 11  | 在 `lineService.ts` 里写新逻辑           | 已 397 行；新行为落新协作者，本文件只留一行转发                                                                                                                                                 |
| 12  | 策略缺省时也走新分支                     | `getDrawPolicy()` 返回 undefined 即原路径；单测锁创建数据逐字节相等                                                                                                                             |
| 13  | 事务内读 `vm.getBounds()`                | 微任务合批旧值；`rectOf` 用算术或 `model.toJSON()`                                                                                                                                              |
| 15  | 在 vm 的 diff 观察者里补写派生数据       | 并入触发它的命令事务：微任务相晚于 `stopCapturing` 会裂成独立撤销项，undo·redo 触发同一 diff 还会覆盖恢复出的状态并清空重做栈（specs/flowchart-closeout §24）                                   |
| 16  | 把生命线 / 激活条加进 `ParentIdField`    | 不带字段，归属结构上不可写（S5）                                                                                                                                                                |
| 17  | 贴着 400 行的文件直接加逻辑              | `lineService.ts` 先瘦身到 ≤ 370；`rectEditorService.ts` 的旋转手势已拆出（批次 2，345 行）；`lineVm.ts` 397 / `lineHoverOverlay.ts` 395 / `selectorService.ts` 398 行：再动先下沉纯函数（§1.6） |
| 18  | 消息草稿入撤销栈、落空再删除             | 草稿走非跟踪 origin；落定才以跟踪事务建终线（§4.4）——入栈后取消留空撤销步，慢拖时撤销会复活草稿                                                                                                 |

## 10. 性能

- 锚点求值多一次 `barsOf`：对本生命线的激活条 O(k) 扫描，k 是单条生命线上的条数
  （个位到十几）。一次 `reattachAll` 的总量 = 线数 × k，时序图规模下可忽略。
- `isAxisMessage()` 在 render 时算一次并缓存，拖拽会话每帧只读布尔。
- 轴消息平移每帧只写 `root.position`，零 Yjs 写；松手一次 update。
- `rewirePortsAfterResize` 只扫锚定在被缩放宿主上的线，且 port 不变不写。
- 规模预期：一张时序图 5–20 条生命线、10–40 条消息、约等量的激活条，远低于
  性能基准（docs/16 §7）的 1000 控件。

## 11. 验收

### 11.1 单测（vitest）

| 文件                                               | 覆盖                                                                                                                                                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lifelineGeometry.test.ts`                         | 头框 / 轴派生；`axisAnchorPoint` 钳制；`axisJoinFor`；`axisPortFor`；锚点让位方向 × 条半宽；命中（头 / 轴带 / 轴旁 / 退化）                                                                  |
| `lineAxisMessage.test.ts`                          | `axisMessageKind` 全分支；`shiftedAxisPorts` 钳制与幂等（批次 2）                                                                                                                            |
| `sequenceOps.test.ts`                              | `resolveActivationHost`（容差内 / 外 / 无纵向重叠 / 多宿主取最上）（批次 3）                                                                                                                 |
| `lineAxisAnchor.test.ts`                           | `resolveAnchorPick`：轴宿主与普通件；四类预设的内容；join 归一                                                                                                                               |
| `lineDrawPolicy.test.ts`                           | 策略缺省 → 创建数据与现状逐字节相等（S8）；有策略 → 写显式 port / 预设 / 落定归一 join 切 STRAIGHT / 自消息保留 ELBOWED；草稿不入撤销栈、落空取消后撤销栈不变                                |
| `lineAxisResize.test.ts`                           | 轴加长 / 缩短 / 顶边下移后端点绝对高度不变；落轴外钳 1；port 不变零写入；非轴宿主 no-op                                                                                                      |
| `lineTextSide.test.ts`                             | 缺省锚点 = 路径点（现状）；above / below 偏移方向与距离                                                                                                                                      |
| `selectorDrag.test.ts`（扩）                       | 轴消息纯线选区建会话且 `axis = 'v'`；混有普通线仍建会话、只有轴消息动；纯普通线选区不建；预览只动 y；纵向吸附不出横向命中                                                                    |
| `sequenceService.test.ts`                          | 按种类转发到 `lifeline.handlers`、事件时解析目标种类（批次 1）；激活条创建带 `lifelineId` 且 x 归中；起点非轴不建；只读早退                                                                  |
| `lifelineLabelEditor.test.ts`                      | descriptor 形状；只读早退；点不在头框内拒绝；Enter 提交；空文本保留；写过才 `stopCapturing`；清洗（空白折一 / 截 64 字素）（批次 1）                                                         |
| `labelText.test.ts`                                | 上提后的清洗与截断逐值不变（特征测试，批次 1）                                                                                                                                               |
| `sequenceCascade.test.ts`                          | 复合查找的展开并集去重保序；reconcile / adopt 两者依次调用；其余直通 frame                                                                                                                   |
| `sequenceBinding.test.ts`                          | 拖入绑定并归中、拖出解绑、微移归中、孤儿不改写；真 Y.Doc + 真引擎下与移动同事务一步 undo；键盘微移（真 `nudgeSelected`）← 归中抵消 / 挪出轴段解绑一步 undo 同回 / 挪进轴段绑上（§19.6 补测） |
| `clipboardSequence.test.ts`                        | 同批 `lifelineId` 重映射；批外删键；粘贴收尾落点重绑；容器先入批顺序不受影响                                                                                                                 |
| `alignCommand.test.ts`（扩）                       | 生命线参与对齐时随行激活条同 delta；FRAME 仍被剔除；键盘微移的随行位移与绑定重判经组合根同款 `composeCascadeLookup`、rectOf 全算术、关窗之前（§19.6 补测）                                   |
| `frameService.test.ts`（扩）                       | LIFELINE / ACTIVATION 不被自动归属、不被拖放归属；`createPreset` 合并且缺省不变                                                                                                              |
| `lineAnchorFollow.test.ts`（扩）                   | 拖激活条时消息端点视觉跟随；删激活条后端点让位复位                                                                                                                                           |
| `styleCommands.test.ts`（扩）                      | 自消息（已 ELBOWED、两端同轴）点选折线不触发 `rerouteLine`——重路由只挂在切回折线上（§19.6 补测）                                                                                             |
| `lineHoverMath.test.ts`（扩）                      | 轴消息线身 hover 光标 `ns-resize`；端点 12 屏幕 px 内仍 grab；普通 STRAIGHT 线无光标（现状）                                                                                                 |
| `lifelineVmRender.test.ts`、`activationVm.test.ts` | 渲染分支、主题双态、缩放整形、探针返回值；生命线另测：头框 ∪ 轴带命中、`isRouteObstacle()` 为 false、`constrainResize` 接纯函数（批次 1）                                                    |
| `shapeContrast.test.ts`（扩）                      | 生命线标签 / 激活条边框对各自填充 ≥ 4.5:1（#333333 对 #ffffff）                                                                                                                              |
| `widgetRegistry.test.ts`                           | 十二类型清单；能力位；`TYPES_WHERE` 期望集                                                                                                                                                   |

### 11.2 E2E（`sequence.spec.ts`）

探针 = `__spinthDebug.__debug`。批量路径（粘贴、恢复）后的绑定断言读
`engine.getModelById(id).toJSON()` 文档真值（specs/container-frame §6.6 陷阱 11）。
新增 `e2e/helpers/sequenceE2e.ts`：`createLifeline`、`axisScreenPoint`（轴上高度 →
屏幕坐标）、`drawMessage`、`messageOf`，避免逐例手写手势。

| 用例 | 断言                                                                                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q-1  | 生命线创建：单击默认尺寸按下点居中、工具保持；拖拽画图松手选中并回选择工具；滑移 < 10px 仍按单击                                                                       |
| Q-2  | 标签编辑：再点头框进编辑、Enter 落库；空标签保留；一步 undo；点轴不进编辑                                                                                              |
| Q-3  | 同步消息：从 A 轴按下拖到 B 轴 → STRAIGHT、实心箭头、两端 `startPort` / `endPort` 等于按下高度、两端 y 相差 < 0.5                                                      |
| Q-4  | 返回 / 异步消息预设：`dashed` 与 `endArrow` 落库值；消息标签在线上方（批次 4 追加）                                                                                    |
| Q-5  | 落空取消：松手在空白或非轴宿主 → 模型计数不变；起点不在轴上 → 不建线                                                                                                   |
| Q-6  | 自消息：同轴纵向拖 ≥ 8px → ELBOWED、4 点环、朝按下侧；间距 < 8px → 取消                                                                                                |
| Q-7  | 消息平移：拖线身 +60 → 两端 y 同移、仍水平、一步 undo；↑ ↓ 微移有效、← → 零写入                                                                                        |
| Q-8  | 加长保高度：拖生命线底边手柄 +200 → 其上消息 y 逐值不变（port 被重写）；缩短后钳底                                                                                     |
| Q-9  | 生命线移动：水平拖 → 消息跟随；顶边对齐吸附到相邻生命线（激活条跟随随批次 3 追加）                                                                                     |
| Q-10 | 激活条：轴上创建并绑定；拖离解绑；拖回重绑并归中；删生命线连带删、一步 undo 全回                                                                                       |
| Q-11 | 条边让位：无条时箭头停在轴上；建覆盖该高度的条后端点 x = 轴 ± 5；条加长后另一条消息翻转；消息数据不变                                                                  |
| Q-12 | 片段：预设落库（`fill: 'none'`、标题）；内部空白点击穿透到消息；拖片段不动生命线与激活条                                                                               |
| Q-13 | 不进容器：片段内建生命线与激活条 → 文档无 `parentId`（批次 5：片段内建的原场景，`sequenceFragment.spec.ts`）                                                           |
| Q-14 | 复制粘贴：复制生命线带激活条、`lifelineId` 指向副本；单独粘贴的条落在轴上重绑                                                                                          |
| Q-15 | 流程图回归：两个普通形状间拉线仍落 0.5 中点且无 port；普通直线线身仍不可拖                                                                                             |
| Q-16 | 只读：按 Q 被钳回 cursor、工具钮禁用、不进标签编辑、拖动不写                                                                                                           |
| Q-17 | 项目文件往返 + 导出 PNG；刷新恢复（批次 5：全部时序图件——生命线 head / 激活条 `lifelineId` / 消息端口 / 文字 / 侧别 / 自消息 / 片段 / 分隔线）                         |
| Q-18 | 390px：工具坞第 12 钮可达、三组二级菜单、无横向溢出；快捷键 Q 与种类切换                                                                                               |
| Q-19 | ActionBar「头部样式」切小人 → `head: 'actor'` 落库、一步 undo（批次 4）；轴消息线身 hover 光标 `ns-resize`（端点附近仍 grab）与普通 STRAIGHT 线 hover 无光标（批次 2） |
| Q-20 | 命中口径（批次 1）：点轴旁空白（bbox 内、轴带外）不选中、点轴选中；框选只碰头旁空白不入选、擦过轴带入选                                                                |
| Q-21 | 缩放整形（批次 1）：拖 east 手柄宽度对称、轴 x 不变；拖到 60 以下钳 60；高度钳 120；拖拽中编辑框与图形贴合                                                             |
| Q-22 | 不进容器与避障豁免（批次 1）：容器内建生命线 → 文档无 `parentId`；通用折线穿过生命线 bbox 不绕行                                                                       |
| Q-23 | 刷新恢复与项目文件往返（批次 1：生命线与标签；后续批次追加消息 / 激活条 / 片段）                                                                                       |

批次与用例的对应：批次 1 = Q-1、Q-2、Q-16、Q-18（只验证图元组）、Q-20…Q-23；批次 2 =
Q-3…Q-9、Q-15、Q-19 的悬停光标部分（消息 E2E 放 `sequenceMessage.spec.ts`）；批次 3 =
Q-10、Q-11、Q-13、Q-14、Q-9 的激活条部分；批次 4 = Q-4 标签断言（追加在
`sequenceMessage.spec.ts`）、Q-12 与分隔线（`sequenceFragment.spec.ts`）、Q-19 的 actor 头
与 Q-18 三组（追加在 `sequence.spec.ts`）。批次 5 = Q-17（`sequence.spec.ts`）与 Q-13 的
片段内建原场景（`sequenceFragment.spec.ts`）。

### 11.3 视觉基线

`sequence-sample`——登录时序，进 E2E 夹具（`e2e/helpers/sequenceSampleE2e.ts` 的
`buildSequenceSample`，Q-17 复用同一搭建）。世界坐标：

- 生命线三条：x = 240 / 560 / 880，宽 120，顶 y = 12，高 720（底 732）；「用户」用
  actor 头，「客户端」「服务端」矩形头。轴 x = 300 / 620 / 940。
- 激活条两条（先于消息建）：客户端 y 188…652，服务端 y 188…352——条顶比首条消息高 4：
  端口按 4 位小数还原，消息 y 落在按下高度下方约 0.02px，条顶与消息同高时两端都判不到
  条、条边让位失效。
- 消息六条：用户→客户端「输入账号密码」(y 112)；客户端→服务端「登录请求」(y 192)；
  服务端自消息「校验」（轴右侧按下 y 272 → 松手 332；标签走缺省 `textRatio` 0.5，
  锚在环的上横段上方——自消息锚点按环朝向取外侧，§4.9）；服务端→客户端 返回「令牌」(y 352)；alt 片段内客户端→用户 返回
  「进入首页」(y 480) 与「提示失败」(y 592)。
- 片段：alt，x 160…1040、y 412…652，标题「alt [令牌有效]」；else 分隔线 y 532
  （x 180…1020）。
- 截图前清点断言 `{ lifeline: 3, line: 7, frame: 1, activation: 2 }` 与逐条消息的文档
  真值（端点宿主 / 文字 / `textSide` / 高度）；page 级 clip
  `{ x: 136, y: 44, width: 928, height: 756 }`（页面底 800；底部工具坞顶沿约 826，用例
  断言坞不与截图区相交——specs/linux-visual §14.10 口径）。
- 双平台各 1 张；提交前 `pnpm visual:linux -- --stability` 双跑全等。
- 既有 11 张基线逐字节不变（本批不改工具坞与其他入镜 UI）。

### 11.4 门禁与回归面

`pnpm verify` + `pnpm test:e2e` + `pnpm visual:linux` 全绿；新增文件均 < 400 行。
必跑回归：`mobile.spec`、`a11yLayout.spec`、`textScale.spec`、`a11yKeyboard.spec`、
`a11y.spec`、`toolbarMenu.spec`（工具坞 +1 钮）；
`flowchart.spec`、`lineCreate` / `lineEndpoint` / `lineSelect` / `lineStyle` /
`lineText` / `lineQuickAdd` / `toolbarLine`（连线子系统与 hover 光标）；
`styleResize.spec` / `rotate.spec` / `rotateAnchor.spec` / `alignAnchor.spec` /
`imageResize.spec`（缩放整形探针）；
`container.spec` C-1…C-18
（级联查找换对象）；`clipboard.spec`、`align.spec`、`refline.spec`、
`historyLayer.spec`、`shortcuts.spec`、`debugSurface.spec`、`network.spec`、
`symbol.spec`（锚点单源与标签函数上提）。

### 11.5 手工验收

1. 用时序图工具连点三个位置：三条生命线头部对齐；拖第二条，参考线把它吸到等间距。
2. 从第一条轴的中部拖到第二条轴再拖到第三条轴，连画三条消息：全部水平、箭头停在轴上、
   高度就是按下高度。
3. 双击一条消息输入文字：文字在线上方，线不断。
4. 拖一条消息的线身上下移动、再按上下键：两端一起走，不出生命线两头。
5. 拖第一条生命线的底边把轴加长一截：已有消息纹丝不动。
6. 在第二条轴上按下向下拖出一个激活条；把第一条消息的终点附近也建一个：
   穿过条的消息箭头改停在条边。拖动条的上沿：消息不动。
7. 横向拖第二条生命线到别处：条和消息都跟着走。单独拖条离开轴再拖回：条居中。
8. 从一条轴按下、往下拖 30px 松手：出现向右的小环；从轴左侧按下再做一次：环朝左。
9. 选 alt 在消息区域画一个框：既有内容不动、框内点击仍能选中消息；再点标题带把标题
   改成「alt [已注册]」；用分隔线在框内画一条横线。
10. 0.2x 与 4x 缩放下都能点中轴选中生命线；390px 下工具坞能滚到时序图并打开二级菜单。

## 12. 实施分批

2026-11-26 人类拍板分批实施：每批是一轮审查的单位——批末同步该批事实到 docs、
跑全量 `pnpm test:e2e`、确认 HEAD 的 CI `gate`；下一批开工前再规划。每批若干提交
（`feat:` / `refactor:` / `test:` / `docs:` 前缀 + 中文描述），每笔可单独回退。推送时
pre-push 钩子跑完整 `pnpm verify`，所以**每笔提交都必须自洽全绿**——编译锁相关的
改动不能拆到两笔里。

| 批次 | 内容                                                                                                                                                         | 出口（断言）                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 1    | 地基 + 生命线：三笔零行为重构 → 生命线几何 → 缩放整形探针 → LIFELINE 控件 → 标签编辑 → SequenceService 与装配 → 工具坞入口与快捷键 Q → E2E → 视觉基线 → docs | Q-1、Q-2、Q-16、Q-18（图元组）、Q-20…Q-23 绿；`lineService.ts` ≤ 370 行；连线行为逐字节不变 |
| 2    | 轴锚定 + 消息：落点策略、拉线策略、三类消息、quick-add 资格、轴消息平移、加长保高度、自消息、轴消息悬停光标；旋转手势拆出 `rectEditorService`                | Q-3…Q-9、Q-15、Q-19 悬停光标部分绿                                                          |
| 3    | 激活条：控件、绑定、复合查找、剪贴板、对齐随行                                                                                                               | Q-10、Q-11、Q-13、Q-14 绿                                                                   |
| 4    | 组合片段（FRAME 预设 + 分隔线）+ 打磨：线上文字侧别、actor 头、ActionBar                                                                                     | Q-4 标签断言、Q-12、Q-19 actor 头部分绿                                                     |
| 5    | `sequence-sample` 视觉基线双平台、生命线选中蒙层（头区 ∪ 轴带）、Q-17 与 Q-13 原场景 → 最终 docs 与 roadmap §4.5                                             | `verify` / `test:e2e` / `visual:linux` 全绿                                                 |

各批的细化在各自规划时确定（实施记录见 §19）。工具坞入镜内容变化的批次都要更新视觉
基线（强制重生成，§11.3）。

## 13. 文档同步清单

| 文档      | 改什么                                                                                                                                   |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| docs/04   | §3 注册表示例补 SYMBOL / FRAME / LIFELINE / ACTIVATION；§4 能力位表加两行；§8 控件清单加两行并补时序图件小节                             |
| docs/08   | §3 轴锚定与按下点端口；「线不可整体拖动」补轴消息例外；§6 线上文字侧别；§7 自消息；§9 挂账更新；§10.2 hover 光标补轴消息线身             |
| docs/05   | §4.4 线例外补充「轴消息可沿轴平移，键盘纵向微移有效」；缩放松手钩子带起始矩形；§2 选区视觉补选中轮廓探针 `getSelectionOutline`（批次 5） |
| docs/06   | §2 参照物清单改为「由能力位派生」并列全当前类型                                                                                          |
| docs/03   | §7 `CursorMode` 联合补齐到当前全部取值                                                                                                   |
| docs/02   | 容器归属不变量补一句：时序图件不带 `parentId`；激活条绑定的读侧降级                                                                      |
| docs/09   | 快捷键表增 Q                                                                                                                             |
| docs/12   | 工具坞增「时序图」                                                                                                                       |
| docs/13   | §4.5 状态随各批更新；§4.0 底座表登记「轴锚定」在 4.5 首发；批次 5 补「选中轮廓探针」一行                                                 |
| docs/15   | 单测 / E2E 计数与用例清单；基线张数                                                                                                      |
| AGENTS.md | 「当前状态」补 4.5 各批落地情况（该文件改动需人类确认）                                                                                  |

原则：docs 只写当前事实；每批落地后同步该批事实；过程与决策留在本文件。

## 14. 风险与回滚

| 风险                                         | 影响                       | 缓解 / 回滚                                                                                                                           |
| -------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 连线子系统回归                               | 流程图连线行为漂移         | 全部增量以轴宿主为门；S8 单测锁创建数据；连线 7 个 spec 必跑                                                                          |
| 级联查找换对象影响容器                       | 拖拽 / 删除 / 复制带子异常 | 复合查找只做并集与依次调用；`container.spec` C-1…C-18 必跑                                                                            |
| 端口精度或让位方向写错                       | 消息高度跳变、箭头悬空     | `lineAxisAnchor` / `lineAxisResize` 纯函数单测逐值锁；Q-3、Q-8                                                                        |
| 片段在最上层压住图                           | 边框与标题叠在消息上       | 无填充 + 命中只在带与环；「片段自动置底」列挂账                                                                                       |
| 工具坞第 12 钮挤爆窄屏                       | 390px 布局                 | 既有内滚口径；`mobile.spec` / `a11yLayout.spec` 必跑                                                                                  |
| 行数铁律                                     | 审查返工                   | 前置重构先腾行数；`selectorService.ts` 零改动；新文件各 < 300 行；`rectEditorService.ts` 先拆旋转手势、`lineHoverOverlay.ts` 只加实参 |
| 存量行数债                                   | `types/widget.ts` 继续变长 | 本批 +约 50 行；拆分另立重构，不混入本批                                                                                              |
| 激活条与消息语义不一致（用户预期条带动消息） | 体感                       | 已拍板「消息只认轴」（§15 第 3 条）；调整条只重路由箭头让位，消息数据不动；两种口径实现成本相近，改口径时只换锚点来源                 |

回滚：LIFELINE / ACTIVATION 是新增类型，删注册项即回退，已存文档中的两类进隔离区、
数据不损坏；`textSide` 与显式 port 是 optional 字段，老客户端按未知键保留。

## 15. 拍板记录

2026-11-26，人类拍板：以下十项**全部按推荐方案**定稿。正文即定稿口径；本节保留
每项的取舍理由与未取的替代，供实施与后续审查对照。

| #   | 事项                        | 结论                                                                                 | 未取的替代及其问题                                             |
| --- | --------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 1   | 消息交互缺口的范围（D3–D6） | 五项全做                                                                             | 只做创建：消息画出来就改不了时间位置，加长生命线还会把消息推走 |
| 2   | 激活条形态（D7）            | 独立控件 + `lifelineId` 绑定                                                         | 纯 SHAPE 窄矩形预设：不随生命线、会被片段收养                  |
| 3   | 消息附着口径（D8）          | 消息只认轴，激活条只影响箭头让位                                                     | 消息直接锚到激活条边：实现更省，但调整条会拖走消息端点         |
| 4   | 删生命线与激活条            | 连带删除（FRAME 连子删先例，一步 undo 可回）；消息维持「解绑不删」                   | 不连带：留下孤儿条，与容器连子删的口径不一致                   |
| 5   | 组合片段（D9）              | `FRAME` 预设。接受两个局限：标题带是整宽矩形而非五角标签页；嵌套片段只做视觉嵌套     | 专用五角标签页控件：收益低于成本                               |
| 6   | 线上文字侧别（D10）         | 本批做（批次 4）。它是 4.6 类图、4.7 的连线标签同样需要的底座                        | 延后：消息标签只能骑线镂空                                     |
| 7   | actor 头                    | 本批做（批次 4）。只在「登录时序」样本里用到一次                                     | 延后：样本的「用户」只能用 box 头，不影响完成标志              |
| 8   | 模板（D12）                 | 不做。需要先有「插入示例」这项通用能力，不应为 4.5 单独造                            | 为 4.5 单独造插入示例机制                                      |
| 9   | 工具入口与快捷键（D11）     | Q、工具坞第 12 钮、主题色沿用 shape 槽位。Q 是空闲字母里唯一能让人联想到 sequence 的 | 其他字母：联想度不如 Q                                         |
| 10  | 范围外清单（§0.3）          | 照单确认，没有必须进本批的项                                                         | —                                                              |

## 16. 设计自审（铁律对账）

| 铁律                                           | 本设计的落点                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 文档即规格                                     | §13 同步清单；每批落地后同步该批事实（§12）                                                                                                |
| 接口先行                                       | §2 schema、§4.1 探针、§9.4 签名均先于实现                                                                                                  |
| 数据流：禁绕过 Yjs 改 VM / PIXI                | 拖拽期只写 `root.position`；松手一次 update；绑定写只在事务内（S7）                                                                        |
| 显式依赖                                       | VM 的只读查询经构造注入 + Token 晚绑定；服务字段走组合根；无全局单例                                                                       |
| 单文件单职责 < 400 行                          | 新文件各 < 300 行；`lineService.ts` 先瘦身再接；`selectorService.ts` 零改动；`rectEditorService.ts` 先拆旋转手势再改签名                   |
| 测试护栏                                       | §11.1 二十组单测 + §11.2 二十三例 E2E + 视觉基线 + 必跑回归面                                                                              |
| 新增控件 = 三件套                              | LIFELINE / ACTIVATION 各三件套 + 注册；不改 dataEngine / vmEngine                                                                          |
| 单机优先                                       | 零服务端、零网络；种类记忆是会话态                                                                                                         |
| 渲染同步六条                                   | 平移预览绝对定位（规则 1）；会话标记 `DragState.axis` 由 Service 持有（规则 3）；松手用最后一帧 dy（规则 5）；宿主差异走 VM 探针（规则 6） |
| 公共 API 收口                                  | 无新公开成员；三个内部成员（`sequence`、`lifeline`、`cascade`）经分类编译锁；`CursorMode` additive                                         |
| 新控件接入只读 / 持久化 / 导出 / 剪贴板 / 撤销 | §7.3、§2.6、§9.1、§5.4、S7                                                                                                                 |

## 17. 实施手册（给实施 agent）

1. **先读**：docs/08、docs/05 §4、docs/14、specs/container-frame §4.2 与 §6.6、
   specs/flowchart-closeout §7。
2. **顺序即依赖**：§9.2 的 #1–#3 是零行为重构（批次 1），各自单独提交并跑全量单测
   后再往下；#21 的旋转手势拆出同款（批次 2，零行为、单独提交，先于签名改动）。
   零行为重构的护栏是重构前后都绿的特征测试，不是先红后绿。
3. **每一项先落一条会红的测试**：纯函数先写单测；编排 bug 的护栏先在旧实现上跑红。
4. **门禁**：提交后立即推送，pre-push 钩子跑完整 `pnpm verify`（约 3 分钟，期间不要
   改工作区）；不要 `--no-verify`。改交互的批补跑 §11.4 的回归面。
5. **遇到歧义**：在 §19 记一行「原文 → 实际做法 → 理由」，并找设计者确认；不要自行
   扩大范围。
6. **不要碰**：`selectorService.ts`、`lineRoute.ts`、`lineRouteSelfLoop.ts`、
   `FrameService` 的归属方法。发现必须改时先停下确认。
7. **E2E 写法**：坐标从探针世界坐标反推屏幕坐标（加画布偏移与顶栏 44px），不手写
   屏幕数字；批量路径后的断言读文档真值。既有 helper `createTwoRects` 实际只建出
   一个矩形（拖拽画图后工具回选择模式，specs/flowchart-closeout §24）——需要两端
   锚定的线时自己建矩形，在边内侧按下 / 松手。
8. **基线**：改工具坞后删 `theme-*-darwin.png` 强制重生成（2% 容差会吞掉少一个
   按钮的漂移）；提交前跑 `--stability`。

## 18. 审查清单（设计者复核时逐条核对）

- [x] 轴宿主判定没有落到 type 分支：连线、selector、rectEditor 的改动里没有
      `=== 'LIFELINE'` / `=== 'ACTIVATION'`（批次 2 全量 grep：唯一命中是组合根 `onActivate`
      的标签编辑分支，属批次 1 既有接线）。
- [x] 策略缺省路径的创建数据与现状逐字节相等（`lineDrawPolicy.test`：普通件上 `engine.add`
      直调、不包事务、无 `startPort` 键；`lineEndpointDragAxis.test`：普通形状端口仍是两位小数）。
- [x] 自消息草稿是 ELBOWED；没有依赖 `rerouteLine`（`lineMessageDraft.settle` 只走
      `routeSelfLoop` 与落定重排）。
- [x] 轴宿主端口 4 位小数；普通件端口仍是 2 位（`lineAxisAnchor.test`、`lineEndpointDragAxis.test`、
      E2E Q-3 的端口还原高度）。
- [x] 绑定写与移动同事务；粘贴收尾另起事务；undo / redo 不重判。（批次 3：`sequenceBinding.test`
      真 Yjs + 真引擎——拖入 / 拖出 / 微移 / 多宿主与位移同一事务、一步 undo 位置与绑定一起回；
      粘贴收尾的重绑在第二个事务里；删条后 undo 复活绑定仍在、redo 可用。E2E Q-10 / Q-14。）
- [x] 对齐 / 分布带上了随行激活条；FRAME 仍被剔除。（批次 3：`alignCommand.test`——随行条按宿主
      delta 同事务位移、rectOf 全算术；既有「容器剔除参与集」用例不改一字全绿。补上了 spec G-11。）
- [x] 加长保高度在缩放同一撤销项内，且 port 不变时零写入（E2E Q-8：加长后一步 undo 同时
      回到旧高度与旧端口、重做一起回来；顶边拖回后端口回到原值；`rewiredPorts` 纯函数零写入分支）。
- [x] `lineService.ts`、`selectorService.ts`、`boardActionBar.ts`、`rectEditorService.ts`、
      `lineHoverOverlay.ts` 都 < 400 行；旋转手势拆出后既有 rotate 单测全绿（批次 2 实测：
      379 / 398 / 382 / 347 / 395）。
- [x] 新增文件全部 < 400 行（最大 lifelineGeometry 194）；`types/widget.ts` 的增量只含 schema 与注册项。
- [x] 批次 2 起：`rectEditorService.ts` 已到 399 行，动它之前先拆旋转手势（§1.6）
      ——已拆到 `rectEditorRotate.ts`（零行为，特征测试 23 例不改一字全绿）。
- [x] 批次 4 两项（线上文字侧别、actor 头）都在；Q-4 标签断言、Q-12 与 Q-19 actor 头部分绿。
      （`sequenceFragment.spec` 5 例 + `sequenceMessage.spec` +2 例 + `sequence.spec` +1 例与 Q-18
      扩三组；五处关键门控做过变异验证——freeEnds 落定分支 / 模式订阅清预设 / createPreset
      合并 / onHeadChanged / 法向翻转；`sequenceHeadChange.test` 真 Yjs + 真引擎 + 真 VM +
      真 LineAnchorFollow：消息高度不变、端口重写、带内钳到新轴顶、一步 undo 同回。）
- [x] 批次 4：`lineVm.ts` 396 / `boardActionBar.ts` 340 / `lineDrawSession.ts` 375 /
      `lineHoverOverlay.ts` 395 / `selectorService.ts` 398，新增文件最大 `sequenceService.ts`
      272；`selectorService.ts` / `lineRoute.ts` / `lineRouteSelfLoop.ts` / `FrameService` 的归属
      方法零改动；公开面 71 不变。
- [x] 批次 5：选中蒙层按探针分发——选择器改动里没有新增 type 分支（`getSelectionOutline` /
      `lifelineSelectionOutline` / `SelectionVm.showOutline`；`syncSelectionFrame` 里既有的 LINE
      检查是存量）；新用例在旧实现上 6 + 8 例红，变异（关掉探针分支）2 例转红；
      `selectorService.ts` 398 行零改动，`rectEditorService` / `rectEditorVm` 零改动；激活条
      渲染落点有像素级用例（`activationVm.test`，旧实现红）；`sequence-sample` 双平台基线，
      `--stability` 12 张逐字节全等，其余 11 张 linux 基线容器内重生成后逐字节相同；
      Q-17 / Q-13 原场景绿（Q-17 的变异 = 装载路径对激活条写一次 → 刷新后快照不等，转红）。
- [x] 批次 2：轴宿主判定没有 type 分支（`getAxisAnchor` / `isAxisMessage` 探针）；消息草稿不入撤销栈——
      落空取消后撤销栈不变、慢拖后撤销不复活草稿（单测用真 Yjs + UndoManager 取 captureTimeout 0；
      E2E Q-5 把栈规整成一步后验一次撤销恰好清空）；`canQuickAdd` 是 quick-add 与四向连接点的唯一资格判定；
      `lineService.ts` / `lineHoverOverlay.ts` / `lineVm.ts` / `lineDrawSession.ts` 都 < 400 行
      （379 / 395 / 397 / 371）。
- [x] 批次 1：生命线没有覆写 `getAnchorPoint`（轴锚定在批次 2；lifelineVmRender 有钉住现状的用例，批次 2 先改红）；`LifelineService.initialize()` 抛错有单测；缩放整形经 `constrainResize` 探针、θ ≠ 0 不调用，Q-21 的编辑框与图形贴合。
- [x] 既有 11 张视觉基线逐字节不变（工具坞入镜的除外）——仅 theme 双态 × darwin/linux 4 张重生成，其余 9 张 linux 基线容器内重生成后逐字节相同。
- [x] 公开面 71 成员不变；`BoardInternalMember` 的新增项（`sequence`、`lifeline`）分类正确（分类编译锁与 debugSurface 全绿）。
- [x] docs/04、08、05、06 与实现一致（批次 1 范围）；docs/13 §4.5 状态已改写。
- [x] 批次 3：宿主 / 纵轴判定没有落到 selector、rectEditor、连线的 type 分支（`anchorFollowHosts` /
      `resizeAxis` / `isConnectionTarget` 探针；全量 grep 的命中只有剪贴板的 `lifelineId` 重映射
      分支与入批序——前者是 LINE 端点同款的数据分支——和 `frameService.reconcileOne` 的排除行）；
      Q-10、Q-11、Q-13、Q-14 与 Q-9 激活条部分绿；拖拽松手探针、绑定判定、剪贴板重映射、
      随行展开、创建后重路由五处变异后对应用例转红（容器排除的变异在 E2E 层不可见——
      schema 不带 `parentId` 是结构性防线，由 `frameOps.test` / `frameService.test` 锁定）；
      `lineService.ts` / `selectorService.ts` / `lineVm.ts` / `lineHoverOverlay.ts` 零改动；
      本批动过的文件最大 `lineAnchorFollow.ts` 373、`rectEditorService.ts` 372，新增文件最大
      `sequenceService.ts` 220；公开面 71 不变，`cascade` 归内部成员。

## 19. 实施记录（实施 agent 填写）

### 19.1 批次 1：地基 + 生命线

**开工前的订正（2026-11-26，规划阶段读码发现；正文已同步改写）**

| 原文                                              | 实际做法                                                       | 理由                                                                                                                           |
| ------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| §3.1、§9.2 #3：标签函数上提 `common/labelText.ts` | 落到 `platform/textEngine/labelText.ts`                        | `common/README.md` 约定 common 不依赖 platform / widgets；截断依赖文字测量                                                     |
| §9.2 #30：`onActivate` 分支在 `boardCommands.ts`  | 在 `boardAssemblyInteraction.ts`                               | 该回调的组合根接线在那里；`boardCommands.ts` 只有 `setDefaultToolOption` 分支                                                  |
| §8.1：store 增 `sequenceKind` 镜像                | 走工具参数通道，Toolbar 读 `defaultToolOptions`                | `treeKind` 是从 `cursorMode$` 派生的，带不了工具参数；符号按钮已有同款通道                                                     |
| §9.3、§9.5：`sequence` / `sequenceService` 混用   | 统一为 `sequence`、`lifeline`                                  | `BoardInternalMember` 编译锁按字段名                                                                                           |
| §7.1、§9.2 #2：工厂放 `lineQuickAddHost.ts`       | 另起 `lineCollaborators.ts`                                    | 该文件现只放 quick-add 的宿主适配器；三个协作者的构造是另一职责                                                                |
| §3.2、§4.2、§4.8：轴锚定属 P0                     | 整体归批次 2；`IAxisAnchor` 类型与 `LINE_END_GAP` 上提一并后移 | 人类拍板：第一批里生命线对既有连线工具是普通矩形控件，连接点与落点一致；轴锚定必须连同悬停反馈、quick-add 资格一起改连线子系统 |
| §3.5：生命线在 VM 的预览 / 落库方法里整形         | 经 `constrainResize` 探针整形                                  | 人类拍板：VM 层整形时编辑框按未整形的矩形画，宽度对称与触到下限时框与图形不贴合                                                |

**实施中的订正与发现**

| 原文 / 预期                                                     | 实际做法                                                                                                                   | 理由 / 证据                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §3.5：`constrainResize(start, next)` 两入参，整形函数按宽度对称 | 探针签名带手柄方向 `(start, next, dir)`；整形按 `dir` 读「被拖边」，宽度 = 2 × \|被拖边 − 轴 x\|                           | 曾实现为「整形包住吸附」（先整形 → 吸附 → 再整形），单测证明被拖边落不到命中线上（232.5 ≠ 240：边式吸附的宽度相对固定对边算，再居中就偏）；把 `next.width` 当宽会让 east 手柄只以半速跟手。单道末位整形 + 保持被拖边 = 手柄跟手、命中线如实 |
| `HandleDir` 只在 `platform/rectEditor/resizeMath.ts`            | 联合上提为 `types/base.ts` 的 `ResizeDir`，`HandleDir` 成其别名                                                            | 探针契约在 types 层声明，入参类型不能反向依赖 platform                                                                                                                                                                                      |
| §3.7：plain 内核照搬 FRAME 标题编辑器                           | `IPlainEditorStyle` 增可选 `textAlign`（缺省 left），内核一行应用；生命线声明 `center`                                     | 画布标签居中、textarea 缺省靠左——不补则编辑时靠左、提交后跳到居中。既有调用方（FRAME / 脑图）不传，行为不变                                                                                                                                 |
| §3.6：`head: 'actor'` 本批不画                                  | 数据字段已落；`actor` 按头区 72 的加高头框渲染，标签落在小人下方的标签带                                                   | 几何先定（`lifelineHeadHeight` / `lifelineLabelRect` 已含 actor 分支），批次 4 只补绘制与切换入口                                                                                                                                           |
| Q-22 连线从两端形状「中心」拉                                   | 按下 / 松开点偏到朝向对方的边附近（边内 5px）；加「实体墙」对照（同尺寸实心形状 → 线绕行并入障碍集合）                     | 压在矩形正中心时最近边判定落到 top、线走顶边绕行——存量口径（符号控件批已记），与本批无关；对照使「穿过」成为判别式断言                                                                                                                      |
| §11.3：`--stability` 双跑全等                                   | 首轮双跑 `theme-dark-linux.png` 一轮不一致（53 像素、每通道 ±1，集中在工具坞首钮图标描边）；复跑 11 张全等且与落盘基线一致 | 6 次生成出现 1 次，疑为暗色下截图与 `dock-in` 入场动画收尾重栅格化的时序竞争，根因未定位。挂账：visual.spec 暗色快照前显式等 `document.getAnimations()` 完成，再复验多轮                                                                    |
| 既有用例 `container.spec` C-15                                  | 未改                                                                                                                       | 缩放回归中失败 1 次（粘贴后拖拽并入同一撤销项，Expected 6 Received 4）；在本批改动前的 HEAD 上同样复现，属既有抖动，不在本批范围                                                                                                            |
| 选中反馈                                                        | 未改，记入打磨批                                                                                                           | 通用选区框按整 bbox 蒙层，生命线轴旁空白也被高亮；头框 + 轴的专属选区视觉留批次 4                                                                                                                                                           |

**提交**

| #   | 提交      | 内容                                              | 实测                                                                                                    |
| --- | --------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 0   | `39801ba` | docs(spec)：改分批实施 + 七处订正                 | —                                                                                                       |
| 1   | `9110885` | refactor：拖拽创建基类处理器提为 `handlers`       | dragCreateBase +1（先红）                                                                               |
| 2   | `7bc2017` | refactor：连线服务瘦身 397 → 368                  | lineServiceWiring +2（特征）；连线 E2E 66 例绿                                                          |
| 3   | `6bb14aa` | refactor：单行标签清洗与截断上提 `labelText`      | labelText 9（特征）；相关 E2E 23 例绿                                                                   |
| 4   | `1a6343a` | feat：生命线几何纯函数                            | lifelineGeometry 24                                                                                     |
| 5   | `941b0f8` | feat：缩放整形探针                                | resizeMath +6 / rectEditor +2（先红）；缩放 E2E 64 绿；3 处变异各自转红                                 |
| 5b  | `1ead1b0` | fix：生命线整形改按被拖边到轴的距离               | lifelineGeometry 27（先红）                                                                             |
| 6   | `9237274` | feat：LIFELINE 控件（schema / Model / VM / 注册） | lifelineVmRender 16、注册表与容器拒绝等 +6（先红）；冒烟 / 项目文件 / 容器 E2E 31 绿；2 处变异转红      |
| 7   | `799754b` | feat：标签编辑协作者 + plain 内核 `textAlign`     | lifelineLabelEditor 12、plainTextKernel +1（先红）                                                      |
| 8   | `ff2720c` | feat：生命线服务、SequenceService 与装配          | sequenceService 9、boardSdkDispose +1、announcement +1（先红）；浏览器探针走通创建 / 命中 / 编辑 / undo |
| 9   | `8a3499b` | feat：工具坞「时序图 (Q)」入口与快捷键            | toolbarSequence 5、shortcuts +1（先红）；工具坞 E2E 回归 68 绿                                          |
| 10  | `78eaec5` | test：时序图 E2E（批次 1）                        | sequence.spec 8 例；3 处变异（避障豁免 / 整形 / 激活入口）各自转红                                      |
| 11  | `1e0804e` | test：视觉基线随工具坞第 12 钮更新                | theme 双态 × darwin/linux 4 张；linux `--stability` 复跑 11 张全等                                      |
| 12  | 本笔      | docs：文档同步                                    | 见 docs/15                                                                                              |

### 19.2 批次 2：轴锚定 + 消息

**开工前的拍板与订正（2026-11-27；正文已同步改写）**

| 原文 / 事项                                                                                                       | 结论 / 实际做法                                                                                                    | 理由                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| §4.4：按下即建草稿入栈、落空删除（人类拍板）                                                                      | 草稿事务走非跟踪 origin；落定才以跟踪事务建终线                                                                    | 入栈后取消留空撤销步；慢拖（> 0.5 秒）时创建与删除落在不同撤销项，撤销会复活已取消的草稿 |
| §4.5 正文与 §11.1 测试标题不一致（人类拍板）                                                                      | 线选区有轴消息即建会话，只动轴消息                                                                                 | 按 §4.5 正文「没有可平移件才不建」                                                       |
| 悬停光标原定批次 4（人类拍板）                                                                                    | 提前到批次 2                                                                                                       | 拖线身落地却没有悬停提示，用户不知道线身能拖                                             |
| §3.2 / §4.2 / §9.2 #4、#17：轴上几何放 `lifelineGeometry`、`LINE_END_GAP` 上提 common、轴消息判定放 `sequenceOps` | 轴上几何 / 策略 / 轴消息判定都放 `widgets/line/`（`lineAxisAnchor.ts`、`lineAxisMessage.ts`）；`LINE_END_GAP` 不动 | 连线层不能反向依赖 sequence；常量只有连线层用                                            |
| §4.1 / §9.4：`constrainResize(start, next)`；`IRectEditorService`                                                 | 实为 `(start, next, dir)`；钩子是 `RectEditorService` 的公开字段                                                   | 批次 1 已定的事实                                                                        |
| §4.8 quick-add 资格                                                                                               | `hitWidget` 容差环对轴宿主按到轴段的距离算                                                                         | 包围盒 120 宽，贴包围盒外沿按下离轴 50 多 px                                             |
| Q-9 含激活条                                                                                                      | 本批只验消息跟随与顶边对齐                                                                                         | 激活条属批次 3                                                                           |
| E2E 写在 `sequence.spec.ts`                                                                                       | 消息 E2E 另起 `sequenceMessage.spec.ts`                                                                            | 批次 1 的文件已 500 行                                                                   |

**实施偏差（相对本 spec 正文；正文已同步改写，这里记原因）**

| 事项                                           | 实际做法                                                                                                       | 原因                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| §9.4：`ISequenceLookup` 放 `types/services.ts` | 放 `types/base.ts`（与轴锚定探针同域）                                                                         | 加进去 `services.ts` 到 402 行，超 400 行铁律                       |
| §9.2 #14：策略接入都写在 `lineDrawSession.ts`  | 消息路径（终点求解 / 草稿路由 / 落定）拆到新文件 `widgets/line/lineMessageDraft.ts`                            | 都写在一处到 478 行；拆后 371 + 150 行                              |
| §4.3：`ILineDrawPolicy.style` 含 `textSide`    | 类型只含 `lineType / startArrow / endArrow / dashed`                                                           | `LineSchema.textSide` 属批次 4，schema 尚无该字段                   |
| §10 Q-5：`canUndo` 不变                        | E2E 不断言按钮初值：`engineAdd` 搭建本身可撤销，先把栈全部撤销再重做规整成一步，再验取消后一次撤销恰好清空画板 | 搭建步骤的撤销步数取决于捕获窗口，直接断言「按钮禁用」不成立        |
| §11.1：单测模拟「拖动超过捕获窗口」            | 测试里的 `Y.UndoManager` 取 `captureTimeout: 0`（每个被跟踪的事务各成一步）而不是 fake timers 推进             | vitest fake timers 推进不了 yjs 读的时钟（`lastChange` 走真实时间） |
| 草稿 origin 常量                               | `LINE_DRAFT_ORIGIN = 'sequence-draft'`（`lineMessageDraft.ts`）                                                | 值不变；常量随消息路径搬家                                          |

**提交**（每笔 pre-push `pnpm verify` 全绿后推送）

| #   | 提交                  | 内容                                                                                        | 实测                                                                                                                           |
| --- | --------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 0   | `b8ed4bd`             | docs(spec)：开工前订正（三项拍板 + 七处与代码不符）                                         | —                                                                                                                              |
| 1   | `285afb1`             | refactor：旋转手势拆出 `rectEditorRotate.ts`（399 → 345 行，零行为）                        | `rectEditor.test` 23 例不改一字全绿；styleResize / rotateAnchor / alignAnchor / imageResize E2E 13/13                          |
| 2   | `a7fb425`             | feat：轴锚定探针与几何（`IAxisAnchor` / 四探针 / `lineAxisAnchor.ts` / `ISequenceLookup`）  | +16 单测（lineAxisAnchor 10 / lifelineVmRender +3 / lifelineGeometry +1 / sequenceService +2）                                 |
| 3   | `b5a8c77`             | feat：quick-add 资格单源与轴点悬停反馈（`canQuickAdd`、轴段容差环、轴上单点）               | +16 单测（lineAxisHover）；连线全量回归 E2E 107/107                                                                            |
| 4   | `66b1d8b`             | feat：缩放松手钩子带起始矩形——加长保高度（`rewirePortsAfterResize`）                        | +12 单测（lineAxisResize）                                                                                                     |
| 5   | `f9380f7`             | feat：轴消息判定与平移（`lineAxisMessage.ts`、线选区纵向会话、纵向吸附、悬停光标）          | +25 单测（lineAxisMessage 9 / lineVmAxisMessage 9 / selectorDrag +4 / lineHoverMath +2 / refLineService +1）                   |
| 6   | `0836bc1`             | feat：消息拉线策略（`ILineDrawPolicy` + 三预设、草稿不入撤销栈、自消息、join 归一）         | +18 单测（lineDrawPolicy 15 / lineEndpointDragAxis 3）；变异验证：草稿入栈 → 7 例转红、去掉起点门控 → 1 例、不归一 join → 2 例 |
| 7   | `01b5c73`             | feat：时序图工具「消息」三种图元（二级菜单动态组、三个图标、SequenceService 转发）          | +2 单测（sequenceService）+ react +2（toolbarSequence）；工具坞 / UI 回归 E2E 85 通过 + 2 跳过                                 |
| 8   | `fe00e1e` + `66193a0` | test：时序图消息 E2E（`sequenceMessage.spec.ts` 10 例；Q-8 补「端口重写与缩放同一撤销项」） | 变异验证五处：无轴 / 不重写端口 / 线身不可拖 / 不注入策略 / 草稿入栈——对应用例各转红，还原后全绿                               |
| 9   | 见 git                | docs：文档同步（docs/00 / 03 / 04 / 05 / 06 / 08 / 12 / 13 / 15、本 spec、AGENTS.md）       | 全量 E2E 见下方「批次收尾实测」                                                                                                |

**批次收尾实测**：全量 E2E 主配置 353 例（351 通过 + 2 跳过，含 darwin `@visual` 10 例基线
未变）+ pwa 7 例，0 failed；单测 1715（core 1589 + react 88 + app 38）。CI gate 与
linux 视觉以 `main` 的 required check `gate` 与 dispatch 的 ci 为准。挂账（已报人类）：

- `lineVm.ts` 397、`lineHoverOverlay.ts` 395、`selectorService.ts` 398 行——批次 3 再动先下沉纯函数。
- `packages/react/src/components/Icon.tsx` 510 行（批次 2 前已 481 行，图标注册表），无自动行数门禁。
- 批次 2 做完后消息的线上文字仍骑线镂空（文字侧别属批次 4，届时只对新建消息生效）。
- 通用连线工具在生命线上的行为随轴锚定改变：按下按指针侧选边并写 4 位小数端口（spec §4.2 的既定设计，用户可见）。

### 19.3 批次 3：激活条

**开工前的订正（2026-11-28；正文已同步改写）**

| 原文 / 事项                                                     | 实际做法                                                                                    | 理由                                                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| §3.5 / S6：激活条整形写在 `commitResize` / `applyResizePreview` | 走 `constrainResize` 探针（纯函数 `constrainActivationResize`）                             | 批次 1 已定：预览 / 编辑框 / 选区框 / 落库同源，VM 不各自整形                         |
| §9.4：`IActivationLookup` 在 `types/services.ts`                | `types/base.ts`（与 `ISequenceLookup` 同域）                                                | `services.ts` 已 390 行                                                               |
| §7.1 / §9.2 #28：手势「SequenceService 自实现」                 | 协作者 `activationService.ts`（`DragCreateServiceBase` 子类），`SequenceService` 持有并转发 | 单文件单职责；复用滑移阈值 / 取消复位 / 工具切换                                      |
| §9.2 #27：批次列 `1 / 4`                                        | `1 / 3 / 4`                                                                                 | ACTIVATION 的归属排除是本批                                                           |
| §7.1 未写：按下点距轴底不足 16                                  | 单击与拖拽都不建                                                                            | 「钳 ≥ 16」与「底不出轴底」不可同时满足                                               |
| §7.1 未写：创建是否量化网格                                     | 不量化                                                                                      | 恒宽条的网格量化无意义                                                                |
| §3.5 未写：缩放吸附                                             | 只沿纵轴（新增探针 `resizeAxis()`）                                                         | 条的东西沿距生命线中心参考线恰一个 `LINE_END_GAP`，横向参与吸附会常亮竖参考线却吸不上 |

**实施偏差与实施发现（相对本 spec 正文；正文已同步改写，这里记原因）**

| 事项                                                        | 实际做法                                                                                                                   | 原因                                                                                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §5.1「否则不绑定」、§5.4「批外 → 删键」                     | 拖放 / 微移解绑写 `update({ lifelineId: undefined })`；只有粘贴的快照对象上是真删键                                        | 本仓库的 Yjs（13.6.33）对 `set(key, undefined)` 不删键、键以 undefined 值留存——取消编组写 `groupId: undefined`、脱离容器写 `parentId: undefined` 同款，读取按值判 |
| §5.3「`reconcileActivations` 只在事务内调」的宿主轴来源     | 轴 = `lifelineAxis(rectOf(宿主 id), 模型 head)`，不读生命线 vm                                                             | 生命线与它的条同选同拖时 vm 几何是拖拽前的旧值（条会被误判解绑）；粘贴收尾时新生命线 vm 还没渲染                                                                  |
| §4.1 / §9.4 `anchorFollowHosts` 的读取来源                  | 探针读模型（`yData.get('lifelineId')`），不读 `vm.state`；`barsOf` / `expandActivations` 都经它取绑定                      | state 是微任务合批的投影：拖入绑定的事务刚写完，`onDragCommitted` 立刻问探针，读状态会漏掉刚绑上的宿主                                                            |
| §5.5 删条后的端点让位复位                                   | 零新代码：复用连线既有的 `onModelRemoved$ → unbindFrom → respreadLines`（vmEngine 先订阅，条 vm 已销毁时 `barsOf` 不含它） | 每条变更路径都在自己的命令事务 / 捕获窗内急切重路由后，undo·redo 还原后的重算恒等、零写入（不清重做栈）；E2E Q-11 验 redo 可用                                    |
| §3.5「四角与左右边手柄外观照常」                            | 左右两条边热区对 `resizeAxis` 件隐藏（热区不渲染像素，外观不变）；四角手柄与上下边热区照常                                 | E2E 实测：两条隐形热区沿整条边各宽 10 屏幕 px，盖满恒宽 10 的条身——已选中的条按哪里抓到的都是缩放、拖不动                                                         |
| §9.5 宿主探针的调用点                                       | 除 `onDragCommitted` / `onResizeCommitted` 外，几何观察者（`boardAssemblyCore`）、对齐分布的急切重路由、微移也取探针宿主   | 批量路径（粘贴 / undo·redo 恢复）与命令路径（对齐 / 微移）同样需要让位；都夹在各自的 `stopCapturing` 之前                                                         |
| §5.4「展开序把生命线排在它的条之前」                        | 粘贴入批序改为层级排序：容器最先、生命线先于激活条、其余保持快照序（稳定排序）                                             | 选区序可能条在前；白底条必须压在生命线的虚线轴之上                                                                                                                |
| §4.1 探针清单                                               | 新增 `IBaseWidgetVm.resizeAxis?(): 'v' \| null`                                                                            | 见开工前订正表；同时是边热区的开关                                                                                                                                |
| §11.1「`sequenceService.test`：激活条创建带 `lifelineId`…」 | 手势单测在 `activationService.test.ts`（10 例）；`sequenceService.test` 只测转发                                           | 手势在协作者文件                                                                                                                                                  |
| §11.1 `lineAnchorFollow.test`（扩）                         | +3：拖条端点视觉跟随、未实现探针的件不扩宿主集、删条后让位复位                                                             | —                                                                                                                                                                 |
| Q-13                                                        | 用现有容器验证；片段预设属批次 4                                                                                           | —                                                                                                                                                                 |
| §11.1 变异验证口径                                          | 容器排除的变异在 E2E 层不可见（schema 不带 `parentId`，数据上写不进去），由 `frameOps.test` / `frameService.test` 锁定     | 结构性防线先于判定                                                                                                                                                |

**提交**（每笔 pre-push `pnpm verify` 全绿后推送）

| #   | 提交      | 内容                                                                                                                               | 实测                                                                                                                         |
| --- | --------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 0   | `e4f0ac1` | docs(spec)：开工前订正，打开 §19.3                                                                                                 | —                                                                                                                            |
| 1   | `4b8e454` | refactor：拖拽创建基类留出四个零行为钩子（按下门禁 / 单击矩形 / 草稿矩形可返回 null / 落库后收尾）                                 | `dragCreateBase.test` 既有 6 例不改一字全绿 + 新 5 例先红后绿                                                                |
| 2   | `d558c75` | feat：ACTIVATION 三件套（`sequenceOps` / `activationModel` / `activationVm`）、注册表第十二类、`resizeAxis` 探针、容器归属双重排除 | +24 单测（sequenceOps 13 / activationVm 8 / widgetRegistry +1 / shapeContrast +1 / frameService +1）                         |
| 3   | `066b783` | feat：激活条创建手势（`activationService`）、SequenceService 持有并转发、工具坞图元组增「激活条」                                  | +13 单测（activationService 10 / sequenceService +2 / react toolbarSequence +1）                                             |
| 4   | `d1851a1` | feat：级联复合查找（`composeCascadeLookup`）、`IActivationLookup`、命令宿主 `cascade`、三处注入点换对象                            | +4 单测（sequenceCascade）；`clipboardFrame.test` / `alignCommand.test` 不改全绿                                             |
| 5   | `2539a17` | feat：绑定实现（拖放 / 微移同事务判定、粘贴收尾落点重绑、随行展开与 `barsOf` 实装）                                                | +14 单测（sequenceBinding 10，真 Y.Doc + 真引擎 + 真 VM / sequenceOps +4 `activationBind`）；变异：绑定判定 no-op → 4 例转红 |
| 6   | `548abdc` | feat：剪贴板重映射 `lifelineId`，粘贴入批序改层级排序                                                                              | +5 单测（clipboardSequence）                                                                                                 |
| 7   | `b185e9c` | feat：条边让位——探针接入拖拽 / 缩放松手与几何观察者、拖动与缩放条时消息预览跟随、草稿终点经宿主锚点                                | +4 单测（lineAnchorFollow +3 / lineDrawPolicy +1）；连线与时序图 E2E 37/37                                                   |
| 8   | `03f677d` | feat：对齐分布与微移的随行件（补 G-11）                                                                                            | +5 单测（alignCommand）                                                                                                      |
| 9   | `7b4e93e` | fix：激活条缩放只沿纵轴吸附（`resizeSnapsOnAxis`）                                                                                 | +3 单测（rectEditorAxis）                                                                                                    |
| 9b  | `8b46af0` | fix：只沿纵轴缩放的件不出左右边热区（已选中的条抓不住）                                                                            | +1 单测；缩放类 E2E 24 通过 + 2 跳过                                                                                         |
| 10  | `99b0f57` | test：时序图激活条 E2E（`sequenceActivation.spec.ts` 10 例）                                                                       | 变异五处转红，见 §18 批次 3 行                                                                                               |
| 11  | 见 git    | docs：文档同步（docs/00 / 02 / 04 / 05 / 06 / 08 / 09 / 12 / 13 / 15、本 spec、AGENTS.md）                                         | 见 docs/15                                                                                                                   |

**批次收尾实测**：单测 1793（core 1666 + react 89 + app 38，+78）。全量 E2E 主配置 363 例
（`--retries=0`）361 通过 + 2 跳过（旋转手柄用例暂跳，specs/rotate-hide），0 failed，
darwin `@visual` 10 例基线未变；pwa 7 例独立配置——紧接主配置连跑时 P6（多标签更新流程）
一次 150s 超时，单独复跑 7/7（一次性抖动，与本批改动无关，留观）。回归面：连线 6 个
spec + `sequence` / `sequenceMessage` 37/37（提交 7 后）、缩放类 5 个 spec + `sequence`
24 通过 + 2 跳过（提交 9b 后）。挂账（已报人类）：

- 已选中的激活条可抓的区域在上下边热区之间——16px 高的最矮条只剩中段约 8px 可抓
  （四角手柄各 8 屏幕 px）；per-type 手柄集仍未做（§14）。
- ActionBar 对激活条是空栏（与生命线现状相同；样式项属批次 4）。
- 不钳层级：把条「置于底层」后它仍在生命线之上可见（生命线轴区无填充）。
- `nudgeSelected` 对普通件仍无急切重路由（锚定线在微任务相才重算，未验证是否裂撤销项）；
  本批只对带探针的件与轴消息补了急切重算。

### 19.4 批次 4：组合片段 + 打磨

**开工前的订正（2026-11-28；正文已同步改写）**

| 原文 / 事项                                                             | 实际做法                                                                            | 理由                                                                                           |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| §4.9：「上方」= 路径方向的左侧法向                                      | 近水平线段恒为视觉上方（路径朝左时翻转法向）；竖直线段退化为沿线一侧                | 人类确认：右→左画的消息标签应与左→右一致                                                       |
| §4.9：选「线上」写 `undefined`，与 `textColor` 还原同款                 | `styleCommands` 把选项 id `on` 转写为 `textSide: undefined`（键保留、值 undefined） | 代码里没有 textColor 还原先例；React 的 pick 只发字符串；Yjs 对 undefined 不删键（§19.3 同款） |
| §4.9：`textAnchorOf(pts, style, textNode)`                              | `textAnchorOf(pts, style, 盒高)`——渲染 / 命中给 Text 实测高，编辑给编辑器框高       | 编辑框没有 Text 节点                                                                           |
| §4.9：侧别文字「不镂空」                                                | 不切线；文字盒仍作胶囊手柄与 `lineKnockout` 探针的参照                              | `capsuleAnchors` 与探针都骑在 `knockoutRectDebug` 上，置空会让有字线丢手柄、探针返回 null      |
| §2.1：`head` 未知值「按键删除，回落 box」                               | 未知值 = schema 校验失败，整件不装载                                                | 批次 1 已按此落地并由 `widgetRegistry.test` 锁定（存量偏差补记；本批不改行为）                 |
| §6.1 / §7.1：片段「转发到 `sdk.frame.handlers` + 预设」                 | 补预设生命周期：逐事件刷新，离开片段种类 / 离开 `sequence` 模式即清                 | `FrameService.handlers` 与容器工具共用同一对象                                                 |
| §8.1：片段组选项                                                        | 二级菜单以文字项呈现关键字；分隔线图标 `sequence-divider`                           | 图标位无法区分四类                                                                             |
| §3.6：小人                                                              | 比例定稿：头圆 r 7、躯干 14、臂 ±11、腿 ±9、总高 44、线宽 2 圆头                    | spec 只定了总高                                                                                |
| §7.2（未写）：切换头部样式后的锚定消息                                  | 同一事务内重写端口并重路由（加长保高度同款）；旧轴顶下方带内的消息钳到新轴顶        | 轴顶 136 → 172，按端口比例跟随会让消息下移约 24px                                              |
| §11.2：用例文件                                                         | 新 `sequenceFragment.spec.ts`；Q-4 标签、Q-19 actor、Q-18 三组追加在各自既有文件    | 按既有分文件                                                                                   |
| `lineStyle.spec` 收窄护栏注记（「下次样式项再挤入时应转次级 popover」） | 按 §4.9 / §8.2 落为一级 popover，护栏 430 → 480                                     | 人类确认：与 spec 一致；次级收纳需给 PopoverControl 加多控件面板（§8.3 排除）                  |

**实施偏差与实施发现（相对本 spec 正文；正文已同步改写，这里记原因）**

| 事项                             | 实际做法                                                                                           | 原因                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| §4.9：侧别文字的「文字盒」       | 字形盒，不外扩 `KNOCKOUT_PADDING`（骑线的镂空矩形才外扩）                                          | 偏移量「盒高 / 2 + 内边距」把留隙落在字形与线之间——带内边距的盒边恰好压回线上，`capsuleAnchors` 拿它切路径会把整条线切没（手柄全丢）；文字命中同口径 |
| §4.9：编辑框定位（未写）         | `EditingService.begin` 量到首帧框高后重取一次 `getRect`，矩形变了才重定位（`RichTextEditor.move`） | 富文本编辑器只在会话开始时读一次 `getRect` 定位、随后才量框高——侧别文字的编辑框首帧拿不到自己的高度，会压在线上                                      |
| §4.9：`textAnchorOf` 的盒高来源  | 渲染 / 命中 = Text 实测高；编辑期 = 编辑器框高（`onFrameChange` 喂入）                             | 见开工前订正；用文字高会让比文字高一圈的编辑框压线                                                                                                   |
| §9.4：`SequenceService` 签名清单 | 增 `onHeadChanged(id, oldHead)`；构造注入 `ISequenceTools` 增 `frame?`                             | 切换头部样式的事务内重算与片段转发是本批新增，签名已补进 §9.4                                                                                        |
| §7.1：分隔线的按下点             | 不要求空白——策略忽略控件命中，在轴上 / 形状上按下也落自由点                                        | `freeEnds` 的语义就是「两端都落自由点」；在轴上按下被吸走会让「从第一条轴拖到最后一条轴」画不出来                                                    |
| §8.2：LINE 操作栏宽度            | 第 9 个一级项，实测 451px；`lineStyle.spec` 护栏 430 → 480                                         | 人类确认按 spec 落一级项；390px 靠既有 flex-wrap（`mobile.spec` / `a11yLayout.spec` 实测通过）                                                       |
| §9.3：包入口导出                 | 只新增 `SEQUENCE_FRAGMENT_OPTIONS`（`SequenceKind` 已导出，片段种类并进同一联合）                  | Toolbar 只消费选项表                                                                                                                                 |

**存量观察（不在本批处理）**

- `lineHitTest.hitWidget` 的容差环按到 AABB 的距离判定，FRAME 内部空白会拾到 FRAME：只影响
  消息手势的悬停反馈与被取消的预览终点（分隔线的手势走 `freeEnds`，不受影响）。
- PNG 选区导出的外接矩形取 `LineVm.getBounds()`（只有 points），侧别文字不在内（骑线文字
  横向超出 points 时同款）；画布导出不受影响。
- 切换头部样式不重判激活条绑定：条与轴段的纵向重叠判定不受轴顶移动影响，只有整条落在
  旧轴顶下方 36px 带内的条（最矮 16px）会在下一次 reconcile 时解绑。

**提交**（每笔 pre-push `pnpm verify` 全绿后推送）

| #   | 提交      | 内容                                                                                                         | 实测                                                                                                                                                                   |
| --- | --------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | `cd65cd7` | docs(spec)：开工前订正，打开 §19.4                                                                           | —                                                                                                                                                                      |
| 1   | `b3a3902` | refactor：LINE 操作栏八项原样抽到 `widgets/line/lineActionBar.ts`（382 → 335 行）                            | `boardActionBar.test`「LINE：8 项顺序固定」不改一字全绿                                                                                                                |
| 2   | `9b0d956` | feat：`LineSchema.textSide` + 锚点单源 `textAnchorOf` + `textBox`；命中 / 编辑框跟随；编辑器首帧重定位       | +18 单测（lineTextSide 16 / editingService +2）；新用例在旧实现上 14 + 2 例红                                                                                          |
| 3   | `a1ad12e` | feat：消息预设带 `textSide: 'above'`、LINE「文字位置」、`styleCommands` 转写、护栏 480                       | +4 单测（lineAxisAnchor +2 / styleCommands +2）；既有 lineDrawPolicy / boardActionBar 用例补 textSide 断言；回归面 112 E2E（连线 / 容器 / 移动端 / 文本编辑 / 时序图） |
| 4   | `8bae9ad` | feat：`FrameService.createPreset`                                                                            | +1 单测（frameService）                                                                                                                                                |
| 5   | `d64944b` | feat：`DIVIDER_POLICY`、freeEnds 落定、悬停门控                                                              | +5 单测（lineDrawPolicy +4 / lineAxisAnchor +1）                                                                                                                       |
| 6   | `b348e93` | feat：二级菜单三组、片段种类与预设表、SequenceService 转发与预设生命周期、`sequence-divider` 图标            | +7 单测（sequenceService +5 / toolbarSequence +2）；回归面 89 E2E                                                                                                      |
| 7a  | `6fa0fe4` | feat：actor 头绘制、标签编辑器透明底、`getAxisAnchor` 读模型                                                 | +7 单测（lifelineGeometry +3 / lifelineVmRender +3 / lifelineLabelEditor +1）                                                                                          |
| 7b  | `3dc3daf` | feat：LIFELINE「头部样式」、`styleCommands` head 分支、`SequenceService.onHeadChanged`                       | +9 单测（sequenceHeadChange 5 / styleCommands +3 / boardActionBar +1）                                                                                                 |
| 8   | `1de4bc8` | test：E2E +8 例（`sequenceFragment.spec` 5 / `sequenceMessage.spec` +2 / `sequence.spec` +1 与 Q-18 扩三组） | 五处变异转红，见 §18 批次 4 行                                                                                                                                         |
| 9   | 见 git    | docs：文档同步（docs/00 / 02 / 03 / 04 / 07 / 08 / 12 / 13 / 15 / 17、本 spec、AGENTS.md）                   | 见 docs/15                                                                                                                                                             |

**批次收尾实测**：单测 1844（core 1715 + react 91 + app 38，+51）。全量 E2E 主配置 371 例
（`--retries=0`）369 通过 + 2 跳过（旋转手柄用例暂跳，specs/rotate-hide），0 failed，
darwin `@visual` 10 例基线未变（按钮数不变、二级菜单只在工具激活时入镜）；pwa 7 例
紧接主配置连跑 7/7。回归面（分笔跑）：提交 3 后连线 / 容器 / 移动端 / 文本编辑 /
时序图 112 例，提交 6 后工具坞 / 移动端 / 无障碍布局 / 快捷键 / 时序图 89 例，提交 8 后
四个时序图 spec + `container.spec` 54 例。挂账（已报人类）：

- LINE 操作栏九个一级位实测 451px（护栏 480）；再挤入样式项须转次级收纳。
- `hitWidget` 容差环在 FRAME 内部空白会拾到 FRAME；PNG 选区导出不含侧别文字；
  切换头部样式不重判激活条绑定（见上「存量观察」）。
- 批次 3 的挂账不变：最矮激活条可抓区域约 8px、激活条 ActionBar 空栏、不钳层级、
  `nudgeSelected` 对普通件无急刻重路由、「片段自动置底」。

### 19.5 批次 5：视觉基线 + 生命线选中蒙层 + 收尾

**开工前的订正（2026-11-29；正文已同步改写）**

| 原文 / 事项                                                                                                                | 实际做法                                                                                                                                                        | 理由                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| §11.3：生命线顶 y 120、高 720；片段 520…760；消息 220 / 300 / 380 / 460 / 560 / 700；分隔线 640；激活条 300…760 与 300…460 | 全部 y − 108（生命线 12…732、片段 412…652、消息 112 / 192 / 272→332 / 352 / 480 / 592、分隔线 532、激活条 188…652 与 188…352）；clip 页面 `(136, 44, 928, 756)` | 原坐标下生命线画到页面 y 884，压进底部工具坞（页面 826–880，阴影再向上约 18px）；人类拍板整体上移，全部内容落在坞上方 |
| §11.3：「消息五条」、清点 `line: 6`                                                                                        | 六条消息 + 一条分隔线，清点 `line: 7`                                                                                                                           | 原文自己列了六条；alt 的两个分支都要有内容（人类拍板）；docs/13 的「5 消息」同步改 6                                  |
| §11.3：激活条顶 = 首条消息高度                                                                                             | 条顶上移 4                                                                                                                                                      | 端口按 4 位小数还原后消息 y = 191.98 < 条顶 192，两端都判不到条，条边让位失效                                         |
| §11.3：「进入首页」y 560                                                                                                   | y 480（原坐标 576）                                                                                                                                             | 标签在线上方，盒底与片段标题分隔线（原 548）相切                                                                      |
| §11.3：自消息只给 y 380                                                                                                    | 按下 272 → 松手 332（服务端条内），`textRatio` 0.2                                                                                                              | 缺省 0.5 时标签贴在环的竖段右侧                                                                                       |
| §19.1 选中反馈行：「头框 + 轴的专属选区视觉留批次 4」                                                                      | 批次 5 落地：蒙层 = 「头区 ∪ 轴带」多边形（探针 `getSelectionOutline`，§3.3 / §9.4）                                                                            | 批次 4 的范围未含这一项；人类拍板批次 5 顺带做                                                                        |
| §11.2：Q-17、Q-13                                                                                                          | Q-17 落 `sequence.spec.ts`（复用样本搭建）；Q-13 的片段内建原场景追加 `sequenceFragment.spec.ts`                                                                | 验收表对应用例此前未覆盖（Q-13 批次 3 只用普通容器验证）；人类拍板本批补齐                                            |
| 状态头、§12 尾注                                                                                                           | 改为当前事实（批次 1–4 已落地、批次 5 实施中）                                                                                                                  | 陈旧陈述                                                                                                              |

**实施偏差与实施发现（相对本 spec 正文；正文已同步改写，这里记原因）**

| 事项                                             | 实际做法                                                                                                                            | 原因                                                                                                                                                                                                 |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §9.4：探针返回类型 `IPt[]`                       | `IPoint[]`                                                                                                                          | `IPt` 是 `widgets/line/lineMathTypes` 的本地别名；平台层契约（`types/base.ts`）用 `common/geometry` 的 `IPoint`                                                                                      |
| §9.4（未写）：`SelectionVm` 的读回面             | 增只读 `outline`（当前轮廓点列，圆角框态 null）与类型 `SelectionOutlineProject`                                                     | 单测要读回轮廓态；投影器签名单源                                                                                                                                                                     |
| §3.3（未写）：不足 3 点的轮廓                    | 按空处理 = 隐藏（与空选区同款）                                                                                                     | 画不成多边形                                                                                                                                                                                         |
| §3.3：`getAxisAnchor` 的「头部样式读模型」       | 抽成私有 `headOf()`，两个探针共用                                                                                                   | 同一口径不写两遍（零行为）                                                                                                                                                                           |
| 选中蒙层的 E2E                                   | 不配 E2E 探针：`selectionFrame` 是各点并集（= 整 bbox），读不出形状；加新键要在 `selectorService.ts`（398 行）加 getter             | 用三层单测（几何 / `SelectionVm` / 真 `SelectorService` 分发）+ 临时截图目检代替；`selectorService.ts` 零改动                                                                                        |
| 缩放视图后的选区框                               | 不重同步是存量行为（线宽补偿同样停在上次同步时的比例），轮廓的轴带半宽同款；下一次指针事件即恢复                                    | 不属本批；修它要在 `selectorService` 订阅 `vpScale$`，先挂账                                                                                                                                         |
| 实施发现：激活条渲染偏移（批次 3 起的存量缺陷）  | `ActivationVm.render` 改按左上原点画条（`rect(0, 0, w, h)`，与 `FrameVm` / pivot 式根变换一致）；`activationVm.test` 加像素落点用例 | 原实现按「原点 = 中心」画条，又被 `applyRootTransform` 的 pivot 挪一次 → 整条偏 (−宽/2, −高/2)；文档矩形 / 命中 / 编辑框读数据矩形全对，批次 3 的单测与 E2E 只断言数据——`sequence-sample` 目检才发现 |
| 实施发现：darwin `--update-snapshots` 的容差陷阱 | 改渲染后重生成基线必须先删旧 PNG（md5 + 目检）                                                                                      | 两条 10px 宽的激活条挪位不到截图面积的 2%，带 `--update-snapshots` 的用例照样通过、文件不重写                                                                                                        |
| Q-13 原场景（未写夹具几何）                      | 片段顶边放在世界 y 160（页面 204）                                                                                                  | 标题带落在页面 y < 120 的边缘热区时，拖标题带触发边缘自动滚屏把片段推走（首次夹具 y 60 起时片段被推到 13 / −38）                                                                                     |
| 自消息 `textRatio`（开工前订正为 0.15）          | 实施中改为 0.2                                                                                                                      | 0.15 时标签左沿贴着服务端条边（基线目检）                                                                                                                                                            |
| Q-17 的变异验证                                  | 装载路径写一次（`vmEngine.onModelCreated` 对激活条 y +1）→ 刷新后快照不等，转红；`reattach` 侧的非幂等变异对 Q-17 不可见            | 装载不经过 `reattach`——装载路径没有时序图专属的写入点，正是 Q-17 守的不变量                                                                                                                          |
| 样本断言（实施中补强）                           | 六条消息各点 x 逐值（条边让位 620 / 940、轴内留隙 295 / 625、自消息环 940 → 970）                                                   | 端口还原只影响 y，x 是让位逻辑的直接读数                                                                                                                                                             |

**提交**（每笔 pre-push `pnpm verify` 全绿后推送）

| #   | 提交      | 内容                                                                                                                   | 实测                                                                                                                                                    |
| --- | --------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | `313c540` | docs(spec)：开工前订正，打开 §19.5                                                                                     | —                                                                                                                                                       |
| 1   | `ba129df` | feat：`SelectionVm.showOutline` + 跟随投影（68 → 125 行）                                                              | +6 单测（selectionVm），旧实现 6 例红；`renderSync.test` 不改一字全绿                                                                                   |
| 2   | `2465384` | feat：`getSelectionOutline` 探针、`lifelineSelectionOutline`、`syncSelectionFrame` 按探针分发；spec §9.4 订正 `IPoint` | +10 单测（lifelineGeometry +4 / lifelineVmRender +2 / selectorOutline 4），旧实现 8 例红；变异（关掉探针分支）2 例转红；临时截图目检（已删）；core 1731 |
| fix | `1187824` | fix：激活条渲染落点——按左上原点画条                                                                                    | +1 单测（activationVm 像素落点，旧实现红）；core 1732                                                                                                   |
| 3   | `3392fe6` | test：`sequence-sample` 视觉基线双平台 + 样本 helper（`sequenceSampleE2e.ts`）                                         | linux `--update` 471s（含新容器复验）+ `--stability` 376s，12 张 SHA-256 逐字节全等，其余 11 张 linux 基线逐字节未变；darwin `@visual` 11 例            |
| 4   | `b530bc2` | test：Q-17 / Q-13 原场景 / Q-23 清理 / 样本端点 x                                                                      | 四个时序图 spec 38 例；Q-17 变异转红                                                                                                                    |
| 5   | 见 git    | docs：文档收尾（docs/05 / 13 / 15、本 spec、AGENTS.md）                                                                | 见 docs/15                                                                                                                                              |

**批次收尾实测**：单测 1861（core 1732 + react 91 + app 38，+17）。全量 E2E 主配置 374 例
（`--retries=0`）372 通过 + 2 跳过（旋转手柄用例暂跳，specs/rotate-hide），0 failed；
pwa 7 例紧接主配置连跑 7/7。darwin `@visual` 11 例，既有 10 张基线未变；linux `--update`
重生成后其余 11 张逐字节相同，`--stability` 12 张全等。四个时序图 spec 38 例
（sequence 10 / sequenceMessage 12 / sequenceActivation 10 / sequenceFragment 6）。挂账
（已报人类）：

- 缩放视图后选区框不重同步是存量行为（线宽补偿与轮廓轴带半宽都停在上次同步时的比例），
  下一次指针事件即恢复；修它要在 `selectorService` 订阅 `vpScale$`。
- 暗色 theme linux 基线 `--stability` 偶发 ±1 抖动（本批两轮未出现，根因仍未定位）。
- 批次 3 / 4 的挂账不变：激活条 ActionBar 空栏、不钳层级、最矮 16px 条可抓区域约 8px；
  `nudgeSelected` 对普通件无急刻重路由；`hitWidget` 容差环在 FRAME 内部空白会拾到 FRAME；
  PNG 选区导出不含侧别文字；切换头部样式不重判激活条绑定；「片段自动置底」；`head` 未知值
  是校验失败。
- §11.5 的十步手工验收没有执行记录（待人工）；`sequence-sample` 双平台基线待人工过目。

### 19.6 遗留收口（审计后批次）

**审计结论**（三路只读审计：已登记挂账逐条核对 / 像素层同类缺陷 / 验收矩阵与文档一致性）
数据层无遗留；问题集中在视觉与交互层，根源与激活条渲染偏移同类——4.5 的视觉特性只有一张
1× 浅色、无选中态的基线把关（整个 core 只有三个测试文件读过画出来的几何）。

| 发现                                                                                                                                         | 证据                                                                | 级别     |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------- |
| 暗色主题下 actor 头的标签几乎不可读：标签色是常量 `#333333`，actor 头没有底框，对暗色画布 `#1b1b22` 约 1.35:1；编辑器同色透明底              | `lifelineVm.ts` 标签 fill、`lifelineLabelEditor.ts` 字色            | P1       |
| 生命线标签进入编辑时文字上跳约 8px：编辑器矩形 = 36px 标签带、行高 20、顶对齐，画布文字居中在带中心；actor 头时编辑行压到小人的腿            | `lifelineLabelEditor.ts` getRect、`plainTextKernel.ts` syncPos      | P2       |
| 拖动已选中的轴消息时端点圆点与段胶囊不跟随：预览只移 root，手柄按数据点定位、只在状态变化时重算                                              | `lineVm.ts` applyDragPreview、`lineHoverOverlay.ts` refreshHandles  | P2       |
| 自消息标签在一半朝向里落进环内：竖直线段的「上方」退化为「向下画在右、向上画在左」；短环的标签横跨两条横段                                   | `lineVmText.ts` textAnchorOf                                        | P2       |
| 最矮激活条选中后中段可抓区域只有 6 屏幕 px（缩放 ≤ 0.625× 时为 0）：n/s 边热区各伸入条内 5px                                                 | `rectEditorVm.ts` 边热区                                            | P2       |
| 片段在最上层：标题带与边框环截走下层消息 / 轴上的点击                                                                                        | `frameService.ts` createWidget 的 zOrder                            | P2       |
| 消息手势悬停在片段内部空白时出 FRAME 的连接点反馈（按下路径已被 `requireAxisTargets` 的无端口守卫拦下）                                      | `lineHitTest.ts` hitWidget 容差环、`lineDrawSession.ts` pointerMove | P2       |
| 切换头部样式不重判激活条绑定                                                                                                                 | `sequenceService.ts` onHeadChanged                                  | P3       |
| Q-16「只读下拖动不写」是空断言（拖动没碰到生命线）；Q-7 没按 ↓ / →；§11.1「`rerouteLine` 对自消息不再被触发」没有测试；§7.2 五个格子没有测试 | `sequence.spec.ts` Q-16 等                                          | 测试空档 |
| 文档漂移 21 处、三条过期注释、AGENTS.md 只记了 12 条 4.5 挂账中的 2 条                                                                       | 见文档同步提交                                                      | P3       |

**拍板（2026-11-29）**：四组全收（可见缺陷 / 已登记 P2 / 测试空档 / 文档漂移与卫生）；片段
自动置底；发版问题（`v1.0.1` 不含 4.1–4.5、CHANGELOG 无条目、版本号与 docs/13「1.0.x 只修
bug」冲突、Pages 推 main 即部署不等 CI）另立发版批次。

**开工前的判定（原文 / 事项 → 实际做法 → 理由）**

| 原文 / 事项                                                   | 实际做法                                                                                                                                                                                      | 理由                                                                                                                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 审计发现「消息端点圆点不在可见线端上」                        | 不改                                                                                                                                                                                          | `linePath.ts` 的 `insetEnds` 约定：端点圆按钮画在数据端点、线端收缩后与圆按钮相切——全量连线共用的单源设计；轴消息只是让切点落在轴的另一侧。改它会破坏单源与 Q-19 的抓取断言 |
| §19.4 挂账「`hitWidget` 容差环在 FRAME 内部空白会拾到 FRAME」 | 只修悬停反馈：`requireAxisTargets` 策略下非轴宿主不出反馈                                                                                                                                     | 消息按下路径已被 `lineDrawSession` 的无端口守卫拦下；通用连线在容器内空白起线是既有行为，不动                                                                               |
| 「片段自动置底」挂账                                          | 落地：带预设的 FRAME 创建即取「置底」键                                                                                                                                                       | 人类拍板                                                                                                                                                                    |
| 留挂账                                                        | 轴悬停圆点未按 vpScale 补偿（与全部连接点同款的存量）；缩放预览拉伸固定尺寸部件（瞬态）；自消息两端只有一端被条覆盖时环微斜（罕见）；选中消息的胶囊贴着标签下沿（密度）；缩放后选区框不重同步 | 不在本批                                                                                                                                                                    |

**实施偏差（原文 / 事项 → 实际做法 → 理由）**

| 原文 / 事项                                                                                           | 实际做法                                                                                                                              | 理由                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 审计「三条过期注释：`types/widget.ts` actor、`lineVm.ts` R8、`boardAssemblyInteraction.ts` 缩放注释」 | 只改 `widget.ts` 一条                                                                                                                 | `R8` 是圆角半径 8 的技术说明、缩放注释描述的是当前行为——两条是审计误判                                                                                                                                                                                                                                                                                                                                                                          |
| 审计「spec 悬空『（§14）』」                                                                          | 不改                                                                                                                                  | §14 是「风险与回滚」，引用成立——审计误判                                                                                                                                                                                                                                                                                                                                                                                                        |
| 审计「docs/02 归属不变量补 ACTIVATION」                                                               | 不改                                                                                                                                  | 该节已含 LIFELINE / ACTIVATION 与 `lifelineId` 不变量——审计误判                                                                                                                                                                                                                                                                                                                                                                                 |
| 审计「docs/13 §4.0『后续复用 4.5』改为已复用」                                                        | 不改                                                                                                                                  | 缩放整形探针行已写「4.5 激活条（已复用）」，级联复合查找行写「4.5 组合片段」是对未来的正确陈述                                                                                                                                                                                                                                                                                                                                                  |
| docs/15「E2E 单文件最大 lineQuickAdd 460 行」                                                         | 删掉具体数字，改为「行数不作门禁、手势 helper 不在各 spec 复制、e2e 不在 tsconfig include」                                           | 实际最大是 `container.spec` 1079 行；随提交漂移的数字本就不该进 docs                                                                                                                                                                                                                                                                                                                                                                            |
| 键盘微移的激活条绑定重判（§7.2「绑定中被 reconcile 归中」）                                           | 实现零改动；补编排单测 +2（与组合根同款 `composeCascadeLookup` 真对象）与真 Y.Doc 用例 +3                                             | 实施中一度判定为实现缺陷并写了修复（`nudgeSelected` 源码里没有 `reconcileActivations`、手写桩单测转红）；真引擎变异测试不转红才暴露——组合根的 `cascade = composeCascadeLookup(frame, seq)`，其 `reconcileParents` 内部已调 `seq.reconcileActivations`，加的那行在生产路径上是重复调用。判据：手写桩红 + 真引擎变异绿 = 桩的形状不等于产品的形状。此前「微移归中」只有拖拽路径有覆盖（E2E「补充」用例的 ← 微移走键盘但只测一条），微移路径零单测 |
| 暗色样本基线的切法                                                                                    | 同一用例内 reload 切主题（主题双态用例同款），切换后重跑 `expectSequenceSample`                                                       | 不重建样本：刷新恢复顺带复核文档真值；13 个 stem                                                                                                                                                                                                                                                                                                                                                                                                |
| 暗色基线目检时发现「激活条纯白底在暗色下很扎眼」                                                      | 不改，记为已核对项                                                                                                                    | 白底是全仓库约定（FRAME 缺省 `#ffffff`、`LIFELINE_HEAD_COLOR`、形状缺省填充同款）：填充是文档数据不随主题，文字 / 线条才是渲染器替用户选的色。A1 之所以是缺陷，正因为标签色不是用户数据                                                                                                                                                                                                                                                         |
| Icon.tsx 拆分的 eslint 豁免                                                                           | 随 import 搬到 `icons/lucideIcons.tsx` 并收窄为只放 lucide 那条 pattern；`Icon.tsx` 恢复受限                                          | 原 `Icon.tsx` 整文件关掉 `no-restricted-imports`（连 pixi/yjs 那组也一起关了）；拆分后合并处不再碰图标库，护栏应更紧不该更松                                                                                                                                                                                                                                                                                                                    |
| Icon 注册表完备性                                                                                     | 升为类型三方互锁：两张表的键集是 `IconName` 的两个子集（`LucideIconName` / `SvgIconName`），`iconNames.ts` 用**值级断言**二者恰好划分 | 第一版只声明 `Exclude<…>` 类型——非空元组也是合法类型，tsc 不报错，是装饰性护栏；改成 `const _x: […] extends [never, never, never] ? true : never = true` 后变异才真转红                                                                                                                                                                                                                                                                         |
| E2E 手势 helper 下沉                                                                                  | `sequenceGestureE2e.ts` + 原路径 re-export；`sequenceE2e` 内部**单独 import 一份**再转出                                              | 第一版只写 `export { clickWorld } from './gesture'`——它不引入本地绑定，留在原文件的 `clickCreateLifeline` 调用直接 `ReferenceError`；lint / tsc 全绿（e2e 不在任何 tsconfig 的 include 里）。更险的是结果被 `tail` 吞掉：显示「41 passed」实为 51 例里 10 例已红                                                                                                                                                                                |

**提交**

| #   | 提交       | 内容                                                                     | 测试                                                                                                           |
| --- | ---------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 0   | `0f3a2e2`  | docs(spec)：审计结论、拍板、开工前判定                                   | —                                                                                                              |
| 1   | `0668d1b`  | fix：actor 标签暗色可读（`lifelineLabelColor` 单源）                     | shapeContrast +1、lifelineVmRender +1、lifelineLabelEditor +1（旧实现红）                                      |
| 2   | `4f9a496`  | fix：标签编辑框与画布文字同中心（20px 行盒）                             | lifelineLabelEditor 改期望（旧实现红）；E2E Q-2 扩 textarea 中心 ±1px                                          |
| 3   | `df45d7e`  | refactor：线柄抽 `lineSelectHandles.ts`（395 → 371 行）                  | 既有 lineHoverMath / lineSelect / lineText / lineQuickAdd 全绿                                                 |
| 4   | `17a844c`  | fix：拖动轴消息时圆点与胶囊跟随                                          | 新 `lineSelectHandles.test` 4 例（旧实现红）                                                                   |
| 5   | `60efa70`  | fix：自消息标签锚在环外侧                                                | lineTextSide +2（旧实现红）；浅色样本基线 darwin / linux 重生成                                                |
| 6   | `d681e71`  | fix：短件边热区让出中段                                                  | 新 `rectEditorHotZone.test` 4 例（旧实现红）                                                                   |
| 7   | `d0e883a`  | feat：片段自动置底                                                       | frameService +1、sequenceFragment E2E +1（先红后绿）；浅色基线重生成                                           |
| 8   | `ab8da8d`  | fix：消息手势只认轴宿主；切头部样式同事务重判绑定                        | lineDrawPolicy +1、sequenceHeadChange +1（旧实现红）                                                           |
| 9a  | `4024b0c`  | test：Q-16 实拖、Q-7 ↓ / →、自消息 rerouteLine 零触发                    | E2E 改 2 例、styleCommands +1                                                                                  |
| 9b  | `5e66e2c`  | test：§7.2 五格子                                                        | E2E +3、alignCommand +2、sequenceBinding +3（变异：绕过级联查找 5 例红 / 去掉重判调用 6 例红）                 |
| 9c  | `fb9136b`  | test：暗色样本基线 `sequence-sample-dark`                                | darwin + linux 基线同笔；浅色基线 md5 未变                                                                     |
| 10a | `dbd065b`  | refactor：Icon.tsx 拆分 + 类型三方互锁 + eslint 豁免收窄                 | 新 `iconRegistry.render.test` 3 例 golden；变异：删名 / 多名 / 合并处 import lucide 均被拦；主题双态整帧基线过 |
| 10b | `f0c4815`  | refactor：E2E 手势 helper 去重（净删 166 行）                            | 五个 spec 51 例 + 时序图样本视觉基线                                                                           |
| 11  | （本提交） | docs：docs/04、05、08、12、14、15 与 `widget.ts` 注释同步、spec 行、本节 | —                                                                                                              |

**收尾实测**

| 项                       | 结果                                                                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`            | 通过（每笔 pre-push 各跑一次）                                                                                                                                                                                                          |
| 单测                     | 1887 passed（core 1755 + react 94 + app 38）                                                                                                                                                                                            |
| E2E 主配置               | `--list` 378；全量 376 通过 + 2 跳过（旋转手柄用例，specs/rotate-hide），0 failed，退出码 0                                                                                                                                             |
| E2E pwa                  | 7/7，退出码 0                                                                                                                                                                                                                           |
| 视觉 linux `--stability` | 13 张 SHA-256 逐字节全等（含本轮新增的 `sequence-sample-dark`；曾偶发 ±1 的暗色 theme 本轮稳定）                                                                                                                                        |
| 浅色基线                 | `sequence-sample` darwin / linux md5 与批次前一致（暗色基线是新增 stem，未动浅色）                                                                                                                                                      |
| 变异验证                 | actor 标签色 / 编辑框中心 / 线柄跟随 / 自消息锚 / 边热区 / 片段置底 / 悬停反馈 / 头部样式重判各「旧实现红」；微移重判：绕过级联查找 5 例红、去掉重判调用 6 例红；Icon 注册表：删名 / 多名 / 合并处 import lucide 均被类型检查或 lint 拦 |
| 待人工                   | `sequence-sample` 浅色 / 暗色双平台基线过目；选中态（消息圆点与胶囊、生命线 ┬ 轮廓、激活条编辑框）只有单测、无截图基线；§11.5 十步人工验收仍无执行记录                                                                                  |
