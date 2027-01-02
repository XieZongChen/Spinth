# 连线、锚定、正交避障路由与标签

## 1. 功能定位与数据模型

连线（`LINE`）承载流程图流线、网络链路、时序图消息与分隔线、UML/ER 关系线及 BPMN 三类流型。核心约束：**普通连线不可整体拖动或缩放**（交互 = 拖端点重锚定、拖段滑移、拖拐点、随锚定节点移动、样式切换）；唯一平移例外为时序图**轴消息**（两端锚在生命线轴上，可沿轴上下平移）。

```ts
const LineArrowSchema = z.enum([
  'none',
  'arrow',
  'solid',
  'diamond',
  'hollow-triangle',
  'hollow-diamond',
  'hollow-circle',
  'er-one',
  'er-zero-one',
  'er-many',
  'er-zero-many',
]);

// 核心数据字段（全部扩展能力 optional 零迁移）
// points: [number, number][]
// startNodeId / endNodeId, startJoin / endJoin ('top' | 'right' | 'bottom' | 'left')
// startPort / endPort (0..1，缺省 0.5 边中点)
// lineType: 'STRAIGHT' | 'ELBOWED' | 'CURVE'（新线默认 ELBOWED）, pinned: boolean
// color (新建默认 #64748b，schema 兜底 #4b5563), strokeWidth (1/1.5/2/4，新建默认 1.5，schema 兜底 2), dashed, startArrow (none), endArrow (新建默认 solid，schema 兜底 arrow)
// text, textRatio (0..1，缺省 0.5), textSide?: 'above' | 'below'
// startLabel?: string, endLabel?: string, fontSize?, textColor?
```

- **缺失/非法 `points` 的恢复容错**：schema 清洗删除非法 `points` 后，`LineModel.initializeY` 经 `linePoints.normalizeLinePoints` 将其收敛为有限数值点对数组（尽量保留仍可用的点对，无有效点则为空数组）；`toPoints` / `effectiveLinePts` 与折线退化（空或单点路径不进入曲线采样）、渲染、包围盒、端口分散与被动避障预筛统一对空几何降级（不绘制、零包围盒或跳过重算）。模型初始化自愈事务（`REPAIR_ORIGIN`）已体现在 VM 初始快照中，不再作为增量投影覆盖 VM 状态。

## 2. 锚定体系与跟随

- **锚点单源（`IBaseWidgetVm.getAnchorPoint(join, t?, geom?)`）**：
  - 基类按 bbox 边线性插值（θ 感知，`t` 缺省 `0.5`）；
  - `ShapeVm` 覆写为**轮廓交点**（`shapeOutline.outlineAnchor`——从 bbox 边点朝形心与轮廓折线求交，消除菱形/三角形/圆柱/文档等非矩形形状的浮空锚点）；
  - `SymbolVm` 锚点限定在**图形区四边**，不落入下方标签带；
  - 传入权威 `geom` 时绕过未刷新 VM 投影，防止几何命令后急切重路由产生幻影撤销项。
- **轴锚定与条边让位**：生命线（`LIFELINE`）实现 `getAxisAnchor` 探针，四边 join 的 `t` 均为轴上高度比例（4 位小数精度）；当该高度存在绑定激活条时，锚点 x 额外让出条半宽使箭尖紧贴条边，否则停在轴边留隙处（详见 [sequence-diagram.md](../04-widgets-and-diagrams/sequence-diagram.md)）。
- **同边多线智能分组（`linePortSpread.ts`）**：同一锚边（锚边长 `>= 48px`）上未显式写入 `startPort / endPort` 的多条非自环连线按「方向（进/出）+ 虚实线型 + 该端箭头」判定样式签名——**同类汇合**于边中点 `0.5`（清爽总线感），**异类收紧分开**于边中段（如 2 条在 `0.34 / 0.66`，按对端正交中心坐标升序分配，防端头叠糊并消除交叉）；显式拖动端点写入的 `port` 与轴宿主（`LIFELINE`）豁免，不污染 Yjs 字段。
- **悬停与连线拾取**：`isConnectionTarget() === false` 的控件（如 `ACTIVATION`）透传给下层宿主；悬停普通控件显示四向轮廓外移连接点（外移 24 屏幕 px，与真实锚点同源），悬停轴宿主在轴上指针高度显示单点（且无 quick-add 资格）。
- **节点移动与删除联动**：宿主状态变更经微任务合并重算关联线；拖离宿主将 `nodeId/join` 置 null 转为自由端；删除宿主节点时同捕获窗内将对应端解绑且保持原 `points`（形成断头线，可经右键「清理悬空连线」一键单事务删除）。
- **拖拽 / 缩放期实时跟随**：拖动（含容器级联子元素——移动集合取 `selector.previewIds`）与缩放（单选、多选一致）期间，锚定线按预览几何重算、只重绘视觉（零 Yjs 写）；松手由 `LineAnchorFollowService` 订阅 `selector.dragCommitted$` 与 `rectEditor.resizeCommitted$ / rotateCommitted$` 后经 `reattach` 写入真值并覆盖预览，与手势同一次撤销。
- **第三方障碍被动重算**：被拖动的控件不是某条线的端点、但作为实体障碍挡进或让开该线的避障查询盒（或该线已是多点绕行形态）时，预览与落库都重算该线（`samePoints` 同值守卫保证未受影响的线零写入），障碍拖开即恢复直通。

