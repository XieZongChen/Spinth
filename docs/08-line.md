# 08 — 连线（Line）

## 1. 设计目标

- 连线可锚定到任意 widget 的边，跟随移动自动重算路由。
- 三种线型：STRAIGHT / ELBOWED / CURVE。
- 箭头、线宽、颜色、虚线、线上文字（可置于线上 / 上方 / 下方）可配。
- 线不可整体拖动/缩放：交互 = 拖端点重锚定、拖段滑移、随锚定节点移动、ActionBar 改样式。
  例外：轴消息（两端锚在生命线轴上）可沿轴上下平移（docs/04 §8.6）。

## 2. 数据结构

```ts
const LineArrowSchema = z.enum([
  'none',
  'arrow',
  'solid',
  'diamond',
  'hollow-triangle',
  'hollow-diamond',
  'er-one',
  'er-zero-one',
  'er-many',
  'er-zero-many',
  'hollow-circle',
]);

const LineSchema = z.object({
  id: z.string(),
  type: z.literal('LINE'),
  zOrder: z.string(),

  points: z.array(z.tuple([z.number(), z.number()])),

  startNodeId: z.string().nullable().default(null),
  endNodeId: z.string().nullable().default(null),
  startJoin: z.enum(['top', 'right', 'bottom', 'left']).nullable().default(null),
  endJoin: z.enum(['top', 'right', 'bottom', 'left']).nullable().default(null),
  // 沿边锚点参数（0~1，optional 零迁移）：显式 port 优先；缺省 0.5 边中点
  // （同边多线共享同点，需要分开时手动拖端点写显式 port）
  startPort: z.number().min(0).max(1).optional(),
  endPort: z.number().min(0).max(1).optional(),
  color: z.string().default('#4b5563'),
  strokeWidth: z.number().default(2),
  lineType: z.enum(['STRAIGHT', 'ELBOWED', 'CURVE']).default('STRAIGHT'),
  pinned: z.boolean().default(false),
  startArrow: LineArrowSchema.default('none'),
  endArrow: LineArrowSchema.default('arrow'),
  dashed: z.boolean().default(false),

  text: z.string().default(''),
  textRatio: z.number().min(0).max(1).default(0.5),
  // 线上文字位置（§6）：缺省 = 骑线镂空；above / below = 线上方 / 线下方，不切线
  textSide: z.enum(['above', 'below']).optional(),
  // 两端标签（§6.1，多重性 1 / 0..* / 角色名）：纯文本 optional 无 default，
  // 旧文档零迁移
  startLabel: z.string().max(64).optional(),
  endLabel: z.string().max(64).optional(),
  fontSize: z.number().optional(),
  textColor: z.string().optional(),
});
```

## 3. 锚定与跟随

- 锚点单源 `IBaseWidgetVm.getAnchorPoint(join, t?, geom?)`：基类按 bbox 边插值
  （`anchorOf`，t 缺省 0.5 = 边中点，θ 感知）；`ShapeVm` 覆写为**轮廓交点**
  （`shapeOutline.outlineAnchor`——diamond/triangle 等非矩形锚点贴轮廓，不悬空
  于 bbox 边上）。`geom` 可显式传入权威几何：几何命令事务后急切 reattach 时
  vm root 尚未应用新帧，读 vm 会滞后一拍产生幻影撤销项。
- 轴宿主（`getAxisAnchor` 探针，生命线实现）的锚点在轴上：四个 join 的 t 都是轴上
  高度比例，x 让出一个 `LINE_END_GAP`（`lineAxisAnchor.axisAnchorWithInset`）。
  **条边让位**：该高度上有绑定在这条生命线上的激活条时，让出量 = 条半宽（锚点
  x = 轴，箭尖停在条边；无条 = 轴 ± 一个留隙，箭尖停在轴上）——半宽经
  `ISequenceLookup.barsOf` 现查、预览敏感；条的新建 / 拖动 / 缩放 / 删除都会重路由
  宿主上的消息（docs/04 §8.7）。消息草稿的终点走同一锚点单源。
  落点单源 `resolveAnchorPick`：轴宿主 = 指针在轴的哪一侧选边 + 端口 = 轴上比例
  （4 位小数——两位在长轴上量化到 5…10px，重写端口时消息会可见地跳）；其他宿主 =
  `nearestJoin`、无端口，与此前逐字节一致。创建数据只在端口有值时才写
  `startPort/endPort` 键（写 undefined 会在 Yjs 里留下键）。
- 沿边参数 t 的取值序：显式 `startPort/endPort`（端点拖拽落定投影落库）>
  0.5 边中点。**决策 B：同边多线不再自动错开**——同一锚边
  （含出发与进入两向）的所有线默认从中点同点引出（允许重叠；需要分开时
  手动拖端点写显式 port）。**同边多自环嵌套**：n 条按 id 字典序赋跨度倍率
  1..n，跨度与车道深度同比放大（内环嵌外环分层不重叠；短边高倍钳顶后仍
  部分共线——挂账）；拉线落定 / quick-add 点击落定 / 端点重锚定 / 删线 /
  删节点余线均触发全量重排，samePoints 守卫保证零位移线零写入。
- 连线拾取 `hitWidget`：`isConnectionTarget() === false` 的件跳过继续取下层；容差环
  对轴宿主按到**轴段**的距离算（包围盒 120 宽，贴包围盒外沿按下不该起消息）。
  激活条不作连线目标——指针落在条上时取到下层的生命线。
- quick-add 资格单源 `lineHitTest.canQuickAdd`：轴宿主与不可作连线目标的件不出四向
  连接点、点击不触发 quick-add；连线工具悬停轴宿主时在轴上指针高度出单点。
- 悬停 widget：连接点判定取四向外移点最近侧（外移 24px 屏幕恒定）；锚点
  指示器圆点、外移点快照、抓取热区与 quick-add ghost 起点共用同一轮廓锚点
  集合（`lineGeometry.outlineAnchorsOf` → `getAnchorPoint`，与真实锚定同
  一单源——非矩形形状上可见圆点即落线起点）。
- widget 移动/缩放 → 订阅其 `onStateChanged$` → 重算关联线 points（微任务合并）。
- 解绑：拖离锚点后 `nodeId/join` 置 null，端点自由。
- 删除锚定节点：`onModelRemoved$` 将该端 `nodeId/join` 置 null，points 不动；
  与删除同处 500ms 捕获窗 = 一个撤销单元。
- **整体拖动/缩放为空操作**：`LineVm` 的四个交互几何覆写保留空操作语义，
  拖线身不会平移线，缩放也不生效。自由线只在对齐/分布命令中经 points 平移参与。
- 键盘微移对线无效；线的移动只能拖端点重锚定或随锚定节点移动。轴消息例外（同 §1
  的平移例外，docs/04 §8.6）：线身可拖、↑ ↓ 微移有效且两端同步，← → 零写入。

## 4. 正交路由

```
routeElbow(start, startJoin, end, endJoin, startNode?, endNode?, obstacles?):
  1. 两端沿 join 方向外扩 margin（30/60/90 三级）生成走廊点
  2. 候选中转 = 两轴交点（2 种）+ 同侧对开时的中线走廊
  3. 过滤：任一段不穿过两端节点与第三方障碍（矩形内缩 0.5 判交，
     锚点边界接触放行）
  4. 择优：不穿障碍 > 拐点最少 > 总长最短；全挡死退回首候选（无解仍连通）
```

- **全局避障**：`collectRouteObstacles`（lineRoute.ts 单源）取两端点外扩
  `OBSTACLE_PAD=120` 包围盒内候选 → 排除 LINE/PEN 与两端节点 →
  **无填充 SHAPE / 时序图件豁免**（`fill:'none'` 标注/区域框、LIFELINE 与 ACTIVATION
  不入障碍，
  线从上穿过是预期——`IObstacleVmSource.isRouteObstacle?()` 可选探针，缺省视为
  障碍；specs/network-diagram §5.2、specs/sequence-diagram §3.6）→ 旋转件保守
  外接（rotatedRectBounds）→
  按中心距升序取前 `MAX_OBSTACLES=32`。五路共用：
  reattach / previewFollow / rerouteLine / 拉线预览 / 端点拖拽；pinned 分支
  不避障（用户手滑优先）。dev 探针 `lastRouteObstacles` 记录最近一次集合。
- 同向对开（top→top 等）中线必须钳制到两侧走廊点之外，避免重影路由。
- `mergeCollinear` 迭代至收敛，清理重复/共线邻接。
- 拐点吸附：内部「抖动拐」（jog < 2×R）对齐到较长段拉直（`absorbTinyJogs`）。
- ELBOWED 渲染：逐拐点 quadraticCurveTo R14 圆角（首尾端点精确，箭头贴齐）。
- 新线默认 ELBOWED；两端同轴对齐时路由自然退化为直线。
- **切回 ELBOWED**（ActionBar 线型：直线/曲线 → 折线）：按当前两端锚点全路径
  重路由，与锚定跟随同一路由单源（自环与嵌套跨度、全局避障一并生效；自由线
  不路由，切型只换渲染方式）。重路由并入切型事务 = 一步撤销；线型没变（重复
  点选当前项）不触发。切到直线/曲线不改 points。undo·redo 落回 ELBOWED 恢复的
  是历史路由，不重路由。