## 3. 正交避障路由、自环与曲线

### 3.1 `ELBOWED` 全局避障路由

路由优先级：`pinned` 正交保形（`routePinnedElbow`）> 自环（`routeSelfLoop`）> 常规正交避障（`routeElbow`）。

1. **走廊生成与择优**：两端沿 `join` 法向按三级 margin（30 / 60 / 90）生成走廊点，构建两轴交点与同侧对开中线走廊候选；过滤穿过两端节点及第三方障碍的候选（内缩 0.5 判交，锚点边界放行）；按「不穿障碍 > 拐点最少 > 总长最短」择优，全阻挡时退回首候选保证连通。
2. **第三方障碍采集（`collectRouteObstacles` 单源）**：取两端点外扩 `OBSTACLE_PAD = 120` 内的候选，排除 `LINE` / `PEN`、两端节点以及 `isRouteObstacle() === false` 的豁免项（无填充 `SHAPE` 区域框、`LIFELINE`、`ACTIVATION`），旋转件取保守外接矩形，按中心距取前 `MAX_OBSTACLES = 32`；五路（跟随/重路由/预览/拉线/端点拖拽）共用。
3. **路径整形与圆角**：`mergeCollinear` 清理共线邻点，`absorbTinyJogs` 吸收内部微小抖动拐，逐拐点绘制 `R10` 二次贝塞尔圆角。
4. **切回 `ELBOWED`**：从直线/曲线切回折线时，在同事务内按当前两端锚点全路径重路由（自由线不重路由）；切到直线/曲线不改 `points`。
5. **`pinned` 正交保形（`routePinnedElbow`）**：用户手滑段/拐点后落 `pinned: true`；锚定宿主移动时按用户通道保形——两端重贴锚点，起点侧只沿通道轴滑动首拐点、终点侧对称，中间手滑通道坐标逐字节保留；首段轴与 join 法向异轴（宿主旋转 90°）时先沿法向外伸 `NODE_MARGIN` 走廊段再垂直接入通道。任一前提被破坏（结果含斜段、首/末段与 join 法向点积 `<= 0`、进入段短于 20、路径穿过宿主内部）即回退自动路由，并在同一 `model.update` 写 `points + pinned: false`（与拖拽落库为同一步撤销）；手势预览期只换视觉。
6. **恢复自动路由入口**：单选「`ELBOWED` ∧ `pinned` ∧ 已锚定」的线，线型面板追加「恢复自动路由」项（复用 `updateSelectedStyle` 通道，`styleCommands` 分流到 `rerouteLine`）；双击线内部拐点（8 屏幕 px 容差）同样单事务重路由并刷新手柄，都不打开文字编辑器。
7. **对向锚边方位反转自动翻面（`flipOppositeJoins`）**：`right↔left` / `bottom↔top` 折线在两端宿主越到彼此另一侧（越过 `NODE_MARGIN`）时自动对调 `startJoin / endJoin`，并按新 join 重取两端锚点；仅限非 `pinned`、双端锚定且不同节点、无显式 `port`、两端都不是轴宿主与分支节点（菱形 / BPMN 网关）的线——保护时序图消息与流程图/BPMN 条件分支的出线语义。

### 3.2 紧凑自环（`startNodeId === endNodeId`）

- 同 join 出 U 形环（锚点重合时按跨度 `max(80, 边长 × 0.5)` 展开）；异 join 出轴对齐矩形环（对边绕近侧车道、邻边走外角点）。
- **同边多自环嵌套**：同边 n 条自环按 id 字典序赋予跨度倍率 `1..n`，内环嵌外环分层不重叠。

### 3.3 曲线（`CURVE`）

由 `curveControlPoints` 生成三次贝塞尔（控制臂长 = 两端距 × 0.4，锚定走廊点自然提供边法向切线形成 S 弯），经 `flattenCurve` 采样 24 段折线复用命中、文字锚定、箭头切线与虚线管线；曲线无段滑移语义。

## 4. 十一态箭头族与线尾退让

首尾独立支持 11 种箭头（新建默认 `start = none`、`end = solid`，`LineSchema` 兜底 `end = arrow`），绘制与退让集中在 `lineArrowGeom.ts`：