### 曲线（CURVE）

- `curveControlPoints`：三次贝塞尔 [p0, c1, c2, p3]，切向 = 相邻点方向；
  锚定线走廊点恰好是边法向，ELBOWED 切 CURVE 自然得 S 弯；两点线退化为直线。
- 控制臂长 = 两端距 × 0.4。
- `flattenCurve`：24 段采样折线（弦高误差 < 0.3%）；命中/文字 ratio/箭头切线/
  bbox/虚线切分复用折线管线。
- 曲线无段语义：无段条、段滑移禁用；锚定跟随只重贴两端点。

## 5. 箭头

- 首尾独立十一态（`LineArrowSchema`）：`none` / `arrow`（开放）/ `solid`
  （实心三角）/ `diamond`（实心菱形）/ `hollow-triangle`（空心三角）/
  `hollow-diamond`（空心菱形）/ `er-one`（`||` 唯一）/ `er-zero-one`
  （`o|` 零或一）/ `er-many`（`|<` 一或多）/ `er-zero-many`（`o<` 零或多）/
  `hollow-circle`（空心圆）。默认 start=none、end=arrow，旧文档零迁移。
- 语义：空心三角 = 继承（实线）/ 实现（虚线）；空心菱形 = 聚合；实心菱形 = 组合；
  开放箭头 = 关联 / 依赖。ER 四态按鸦爪与圆圈/短杠组合表达基数。
- 历史几何逐值冻结：开/实心箭长 10 世界像素，开放箭头张开半角 `π/7`
  （≈25.7°）；实心菱形长轴 14（1.4×）、短轴 7（0.7×），前顶点贴端点。
- 空心族：空心三角长 12、底宽 12；空心菱形长 16.8（`ARROW_LEN * 1.4`）、
  宽 8.4（`ARROW_LEN * 0.7`）。两者闭合、只 stroke 不 fill，内部真正透明，
  不依赖背景色（暗色主题与彩色容器内不露白块）。
- ER：短杠半长 5；`er-one` 双杠距 tip 4 / 10；`er-many` 鸦爪爪尖贴实体端
  （法向 ±5）张开、向后汇聚到距 tip 10 的轴线点，鸦爪后短杠距 tip 14。
  `er-zero-one` 为 R4 空心圆（圆心距 tip 16）+ 靠 tip 短杠（距 4）+
  `tip → 圆前缘` 连接轴线；`er-zero-many` 鸦爪汇聚点贴圆前缘，
  R4 空心圆圆心距 tip 14。
- 空心圆（BPMN 消息流起点，specs/bpmn.md §2.3）：R4 空心圆，圆心距 tip 4
  （前缘贴 tip）、只 stroke 不 fill；线身退让 8（停在圆后缘），圆内不穿线，
  浅 / 暗 / 彩色容器内均无白块。bpmn-sample 的两条跨池消息流以
  `hollow-circle` + `hollow-triangle` + 虚线配套验收。
- 线身渲染路径按箭头尾部退让：空心三角 12、空心菱形 16.8、空心圆 8、ER 零或一
  20、ER 零或多 18，其余 0。退让只作用于 stroke / 镂空切分的输入，`points` 数据、
  命中检测、端点圆柄、段滑移与箭头 tip 坐标均不变。
- `insetPathEndsAsym` 边界：单段两端退让和 ≥ 段长时返回空（绝不反转方向）；
  多段默认每端最多收缩到首/末段长、不越相邻拐点；曲线（flatten 采样）按
  路径逐段退让（`crossCorners`），避免短采样弦钳制不足。
- 箭头始终绘制；首/末段过短由端点留隙与上述退让控制视觉挤压。线上文字
  镂空只切线身，不切箭头。

## 6. 线上文字

- `textRatio` 换算路径定位点（`pointAtRatio`）。
- **双击线身**在双击位置创建文字（双击点 → `ratioAtPoint`）；单击无编辑语义
  （单击是选中/段滑移/胶囊手势）。
- ratio 与首次内容写入合并落库（一个撤销单元）。
- 编辑经统一编辑会话接入（`lineTextEditor.ts` 为 descriptor 工厂）：
  ratio 锚定、镂空喂框、host 回调；空文本退出只清 text 不删线（`keep`）。
- 线上文字排版 override（fontSize/textColor）经 descriptor style 消费。
- 编辑态选框：透明底 + 功能蓝 1.5px 描边 + 圆角 6px + padding 6px 10px + 文字居中；
  宽度 max-content 自适应（min 60 / max 240）；编辑器中心对准锚点。
- 编辑期间 PIXI 文字隐藏（只留 DOM），镂空矩形按编辑器实测几何构造；
  空文字即断线，打字变宽即时跟随（`onFrameChange` 不等 34ms 节流）。
- 非编辑态镂空：文字 bbox + 4px padding。
- 编辑期手柄全收；退出后仍单选则恢复；二次进入光标落内容末尾。
- 线身镂空用分段 stroke（`slicePathExcludingRect`），不用 shader filter；
  虚线同理分段（`slicePathByDash`），相位跨拐点连续。
- 文字沿路径拖：按住文字沿路径拖动，ratioAtPoint 实时反算（钳制 0.05~0.95），
  preview 零模型写，松手单事务落库 textRatio；位移 < 4px 无操作。
- **文字位置**（`textSide`，specs/sequence-diagram §4.9；可选键，缺省 = 骑线镂空、
  旧文档逐字节不变）：`above` / `below` = 文字在线上方 / 下方，**不切线**。锚点单源
  `lineVmText.textAnchorOf(pts, style, 盒高)`——路径点沿法向偏移「盒高 / 2 + 4px」；
  法向 = 路径方向的左侧法向，路径朝左时翻转（近水平线段的「上方」恒为视觉上方，
  右→左画的消息与左→右同款；竖直线段退化为沿线一侧）。渲染、编辑框（`getRect`）、
  文字命中（`lineVmHit`）三处共用，各给自己的盒高：渲染与命中 = Text 实测高，
  编辑期 = 编辑器框高（编辑框没有 Text 节点）。时序图工具建的消息带 `textSide: 'above'`。
- 侧别文字的参照盒是字形盒（不外扩 4px）：留隙已经落在字形与线之间，再外扩盒边会
  压回线上，胶囊手柄拿它切路径会把整条线切没。胶囊因此回到路径中点口径。
- 操作栏「文字与标签」（线上 / 上方 / 下方 / 起点标签 / 终点标签）走
  `updateSelectedStyle`：「线上」的选项 id `on` 不是合法枚举值，由 `styleCommands`
  转写为 `textSide: undefined`（Yjs 对 undefined 不删键：键以 undefined 值留存，
  读回即缺省）；「起点标签 / 终点标签」也不是 `textSide` 合法值，由
  `styleCommands` 分流到 `LineService.enterEndLabelEdit`，不写样式字段。

### 6.1 两端标签（多重性）

- 数据：`startLabel` / `endLabel` 为 optional 纯文本（≤64，无 default，旧文档零迁移）；
  空串提交写 `undefined` 清理，不留空字符串。
- 锚点单源 `endLabelAnchorOf(pts, end, boxHeight, boxWidth)`：沿有效路径从起点
  （或终点反向）走 `d = min(24, totalLen * 0.22)` 取参考点与切向；沿视觉上方
  左侧法向偏移 `halfSpan + 6px`，其中
  `halfSpan = |uy| * boxWidth/2 + |ux| * boxHeight/2`——纯水平线退化为旧口径
  `boxHeight/2 + 6px`（逐像素不变），纯竖直线为 `boxWidth/2 + 6px`（标签内缘
  恒距竖线 6px，避开鸦爪/菱形）。屏幕系 y 向下，路径朝左（`dir.x < 0`）时翻转；
  竖直线段退化为沿线一侧（向下在右、向上在左）。`pts.length < 2` 或零长度时
  端点 + 默认法向偏移，不产生 NaN。渲染/命中用 sprite 实测宽（无画布时
  `estimateEndLabelWidth` 兜底），编辑框用 estimate 同源。
- 不切线、不镂空：标签不参与线身镂空切分，避免把端点附近短线段切碎。
- 渲染：两个惰性常驻 Pixi `Text`（11px，行高 11px，anchor 0.5）；默认色
  `defaultLineTextColor()`，per-实例 `textColor` 优先；无文字不创建/隐藏；编辑该端
  时隐藏对应 sprite。