| 类别    | 枚举值                                                 | 语义与几何要点                                                                                   | 线身尾部退让    |
| ------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | --------------- |
| 基础    | `none` / `arrow` / `solid` / `diamond`                 | 无 / 开放箭头（±25.7° 长 10）/ 实心三角 / 实心菱形（14×7，组合）                                 | 0               |
| 空心族  | `hollow-triangle` / `hollow-diamond` / `hollow-circle` | 继承与实现（12×12）/ 聚合（16.8×8.4）/ BPMN 消息流起点（R4 圆）；仅 stroke 不 fill，内部真正透明 | 12 / 16.8 / 8   |
| ER 基数 | `er-one` / `er-zero-one` / `er-many` / `er-zero-many`  | `\|\|` / `o\|` / `\|<` / `o<`；鸦爪贴实体端张开，带圆态圆内不穿线                                | 0 / 20 / 0 / 18 |

- 两端视觉基础留隙 `LINE_END_GAP = 5` 世界 px；随后应用 `arrowTailInset`（`insetPathEndsAsym` 防止单段过短反转，曲线支持跨采样段退让）。所有退让仅作用于线身渲染与镂空，不改变 `points` 数据、命中区与箭头 tip 坐标。

## 5. 线上文字与两端多重性标签

### 5.1 中部文字与侧别（`text` / `textRatio` / `textSide`）

- **入口与交互**：双击线身按双击位置反算 `textRatio` 进入 TipTap 编辑（空退出只清文字不删线；`pinned` 折线双击内部拐点改为恢复自动路由，见 §3.1）；按住已有文字沿路径拖动可实时更新 `textRatio`（钳制 `0.05..0.95`，松手单事务落库）。缺失或非有限的 `textRatio` 按 `0.5` 路径中点定位，画布与编辑框同源。中部文字在画布按纯文本渲染，画布与编辑框统一按 `220px` 自动折行，不提供富文本格式条。
- **骑线镂空与轻胶囊底衬（缺省 `textSide === undefined`）**：非编辑态按文字 bbox 外扩非对称呼吸边距（左右 `7px`、上下 `3px`）并绘制画布同色半透明圆角胶囊底衬（跨容器边框/泳道线保持清晰），编辑态按实时编辑器框经 `slicePathExcludingRect` 分段镂空线身（不切箭头）；虚线同理按 `slicePathByDash` 保持跨拐点相位连续。默认字色浅色 `#334155` / 深色 `#cbd5e1`。
- **侧别定位（`textSide: 'above' | 'below'`）**：不切线，由 `textAnchorOf(pts, style, boxHeight)` 沿视觉上方左侧法向（路径朝左时自动翻转）偏移 `boxHeight / 2 + 4px`；渲染、编辑框与命中三处同源（时序图消息默认 `above`）。

### 5.2 两端标签 / 多重性（`startLabel` / `endLabel`）

- optional 纯文本（≤64，空提交写 `undefined` 清理），不切线、不镂空，字号固定 11px。
- 锚点单源 `endLabelAnchorOf`：沿有效路径距起/终点 `min(24, totalLen × 0.22)` 处沿视觉上方左侧法向偏移 `halfSpan + 6px`（兼容水平线与竖直线避开鸦爪/菱形）。
- 双击已有标签或经 ActionBar「文字与标签」→「起点标签 / 终点标签」进入 `plain` 内核编辑（与中部文字互斥）。

## 6. 交互手势：创建、Quick-Add、段滑移与拐点

### 6.1 拉线创建与策略注入（`ILineDrawPolicy`）

- 默认拉线：按下吸附悬停锚点或自由起点 → 拖动实时更新终点与路由 → 起终点重合（`< 4px`）且非自环则取消删除，否则落盘并保持连线工具激活。
- **策略注入（`LineService.registerDrawPolicy`）**：各复合工具在构造期向 `LineService` 注册 LIFO 绘制策略提供器（仅当前工具模式生效，栈顶非空策略优先、返回句柄释放）；支持时序图消息（必须落轴、高度锁定、非跟踪草稿不入 undo 栈）、时序图分隔线（`freeEnds` 忽略控件命中）及 UML/BPMN 关系预设（`presetOnly` 仅套样式走常规落定）。

### 6.2 连接点 Quick-Add 与多态目标

从悬停连接点按下并拖动 = 拉线；轻点（位移 `< 4px`）= 触发 `quickAddPlan`（hover 预览与点击同源决策）：若目标方向已被占则直接连线，否则新建目标控件并交替错开成列；落定触发 `LineAnchorFollowService.reattachAll()` 全量重排并在微任务收尾 `stopCapturing()`，确保一次 quick-add（建控件 + 建线 + 重路由）严格为一个撤销单元。