- 命中：`hitTestLineEndLabel` 与 `endLabelAnchorOf` + sprite 实测宽高同源；`LineVm`
  的 `hitTestPoint` 并入标签盒——点标签先选中线，双击才进编辑。
- 编辑：双击已有标签，或操作栏「文字与标签」→「起点标签 / 终点标签」；plain 内核，
  `nodeKey = 'startLabel' / 'endLabel'`，与中部 HTML 标签互斥；Enter 提交、Esc 丢弃、
  点外 blur 提交；只读态不进编辑。

## 7. 交互流程

```
pointerdown（line 模式）
  → 悬停 widget 则吸附边锚点为起点；否则自由起点
  → 创建两点重合的临时线
pointermove
  → 实时更新 endNodeId/endJoin + 重算路由
pointerup
  → 起终点重合（< 4px）且非自环 → 删除（未拖出）；从 A 拖回 A → 紧凑自环落盘
  → 工具保持激活（Esc/V 切回）
```

- **拉线策略**（`ILineDrawPolicy`，`LineService.drawPolicyProbe` 注入；缺省 = 上面
  的既有流程）：时序图工具的消息种类要求两端落在轴宿主上——起点不在轴上不建线；
  拖动中终点钳到起点高度（自消息取指针高度，同轴纵向 < 8 不画环）；松手在另一条
  轴上 → STRAIGHT 两点直线、join 按方向归一，在同一条轴上且间距 ≥ 8 → ELBOWED
  自环，其余取消。草稿走非跟踪 origin（`'sequence-draft'`）**不入撤销栈**：落定 =
  非跟踪删草稿 + 跟踪事务建终线（一步撤销 = 建出这条消息），取消零痕迹
  （specs/sequence-diagram §4.4；消息路径在 `lineMessageDraft.ts`）。
  `freeEnds` 策略（时序图的分隔线）两端都落自由点：忽略控件命中，落定保留草稿首尾
  两点（不足 4px 取消），同样不入撤销栈；悬停不出连接点反馈。
- 编辑框首帧定位：富文本编辑器在会话开始时读一次 `getRect()` 定位、随后才量框高——
  `getRect` 依赖框尺寸的描述符（LINE 侧别文字）靠 `EditingService` 量到首帧框高后
  重取一次 `getRect` 并重定位（矩形没变不动，其余描述符零行为变化）。

- **自环**（`startNodeId === endNodeId !== null`）：显式环路，`routeSelfLoop`
  生成——同 join 出 U 形（锚点重合时按跨度 `max(80, 边长×0.5)` 展开在边内）、
  异 join 出矩形环（对边绕近侧车道、邻边走外角点）；全部线段轴对齐不自交。
  路由优先级：`pinned`（用户手滑）> 自环 > 常规 `routeElbow`。端点可重锚定、
  可拖段、可加箭头与标签；一端解绑退化为断头线；删除宿主节点两侧锚定同置
  null。

- 命中检测：8px（除以 scale）容差的逐段线段-点距离。
- 悬停 widget 显示四边中点连接点（lineAnchorIndicator），选中形状时四向连接点常显。
- 从连接点按下 = 建线实时跟随；点击（位移 < 4px）= quick-add：连线 + 默认矩形。
- quick-add 方向被已有形状占据 → 只建连线并选中；方向已有带线元素 → 新形状交替错开成列。
- 决策统一收口 `quickAddPlan`（hover 预览与点击共用的单一事实源）。

### 7.5 lineService 拆分

| 协作者                  | 职责                                                     |
| ----------------------- | -------------------------------------------------------- |
| `lineTextEditor.ts`     | 线上文字编辑 descriptor 工厂                             |
| `lineHoverOverlay.ts`   | 选中/hover 浮层四渲染件 + 探针快照                       |
| `lineQuickAdd.ts`       | 连接点手势 + quickAddPlan 单一决策                       |
| `lineAnchorFollow.ts`   | 模型→路由域（reattach/rerouteLine/previewFollow/unbind） |
| `lineEndpointDrag.ts`   | 端点重锚定/解绑手势                                      |
| `lineSegTextSlide.ts`   | 文字滑移 + 段滑移 waypoint 两个手势会话                  |
| `lineAxisAnchor.ts`     | 轴上几何 / 落点 / 拉线策略与预设（纯函数）               |
| `lineMessageDraft.ts`   | 有拉线策略时的终点 / 草稿路由 / 落定（消息路径）         |
| `lineAxisMessage.ts`    | 轴消息判定（纯派生）与端口平移（纯函数）                 |
| `lineAxisResize.ts`     | 轴宿主缩放后的端口重写（加长保高度）                     |
| `lineActionBar.ts`      | 连线操作栏样式项（含「文字与标签」选项表）               |
| `lineEndLabel.ts`       | 两端标签锚点/精灵/命中（不切线）                         |
| `lineEndLabelEditor.ts` | 两端标签 plain 编辑会话（进入/提交/退出/只读守卫）       |
| `lineArrowGeom.ts`      | 十一态箭头几何/绘制 + 线尾退让（纯几何与 PIXI 绘制）     |
| `lineStroke.ts`         | 线身描边：直线 / ELBOWED 圆角 / 虚线切分                 |