目标控件的类型、尺寸与连线样式由纯函数 `resolveQuickAddSpec`（`quickAddProviders.ts`）按源控件数据单源决定，`targetSize` 同时驱动幽灵矩形与落库尺寸（预览即结果）：

| 源控件                                        | 目标控件                                                                                                                                                                                                                     | 连线样式                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 普通 `SHAPE`（显式样式）                      | 同尺寸 `SHAPE`，完整继承 `color / fill / borderColor / borderWidth / borderStyle / fontSize / textColor`；`rect` / `round-rect` 继承形状类型，菱形/椭圆/胶囊等特殊型回落 `round-rect`（无显式 `color` 时保持默认 `#e8f0fb`） | 实心箭头                       |
| BPMN 事件/网关/任务                           | `140×72` 白底柔和灰框圆角任务（`round-rect`，不复制 badge）                                                                                                                                                                  | 顺序流（实线 `solid`）         |
| UML 类框（`COMPARTMENT.variant === 'class'`） | 同宽双空栏类框（`header: 'Class'`、`sections: ['', '']`，继承底色/边框）                                                                                                                                                     | 开放箭头                       |
| ER 实体表（`variant === 'entity'`）           | 同宽 ER 表（`header: 'table_name'`、`sections: ['PK id : bigint']`，继承底色/表头色）                                                                                                                                        | ER `1:N`（`er-one → er-many`） |
| 网络 `SYMBOL`                                 | 同尺寸同种类符号（继承 `color`，标签留空）                                                                                                                                                                                   | 开放箭头                       |
| `STICKY`                                      | 同尺寸同底色便签（文本留空）                                                                                                                                                                                                 | 开放箭头                       |

- **结束事件不出出边 Quick-Add 点**（`SymbolVm.canQuickAdd()` 经 `isBpmnEndEvent(symbol)` 判定）：`bpmn-end-event` 没有后续活动，仍可手动拉关联/消息虚线。
- **键盘四向连续建图**：单选具备 Quick-Add 资格的未锁定控件时，`Mod+Alt+方向键` 从对应边触发同一条管线（建线 + 建/连件 + 选中 + 视口边缘跟随），与点击连接点共用 `targetSize` 与落定收口；`Enter` 进文字编辑、`Esc` 退回选中态即可纯键盘连续出图。
- **同池/跨池智能流型**：BPMN 场景（BPMN 流工具 / 显式 BPMN 图元 / 两个不同的多泳道池）在拉线落定与端点重锚定时自动选用顺序流或消息流，普通容器之间的连线不受影响（判据与 `bpmnValidate` 规则 1/2 同源，见 [bpmn.md](../04-widgets-and-diagrams/bpmn.md) §2.4）。

### 6.3 选中态、近形禁拖、段滑移与拐点手柄

- **选中视觉**：单选连线不画 bbox 选区框，显示端点圆柄、ELBOWED 内部拐点方块柄（6 屏幕 px）及可拖段中点蓝条胶囊。选中态的完整有效路径下方叠一条 `4 / vpScale` 宽、alpha 0.28 的圆头圆角功能蓝开放线（先于拐点方块与胶囊绘制）；命中优先级：端点（12px）> 拐点（8px）> 段胶囊/线身（8px）。
- **近形禁拖（`segmentBodyGrabbable` 单源）**：距锚定端点 `<= 30` 屏幕 px（`NEAR_SHAPE_GRAB_SCREEN`）以及锚定侧长度 `< 30` 世界 px 的走廊短段禁止拖线身（无胶囊、无 hover 光标、按下无响应），防止贴图形短段被拖成斜线；自由端相邻段与锚定侧带外长段/唯一段中段可拖，且端点圆柄拖拽不受影响。
- **段滑移与拐点编辑**：
  - 唯一段带外拖拽拆为五点正交路径；长首/末段拆几字形保正交；自由端短段允许斜连退化；
  - 拖内部拐点同步联动同轴邻点，保持相邻两段正交且首末锚点段不动；
  - 落库统一写 `{ points, pinned: true }`；端点重锚定、切回 `ELBOWED`、ActionBar「恢复自动路由」与双击内部拐点时复位 `pinned`（各自单事务）。

## 7. 模块职责与挂账

`packages/core/src/widgets/line/` 按子域拆分为 `route/`（走廊路由、`linePinnedRoute` 保形、`lineJoinFlip` 翻面、`lineFollowPolicy` 跟随策略、箭头几何、描边）、`anchor/`（`lineAnchorFollowService` 跟随编排、`lineRouteSolver` 单线重算、轴锚定、轴消息、缩放重写）、`draw/`（拉线会话、消息草稿、quick-add）、`handles/`（端点/拐点/胶囊数学）、`hover/`（浮层与 hover 判定）与 `text/`（中部与两端标签编辑、滑移）。挂账项：多拐点中间折叠展示。