## 9. 挂账

- ELBOWED 内部拐点手柄（拖拽正交保形 + pinned）与段滑移并存；「线不可整体
  拖动」边界维持——拐点编辑不改锚点，整体平移仍只能随锚定节点。
  **隐藏中间拐点**（拐点多时折叠展示）仍挂账。
- 旋转件参考线/等间距排除、awareness 框恒 AABB。
- 时序图相关的存量：轴悬停圆点未按 vpScale 补偿（与全部连接点同款）；选中消息的
  段胶囊贴着标签下沿（密度）；悬停重画只画点不画角，已选 ELBOWED 线的四角手柄在
  悬停期间消失；缩放后选区框不重同步。`hitWidget` 容差环在 FRAME 内部空白拾到
  FRAME 是容器底座的既有行为，通用连线在容器内空白起线照旧——消息手势下只收起
  悬停反馈（`requireAxisTargets`）。

## 10. 交互能力

### 10.1 样式

- ActionBar 线型/箭头/颜色切换（popover 多级控件，docs/12 §5）。
- 十一态箭头：开/实心/菱形 + 空心三角/空心菱形/空心圆 + ER 四种鸦爪；虚线、
  线宽四档 1/2/4/8。
- 选中态：端点圆点（实心蓝 + 白描边）、段中点蓝条胶囊、hover 放大。

### 10.2 选中态

- 单选连线不画 bbox 选区框（points bbox 对 U 形线会框住空区）。
- 多选含线仍画 union 框；ActionBar 定位走独立 `getSelectionBounds`。
- hover cursor：端点 grab / 段条 move；轴消息线身（距两端 > 12 屏幕 px）`ns-resize`，
  其余 STRAIGHT 线无光标。

### 10.3 拖段体验

- 拖拽范围 = `segmentBodyGrabbable` 单源判定（拍板）：**近形带 =
  距锚定端点 ≤ 30 屏幕像素**（`NEAR_SHAPE_GRAB_SCREEN`，缩放感知）内不响应
  拖拽——无胶囊手柄、无 hover 高亮与光标、按下无反应；带外照常可拖（长首/
  末段远端、唯一段中点 = 真正的线身中段）。段长 < 30 世界像素（NODE_MARGIN）
  的**锚定侧**段整段近形（走廊短段恒拒，缩放兜底杜绝斜连；自由端短段不受限）。
  自由端相邻段（含短段）、中段恒可拖；端点圆点自身的拖拽（换边重锚定/拖离解绑）
  不受影响。锚定侧带外可拖路径均为正交拆段（长段几字形/唯一段拆五点）；
  自由端侧首/末段（非唯一段）短段仍走斜连退化，自由唯一段仍拆五点正交。
- 可拖段：线身任意点按住即拖所在段；hover 与按下共用「距段线身最近段
  ≤ 8 屏幕像素」口径。
- 方向光标：水平段上下拖（ns-resize）、垂直段左右拖（ew-resize），光标指拖动方向（法向）。
- 唯一段拆五点：两端保持 + 拆 `[a, a+stub·dir, +off·n, +off·n, b−stub·dir, b]`，
  全程正交；offset=0 时 mergeCollinear 清回原形。
- 自由端侧首/末段（非唯一段）两档：长段（≥ 30）拆几字形保正交；短段斜连
  退化（端点保持、拐点平移求交）；唯一段走上方拆五点。
- 段滑移落库 `{points, pinned:true}`；端点重锚定/切回 ELBOWED 时复位 pinned
  （切到直线/曲线不动 points 与 pinned）。
- 两端视觉留隙：`LINE_END_GAP = 5` 世界像素；stroke/箭头/镂空走收缩后视觉路径，
  线身再按箭头尾部退让（空心/ER 带圆不穿线）；points/命中/段滑移/hover/文字
  ratio 语义不动。
