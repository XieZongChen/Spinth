# 04 — 控件系统：Model / Vm / Service 三件套

## 1. 设计目标

- 新增控件不改引擎：三件套 + 注册，dataEngine/vmEngine 零改动。
- VM 是数据驱动的投影：`(model 数据, VM state) → PIXI 树`，不缓存业务数据。
- 生命周期统一：创建、更新、销毁走同一条路径。
- 契约先行：schema 在 `types/widget.ts` 声明，类型与运行时校验同源。

## 2. 三件套契约

### Model（数据层）

```ts
class ShapeModel extends BaseModel<ShapeData & IRect> {
  protected readonly schema = ShapeSchema;
  readonly capabilities = { ... };

  initialize(data): Y.Map;      // 本地新建
  initializeY(yData): void;     // 恢复/远端：补 rect、消毒、绑定
  update(patch): void;          // 合并 → clamp → schema 校验 → DataProcessor
  toJSON(): ShapeData & IRect;  // 实时投影
}
```

- `capabilities` 由控件自声明，交互层通过 `WIDGET_REGISTRY` / `TYPES_WHERE` 查询。
- 几何字段不进入 schema 主对象，统一存 yRect；`toJSON()` 摊平为 x/y/width/height。
- 新能力字段一律 `optional()` 零迁移：老文档缺字段时消费侧 `?? 缺省`
  （如形状 borderColor/borderWidth/fill、线 startPort/endPort），渲染逐字节不变。
- 视图偏好（主题、网格吸附开关）不入 Model/文档：经 localStorage 持久化 +
  服务流广播（`gridSnap$`/`setGridSnap`），只门控落点量化。

### Vm（视图层）

```ts
class ShapeVm extends BaseWidgetVm<ShapeData & IRect> {
  readonly root = new Graphics();
  readonly type = 'SHAPE';

  protected onModelUpdate(): void; // setModel 后订阅 model / rect
  render(prev, next): void; // 全量重绘 root
  hitTestPoint(p): boolean;
  hitTestRect(r): boolean;
  getBounds(): IRect; // 世界 AABB（旋转感知）
  getLocalRect(): IRect; // 未旋转数据矩形
}
```

- `setState(next, local)`：deep diff → 微任务合批 → `render(prev, next)` →
  `onStateChanged$.next({ diff, local })`。
- 广播必须在渲染完成后发出；订阅者读 `getBounds()` 恒为新帧（docs/14 规则 2）。

### Service（交互层）

```ts
class ShapeService extends DragCreateServiceBase {
  protected readonly scope = 'shape';
  protected readonly defaultSize = { width: 120, height: 80 };
  protected readonly minDraftSize = { width: 8, height: 8 };
  protected createWidget(x, y, w, h): string;
}
```

- 创建型工具（shape/sticky）继承 `DragCreateServiceBase`：down 记起点 → move 过阈值
  建草稿并跟手 → up 收尾；子类只声明 scope / 默认尺寸 / 阈值语义 / createWidget。
- 多图元工具（sequence / uml / bpmn）：一个 `CursorMode` 只能注册一组处理器——
  `SequenceService` / `UmlService` 是各自模式的唯一注册者，其 `handlers` 逐成员
  转发到当前图元的服务；图元服务照常继承基类但不注册（`LifelineService.initialize()`
  抛错防误调）；消息种类（同步 / 异步 / 返回）转发到 `lineService.drawHandlers` 并
  注入该种类的拉线策略（specs/sequence-diagram §7.1）；UML 关系的 10 种预设走同一
  管线，仅以 `presetOnly` 标记「只套样式、普通落定」（specs/uml-er §5）。
- 单击与拖拽画图的分界：默认为位移 ≥ 10 屏幕 px（欧氏距离，每帧按缩放换算；与
  docs/05 §4.1 起拖阻尼 `DRAG_TRACTION_SCREEN` 同值）。低于分界一律按单击收尾
  （shape/sticky 一致）：默认尺寸、以**按下点**为中心、仅划撤销边界，不选中、工具
  保持激活（可连击放置）；拖拽画图松手选中新件并回选择工具。sticky 仅分界覆写为
  两轴各 ≥ 24 屏幕 px，回缩冻结。
- 非创建型交互（pen/line/text/eraser）自行 `registerGlobalEventListener`。
- 工具默认参数是 Service 会话态（不落库、不持久化）：shapeType、lineType、penColor、
  stickyColor、fontSize、eraserRadius、时序图图元种类（sequence kind）。SDK 聚合为 `defaultToolOptions$` +
  `setDefaultToolOption(tool, key, value)`；ActionBar / ToolFlyout 同源消费。

## 3. 注册表与组合根

```ts
// types/widget.ts：schema + capabilities 单源
export const WIDGET_REGISTRY = {
  SHAPE: { schema: ShapeSchema, capabilities: { ... } },
  TEXT:  { schema: TextSchema,  capabilities: { ... } },
  LINE:  { schema: LineSchema,  capabilities: { ... } },
  PEN:   { schema: PenSchema,   capabilities: { ... } },
  STICKY:{ schema: StickySchema,capabilities: { ... } },
  MIND_MAP: { family: 'tree', schema: MindMapSchema, capabilities: { ... } },
  ORG_CHART: { family: 'tree', schema: OrgChartSchema, capabilities: { ... } },
  IMAGE: { schema: ImageSchema, capabilities: { ... } },
  SYMBOL: { schema: SymbolSchema, capabilities: { ... } },
  FRAME: { schema: FrameSchema, capabilities: { ... } },
  LIFELINE: { schema: LifelineSchema, capabilities: { ... } },
  ACTIVATION: { schema: ActivationSchema, capabilities: { ... } },
  COMPARTMENT: { schema: CompartmentSchema, capabilities: { ... } },
} as const;
```

- `WIDGET_RUNTIME`（widgetRuntime.ts）：组合根装配 Model/Vm 的 token + 工厂单源；
  `WidgetDataUnion` 直接从 `WIDGET_REGISTRY` 派生（类型注册表 = schema 域 + 运行时域各一处）。
- 唯一构造入口 `createBoard()`（createBoard.ts）：内部 `new BoardSDK()` 后返回公开投影，
  类不导出到包入口；`BoardSDK.initialize` → `composeBoard` 显式注册 token、构造服务、接线事件。
- 新增类型只扩展注册表与三件套，不改 dataEngine/vmEngine 的分发逻辑。
- `BoardSDK` 携门面基类 `BoardFacade`（boardFacade.ts）：17 条输出流 getter 与
  31 条纯命令委托在基类，服务字段/生命周期/查询留在 `BoardSDK`——对外形状
  不变（继承成员仍在实例上）。

## 4. 能力位

`rotatable / groupable / resizable / movable / selectable / keepRatio / editable /
referenceable / erasable`

`keepRatio` 仅 IMAGE 置 true：手柄缩放按住 Shift 时锁定宽高比，普通拖拽自由
缩放（docs/05 §4.4）。其余能力位的消费点与语义见 `types/widget.ts` 注释。

注册表每项含 `family: 'widget' | 'tree'`（docs/22 §1）：family 是引擎层
唯一判据（vmEngine 查询豁免 / culling 豁免 / selector 节点拖拽分流走
`isTreeWidgetType()`）；树种类差异在 `widgets/tree/registry.ts` 的
`TREE_KINDS`（编译锁：键集 ≡ family 'tree' 类型集）。

| 类型        | 旋转 | 编组 | 缩放 | 可编辑 | 参考线 | 橡皮 |
| ----------- | ---- | ---- | ---- | ------ | ------ | ---- |
| SHAPE       | —†   | ✓    | ✓    | ✓      | ✓      | —    |
| TEXT        | —†   | ✓    | ✓    | ✓      | ✓      | —    |
| STICKY      | —†   | ✓    | ✓    | ✓      | ✓      | —    |
| IMAGE       | —†   | ✓    | ✓    | —      | ✓      | —    |
| SYMBOL      | —    | ✓    | ✓    | ✓      | ✓      | —    |
| FRAME       | —    | —    | ✓    | —*     | ✓      | —    |
| LIFELINE    | —    | ✓    | ✓    | —*     | ✓      | —    |
| ACTIVATION  | —    | ✓    | ✓    | —*     | ✓      | —    |
| COMPARTMENT | —    | ✓    | ✓    | —*     | ✓      | —    |
| LINE        | —    | ✓*   | —    | —      | —      | —    |
| PEN         | —    | ✓    | ✓    | —      | —      | ✓    |
| MIND_MAP    | —    | —    | —    | —      | —      | —    |
| ORG_CHART   | —    | —    | —    | —      | —      | —    |

- LINE 类型级可组，锚定态由 `groupOps` 运行时判定。
- FRAME（specs/container-frame）：不可编组（几何归属与选择聚合两套语义不混用）；
  标题走自有 plain 内核会话（`editable: false`，同 LINE 线上文字先例——不走
  统一编辑会话通道）；命中 = 标题带 ∪ 边框环（内部空白不命中，docs/05 §3）。
- LIFELINE（specs/sequence-diagram）：标签走自有 plain 内核会话（`editable: false`，
  FRAME 同款）；命中 = 头框 ∪ 轴带（§8.5）；缩放经 `constrainResize` 探针整形
  （docs/05 §4.4）；避障豁免（docs/08 §4）；不带 `parentId`（不进容器，docs/02）。
- ACTIVATION（specs/sequence-diagram）：能力位与 LIFELINE 相同；命中 = 条身（外扩
  2 世界 px）；缩放只改高度（`constrainResize` 锁宽 + `resizeAxis` 探针只沿纵轴吸附，
  docs/05 §4.4）；不作连线目标、避障豁免（docs/08 §3）；不带 `parentId`。
- COMPARTMENT（specs/uml-er §4）：类框 / ER 实体表双变体；逐栏走自有 plain 会话
  （`editable:false`，FRAME 标题先例）；可缩放（`constrainResize` 下限 140×72）/
  可编组 / 可参考线；不旋转、不保持比例、不擦除。
- † `rotatable` 是旋转手柄入口闸门（唯一消费点 rectEditorService）。SHAPE/TEXT/
  STICKY/IMAGE 四类支持 rotation 数据，入口暂时隐藏而置 false；渲染/命中/缩放/
  锚定等数据能力保留，恢复 = 四类改回 true（docs/05 §8）。SYMBOL 无 rotation 字段、
  能力位恒 false，不属于上述四类。

## 5. BaseVm / VmEngine

```
setState(partial)
  → 合并进 batchState
  → 微任务合批
  → forceUpdate:
      shouldUpdate → beforeUpdate → 赋值 state → render(prev, next) → afterUpdate
      → afterUpdate 发出 onStateChanged$（渲染完成后才广播）
```

写前 diff（`BaseWidgetVm.setState`）的基准是「已应用 state + 待合批 partial」：微任务
未跑时 `state` 仍是上一帧，只对它比较会把同一 tick 内「写回已应用值」的 partial 判成
同值丢弃，合批后 state 停在前一条而文档已变。diff 为空才跳过合批。

```
VmEngine.initialize():
  dataEngine.onModelCreated$ → resolve(vmTokens[type]) → vm.setModel(model)
                            → vm.root.zOrder = data.zOrder → viewport.addWidget(root)
  dataEngine.onModelRemoved$ → viewport.removeWidget(roots) → vm.onRemoved$
```

- 空间查询：`getVmByPoint / getVmByRect` 先空间索引粗筛，再各 VM hitTest + zOrder 排序。
- MIND_MAP 的节点借所在 map 的 zOrder；节点级选中走焦点体系（docs/11）。

## 6. ActionBar schema

- Model 不再暴露属性面板描述；core 产出纯数据 `IActionBarSchema`
  （kind/label/options/disabled），react 统一承载样式与交互。
- 支持单选/多选/脑图焦点；多选几何命令八键（对齐六向 + 分布两向）在 schema 生成处
  按可移动参与数表达禁用态。
- 按类型的样式项可以拆在控件模块里（`buildActionBarSchema` 的分支只留一行委托）：
  容器 `frameActionBar.ts`、连线 `lineActionBar.ts`、生命线 `lifelineActionBar.ts`。
- 详细 UI 规格见 docs/12 §4；命令实现见 `boardCommands.ts`。

## 8. 控件清单

| 控件        | 说明                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SHAPE       | 20 型形状（四基础 + 16 扩展），图形内文字，默认 rect                                                                                                               |
| STICKY      | 便签，共享文本测量/渲染管线                                                                                                                                        |
| TEXT        | 富文本，三态模型（docs/07）                                                                                                                                        |
| LINE        | 直线/正交/曲线，锚定、箭头、线上文字、quick-add（docs/08）                                                                                                         |
| PEN         | 画笔，60ms 采样，points 增量写                                                                                                                                     |
| IMAGE       | 图片，本地资产引用 + 失败回退 data URL（docs/19）                                                                                                                  |
| SYMBOL      | 符号：内置矢量图标 + 外置单行标签（§8.4，specs/symbol-widget）                                                                                                     |
| FRAME       | 容器：标题带 + 背景 + 边框，子元素 parentId 归属/级联（specs/container-frame）；可选 lanes 多泳道（specs/bpmn.md §3，§8.10）；也是时序图组合片段的预设底座（§8.8） |
| LIFELINE    | 时序图生命线：参与者头（矩形 / 小人）+ 竖直虚线轴（§8.5，specs/sequence-diagram）                                                                                  |
| ACTIVATION  | 时序图激活条：贴在生命线轴上的恒宽细条，随生命线走（§8.7，specs/sequence-diagram）                                                                                 |
| COMPARTMENT | 分栏控件：UML 类框（构造型 + 标题 + 1~3 栏）/ ER 实体表（表头 + PK/FK 字段行），逐栏 plain 编辑（§8.9，specs/uml-er）                                              |
| MIND_MAP    | 脑图，节点级选中/拖拽重排/快捷键（docs/11）                                                                                                                        |
| ORG_CHART   | 组织架构图，层级对齐布局/正交总线/折叠（docs/22）                                                                                                                  |
| ERASER      | 纯工具型，无 Model/Vm；只擦 PEN，分段擦除（§8.1）                                                                                                                  |

### 8.1 橡皮

- 语义：分段擦除，只擦 PEN 笔画；扫过部分消失，剩余分段保留（交点级边界）。
- 手势：按下拖拽扫过；点击擦单点圆；Esc/V 退出；拖动中 Esc = undo 本手势且不切模式。
- 半径：屏幕 10px 默认 ÷ vpScale；`[ ]` 步进 4，钳制 4–40。
- 落库：一个事务三分支——全擦删 / 剩一段 setPoints / 多段原设首段 + 新建其余；
  undo 靠 captureTimeout 窗口合并为一步。
- 切割数学：`common/geometry.eraseStrokeAgainstSweep`，纯函数带单测。

### 8.2 形状 20 型

- 形状类型由 `SHAPE_TYPE_OPTIONS` 单一源维护：四基础型 + 流程图/工程图扩展，共 20 型。
- 几何内接、路径绘制与带字撑高见 `shapeGeometry.ts` / `shapePath.ts` / docs/17 §6。

### 8.3 形状样式

- 样式字段 optional 零迁移：`color`（填充色）/ `fill`（solid|none，none = 只描边
  不填充）/ `borderColor` / `borderWidth`（档位 1/2/4）/ `borderStyle`
  （solid|dashed|none）。
- 解析单源 `shapeStyle.resolveShapeStyle`：缺省回退（无新字段的老文档渲染不变），
  渲染与导出同源。
- 默认字色随填充自适应（`shapeVm.defaultTextColorForFill`，specs/flowchart-closeout
  §16）：浅填充维持 `#333333`、深填充（对比度 <4.5:1）切 `#ffffff`、无填充（文字
  直对画布底，与 TEXT 同场景）随主题默认（`defaultTextColor()`：light `#333333` /
  dark `#ededf2`）；实色填充的字色不主题化（填充色是实例数据）；per-实例 `textColor`
  恒优先。渲染快速路径带主题版本守卫（`setTheme → refreshAll` 生效）；编辑器字色
  同源（`textEditStyle.editStyleOf` SHAPE 分支走同一函数）。文字色板
  `TEXT_COLOR_PALETTE` 深浅双底各可达（护栏单测 `shapeContrast.test.ts`、
  `textEditStyle.test.ts`）。
- 边框色板含 `#ffffff`：定位为**深色填充上的选项**（浅底上低对比，属用户显式
  选择；默认派生边框 = darkenHex(color, 0.25) 不受影响）。
- 「白底黑框」一次配出：填充 `#ffffff` + 边框 `#000000` + 宽 2（specs/flowchart-closeout
  §4.2；色板含黑白两色与无填充/无边框态）。
- 任务 / 子流程角标（specs/bpmn.md §2.2）：`badge` optional 三值
  `bpmn-user / bpmn-service / bpmn-subprocess`，无 default——旧文档零迁移。
  绘制单源 `shapeBadge.ts`：宽 < 48 或高 < 36 早退；`bpmn-user` / `bpmn-service`
  在左上 `(8, 8)` 起 14×14 区域画人像 / 齿轮，`bpmn-subprocess` 在底部居中
  `(width / 2 - 7, height - 18)` 画 14×14 圆角框 + `+`；全部只描边、不依赖背景
  色。颜色取边框色，无边框时回退 `defaultTextColorForFill`（浅 / 暗主题可读）。
  ActionBar「任务标记」仅在 `shapeType === 'round-rect'` 且 `badge` 已存在时出现
  （无 / 人工 / 服务 / 折叠），选「无」由 `styleCommands` 转写 `badge: undefined`；
  普通流程图矩形不出现该项。

### 8.4 符号（SYMBOL）

矢量图标 + 外置单行标签的图元（specs/symbol-widget，4.3 网络拓扑的设备底座）：

- 数据：`symbol`（种类 id，未知值渲染占位图不阻断导入）、`label`（纯文本
  ≤64 字素，空串只画图标）、`color`（逐实例着色，缺省随主题墨色
  `resolveSymbolColor` 单源——图标与标签同色、写入即固定不随主题反转）、
  `groupId`；几何走独立 rect（SHAPE 同一扁平化路径）。
- 两段几何（`symbolGeometry.ts` 单源）：图形区 + 恒 24 标签带（间距 2，
  计入 bbox；命中/框选/对齐/导出按整 bbox）；默认 100×126；图标 contain
  适配不拉伸；锚点只贴图形区四边（`t∈[0,1]`），标签带不参与锚定。
- 资产：`widgets/symbol/assets/*.svg` 自绘单色线稿（48 viewBox / 2–2.2 描边，
  结束事件 4.5 / currentColor），`scripts/build-symbol-glyphs.mjs` 构建期内联为
  `symbolGlyphs.generated.ts`（硬校验：元素/属性白名单、禁 polyline/polygon
  （PIXI SVG 解析缺陷）与硬编码色；`pnpm symbols:check` 接 verify）。
- 分池（specs/bpmn.md §2.1，4.7 批次 1）：`SYMBOL_KINDS` 19 项 = 网络 / 存储 /
  文档 13（`SYMBOL_OPTIONS`，符号工具坞与普通符号 ActionBar）+ BPMN 6
  （`BPMN_SYMBOL_OPTIONS`：开始 / 中间 / 结束事件、排他 / 并行 / 包容网关）。
  `isBpmnSymbolKind` 判定域；ActionBar 选中 BPMN 符号时种类 popover 切 BPMN 池，
  符号工具坞仍只显示 13 项。`SymbolService.createSymbol(rect, kind, preset?)`
  供 BPMN 工具（批次 3）复用创建，支持默认 label / color。
- 渲染：按 kind 共享 `GraphicsContext`（`new GraphicsContext().svg()`），
  颜色走 `tint`（生成期 currentColor 归一为纯白 `#ffffff`——PIXI tint 是
  逐通道乘法，白是唯一能呈现 tint 色的乘法基色）；颜色不进缓存键。
- 工具：`SymbolService extends DragCreateServiceBase`（scope `symbol`、
  单击默认尺寸按下点居中可连击）；`CursorMode 'symbol'`、快捷键 N、
  种类记忆经 `setDefaultToolOption('symbol','kind',·)`。
- 标签编辑走统一编辑会话（docs/17 SYMBOL profile：标签带中心 anchor
  center、纯文本落库、渲染期单行截断 + 省略号——数据恒存完整 64 字素）。
- 项目文件零资产条目（与 IMAGE 的关键差别）；不旋转、无 autoHeight。

### 8.5 生命线（LIFELINE，时序图）

UML 时序图的参与者图元（specs/sequence-diagram）。时序图件：生命线（本节）、消息
（轴锚定，§8.6）、激活条（§8.7）、组合片段与分隔线（§8.8）；消息标签的线上
文字侧别见 docs/08 §6。

- 数据：`label`（参与者名，纯文本单行，落库清洗 ≤64 字素，空串只有头）、`head`
  （`box` 缺省 = 矩形头框 / `actor` = 小人；未知值 = schema 校验失败）、`groupId`；
  **不带 `parentId`**（不进容器，docs/02）。几何 = 整条（头 + 轴）的 bbox，轴在
  水平中心；默认 120×520。
- 几何单源 `lifelineGeometry.ts`（纯函数）：头区高 36（actor 72）、轴自头区底边到
  bbox 底边、缩放下限 60×120；点命中 / 框选 = 头区 ∪ 轴带（半宽 = 屏幕 6px 按
  vpScale 折算、钳 6…24，每帧现算）——bbox 内轴旁空白不命中，框选只擦过轴旁空白
  不入选。actor 的头区是整条 72 高（小人旁的空白也算头）。
- 选中反馈：单选时蒙层画「头区 ∪ 轴带」（轴带半宽 = 命中半宽，蒙层即命中区域）——
  `getSelectionOutline(rect?)` 探针返回世界坐标多边形，平台层按探针分发（docs/05 §2）；
  编辑框与手柄仍按整 bbox，多选仍画 union 框。
- 渲染：`box` = 头框 `#ffffff` 填充 + 1px `#333333` 描边；`actor` = 不画框，画主题
  墨色的小人（头圆 + 躯干 + 两臂 + 两腿，几何单源 `lifelineActorFigure`：以轴为中线、
  总高 44、线宽 2 圆头），标签在小人下方的标签带。两种头都居中单行标签（14/20，
  超宽逐字素截断 + 省略号，数据恒存完整标签），轴为 1px 虚线（手工点划）、色随主题
  墨色（快速路径以主题版本守卫）。高度不足头区高时不画轴、宽度 < 24 时标签为空。
- 标签色单源 `lifelineLabelColor(head)`：`box` 取头框描边色 `#333333`（白底上），
  `actor` 取主题墨色（无底框，暗色下随画布变亮）；渲染、标签编辑器字色、对比度护栏
  三处同读。标签编辑器的矩形是标签带内居中的 20px 行盒（不是整条 36px 带），与画布
  文字同中心，进入编辑不跳位。
- 缩放：`constrainResize` 探针整形（docs/05 §4.4）——被拖边跟手，宽度 = 2 × 被拖边
  到轴的距离（轴不因缩放移动）。
- 避障豁免：`isRouteObstacle()` 恒 false（docs/08 §4）——通用折线穿过生命线不绕行。
- 轴锚定：`LifelineVm` 实现 `getAxisAnchor` 探针（轴 = 头区底边到 bbox 底边；轴长 < 1
  的退化件返回 null；头部样式读模型——切换样式的命令事务里 state 还是旧投影），并
  覆写 `getAnchorPoint`——四个 join 的 t 都是**轴上高度**比例，
  x 让出一个线端留隙 `LINE_END_GAP`（方向随 join；该高度上有绑定的激活条时再让出
  条半宽——条边让位，§8.7），无轴回落 bbox 锚点。连线因此落在轴上（docs/08 §3）。
- 无 quick-add 资格：轴宿主不出四向连接点、点击也不触发 quick-add（资格单源
  `lineHitTest.canQuickAdd`）；连线工具悬停时在轴上指针高度出单点。
- 加长保高度：缩放松手钩子 `onResizeCommitted(id, next, start)` 先按旧锚点高度重写
  消息端口（`lineAxisResize.rewirePortsAfterResize`，端口无变化零写入），再急切重路由，
  两步同在 `stopCapturing` 之前 = 与缩放同一撤销项（docs/05 §4.4）——生命线加长 /
  顶边移动时消息高度不变；轴变短时落到轴外的端钳到端点。切换头部样式同款：轴顶随
  头区高移动（36 ↔ 72），`updateSelectedStyle` 在写入 `head` 的同一事务内调
  `SequenceService.onHeadChanged` 按新轴重写端口并急刻重路由（旧轴顶下方那条带里的
  消息钳到新轴顶，一步撤销同时回 head / 端口 / points），并在同一事务内重判该生命线
  上激活条的绑定（整条落在旧轴顶下方那条带里的条解绑）。几何观察者的 diff 键不含
  `head`，这条路径不能等它来算。
- 工具：`LifelineService extends DragCreateServiceBase`（单击默认尺寸按下点居中、
  草稿下限 60×120、网格吸附接线），由 `SequenceService` 转发；工具坞「时序图 (Q)」
  单入口，图元种类经二级菜单选择、记忆走工具默认参数（docs/12）。
- 标签编辑走自有 plain 内核会话（docs/17）：再点一次已选中的头区进入（点轴不算），
  Enter 恒提交，空标签保留，一次编辑一步 undo。编辑器底色：矩形头 = 头框白底，
  actor = 透明（画布上的标签没有底）。
- ActionBar：「头部样式」（矩形 / 小人，写 `head`）。
- 不旋转；老客户端按未知类型隔离。

### 8.6 时序图消息（复用 LINE，时序图）

消息不是新控件：两端锚在生命线轴上的 LINE（specs/sequence-diagram §4）。判定纯派生、
不落标记（`lineAxisMessage.axisMessageKind`）：`horizontal` = STRAIGHT ∧ 非 pinned ∧
两端锚定在两个不同的轴宿主；`self` = ELBOWED ∧ 非 pinned ∧ 两端锚定在同一条轴。

- 创建：时序图工具二级菜单选「同步 / 异步 / 返回消息」，从一条轴拖到另一条轴松手。
  高度 = 按下高度（终点钳到目标轴范围）；同轴纵向拖 ≥ 8 = 自消息（ELBOWED 自环，
  朝按下侧）；其余落空取消——时序图没有悬空消息。草稿不入撤销栈（事务 origin
  非跟踪），落定才建终线 = 一步撤销（docs/08 §7）。
- 预设：同步 = 实心箭头；异步 = 开放箭头；返回 = 开放箭头 + 虚线；三类消息的标签都在
  线上方（创建数据带 `textSide: 'above'`，docs/08 §6）。两端端口 `startPort/endPort`
  4 位小数，join 按方向归一（起点 = 去向侧、终点 = 来向侧）。
- 平移：拖线身或 ↑ ↓ 微移改时间位置——一次写 `{ startPort, endPort, points }`，dy
  钳到两端都留在各自轴内；横向位移无意义（← → 零写入）。线身 hover 光标
  `ns-resize`；端点手柄照旧（拖单个端点只改那一端）。
- 随宿主：生命线移动 → 消息跟随（端口不变）；加长 / 顶边移动 / 切换头部样式 → 按
  旧锚点高度重写端口（docs/05 §4.4、§8.5）。
- 条边让位：消息经过的轴段上有绑定的激活条时，端点锚点 x = 轴（箭尖停在条边）；
  无条时锚点 x = 轴 ± 一个留隙（箭尖停在轴上）。见 §8.7。
- 组合片段与分隔线见 §8.8。

### 8.7 激活条（ACTIVATION，时序图）

贴在生命线轴上的细条，表示参与者处于激活期间（specs/sequence-diagram §2–§5）。

- 数据：`lifelineId`（绑定的生命线，缺省 = 未绑定）、`groupId`；**不带 `parentId`**
  （不进容器，docs/02）。几何走独立 rect，宽度恒 10（世界 px），高度下限 16。
- 绑定判据：条中心线贴合某条生命线的轴（|条中心 x − 轴 x| ≤ 6）且与轴段有纵向重叠
  → 绑定；多条命中取 zOrder 最上者。绑定成立时同一次写入把条 x 归中到轴
  （`sequenceOps.resolveActivationHost` / `activationBind` 纯函数）。解绑写
  `lifelineId: undefined`（groupId / parentId 清除同款）。
- 写入时机：工具创建时写进创建数据；拖放 / 微移 / 对齐在落库事务内判定（经级联
  复合查找，S7）；粘贴收尾另起事务做落点重绑；undo / redo 不重判。宿主轴一律由
  算术矩形推导（事务内不读 vm 状态）。
- 随生命线走：拖动 / 微移 / 对齐分布 / 删除 / 复制剪切都经 `IActivationLookup`
  （`composeCascadeLookup` 与容器钩子合成同一个 `IFrameLookup`，selector / clipboard /
  layer 的注入点零改动）。消息不在级联内。
- 绑定读取走条 VM 的 `anchorFollowHosts()` 探针，读模型不读 vm 状态（微任务合批的
  投影会漏掉「刚绑上」的宿主）；未绑定返回空。孤儿 `lifelineId`（宿主已不存在）
  读取侧按未绑定处理、不改写数据。
- 条边让位：条的新建 / 拖动 / 缩放 / 微移 / 对齐 / 粘贴都在各自的命令事务或捕获窗内
  重路由宿主生命线上的消息（`anchorFollowHosts` 探针，缺省 = 自身）；删除复用连线的
  `onModelRemoved$ → respreadLines`。拖动与缩放条的过程中消息实时预览跟随。
- 渲染：`#ffffff` 填充 + 1px `#333333` 描边，无圆角，绑定与否外观相同、不随主题。
  世界矩形 = 数据矩形 + 预览偏移（首帧渲染前与拖拽 / 缩放预览中都正确）。
- 缩放：`constrainResize` 探针只保留高度变化（宽恒 10、x = 中心 − 半宽，下限 16）；
  `resizeAxis() === 'v'` → 吸附 / 量化只取手柄方向的纵向分量，且不出左右两条边热区
  （它们对锁宽件无作用，却会盖满 10px 宽的条身）。四角手柄与上下边热区照常，但边
  热区厚度 = min(10, 屏幕边长 − 8)：任何件选中后中段至少留 8 屏幕 px 可拖（平台层
  规则，docs/05 §4.4），最矮的条在 1× 下也能抓住中段。
- 连线：不作连线目标（`isConnectionTarget()` false——拉线拾取穿过条取到下层生命线，
  quick-add 不出连接点）、`isRouteObstacle()` false。
- 工具：时序图二级菜单「激活条」——按下必须命中轴宿主且按下高度在轴段内，否则不建。
  拖拽 x 归中、顶 = 按下高度、高度跟手（钳 ≥ 16，底不出轴底；向上拖钳到 16），松手
  选中并回选择工具；单击从按下高度向下 80，工具保持。按下点距轴底不足 16 不建；创建
  不量化网格。手势在 `activationService.ts`（`DragCreateServiceBase` 子类，基类留出
  按下门禁 / 单击矩形 / 草稿矩形 / 落库后收尾四个钩子），`SequenceService` 持有并转发。
- 微移：绑定中的条横向被归中抵消（← → 净位移为零，直到超出容差解绑）。
- 不旋转；ActionBar 无样式项（空栏）；老客户端按未知类型隔离。

### 8.8 组合片段与分隔线（时序图）

都不是新控件（specs/sequence-diagram §6）：

- 组合片段 = FRAME 预设。`FrameService.createPreset`（会话态，`createWidget` 每次创建
  合并它的返回值、键覆盖缺省；缺省 null = 容器工具行为不变）。片段预设
  `{ title: 关键字, fill: 'none' }`，关键字 alt / opt / loop / par——无填充，只有边框
  与标题压在图上；守卫文本直接写进标题（「alt [令牌有效]」），经既有的标题 plain
  编辑修改。创建手势与容器工具相同：单击 320×220 按下点居中、拖拽画框松手选中并回
  选择工具。
- 预设的生命周期由 `SequenceService` 管：转发每个指针事件前刷新为当前片段种类的
  预设，其余种类置 null，离开 `sequence` 模式时清空——`FrameService.handlers` 与
  容器工具（C）共用同一对象，不清会让 C 工具建出无填充的片段。
- 片段与时序图件互不相干：建片段不收养生命线 / 激活条（schema 不带 `parentId`），
  片段内新建的也不归属；拖片段只动自己。片段内部空白不拦截指针（FRAME 命中只在
  标题带与边框环）——框内的消息点得到、分隔线的起止点落在片段内也不会被吸走。
  片段创建即置底（`FrameService.createWidget` 带 `createPreset` 时 zOrder 取「置底」
  纯函数对新件的结果）：标题带与边框环不再截走下层消息与轴上的点击，条与轴画在片段
  边框之上。容器工具（无预设）缺省置顶不变。两个片段不带 `parentId`，视觉上可嵌套、
  互不带动。
- 分隔线 = 两端自由的虚线直线（LINE，`DIVIDER_POLICY`：STRAIGHT / 无箭头 / 虚线、
  `freeEnds`）。空白处按下拖出，忽略控件命中（在轴上 / 形状上按下也落自由点）；
  落定保留草稿首尾两点，不足 4px 取消。草稿不入撤销栈，落定选中、工具保持；
  悬停不出连接点反馈。需要标签时另放一个 TEXT 写「else」。

### 8.9 分栏控件（COMPARTMENT，UML 类框 / ER 实体表）

UML 类框与 ER 实体表的共用底座（specs/uml-er §4/§5）；工具坞「类图 / ER (U)」单入口，
三组二级菜单（图元 / UML 关系 / ER 关系），包复用 `FrameService.createPreset`。

- 数据：`variant`（class / entity）、可选 `stereotype`（class 常用，渲染为
  `«interface»` 等）、`header`、`sections: string[]`（每项多行纯文本；class
  默认 2 栏 [属性, 方法]，entity 默认 1 栏 [字段列表]）、`color` / `headerBg` /
  `borderColor` / `borderWidth` / `autoHeight`、`groupId` / `parentId`。
- 能力位：family widget；可选中/移动/缩放/编组/参考线；`editable: false`（逐栏走
  自身 `CompartmentEditor` → EditingService plain 内核，同 FRAME / LIFELINE）；
  不旋转、不保持比例、不擦除。缩放经 `constrainResize` 下限 140×72。
- 布局单源 `compartmentLayout.ts`：头区（可选构造型两行） + 各栏自然高
  （显式换行行数 × 18 + 上下 padding）；外框高度大于内容时余量给最后一栏；
  分栏间 1px 分隔线；`hitCompartmentPart` 按 y 判定标题 / 栏。
- ER 行解析：行首 PK/FK（大小写不敏感，支持 `PK,FK` / `FK,PK`）→ 左侧琥珀/蓝灰
  小徽标；剩余文本按第一个冒号或连续空白拆「字段名 / 类型」，类型右对齐，无类型
  单列左对齐；编辑态仍编辑原始行文本。
- 编辑：再点一次已选中（双击第二拍）按命中栏进入 plain 会话——header 单行
  （Enter 提交），section 多行（Enter 换行、Cmd/Ctrl+Enter 提交、Esc 丢弃、点外
  blur 提交）；空栏保留；提交后 autoHeight 按内容高度重排，手动缩放后
  `autoHeight:false` 不再回缩。
- ActionBar：变体（类 / 实体）、class 的构造型与分栏数（1~3）、背景色 / 边框色；
  变体切换与减栏会把被合并栏的文本用换行并入保留栏，不丢数据。
- 容器：`isAutoAdoptableType` 黑名单制自动纳入（非 FRAME/树/线/时序件），
  `parentId` 随容器移动、删除、复制重映射。
- 工具：`U` 激活 `uml`；`UmlService` 按 kind 转发到 `CompartmentCreateService`
  （class/interface/entity）、`FrameService.handlers`（package）或
  `LineService.drawHandlers`（10 种关系）。离开模式或切走 package 清 FRAME 预设；
  关系使用 `presetOnly` 拉线策略，普通件不被消息落定取消。

### 8.10 容器（FRAME）与多泳道

容器图元（specs/container-frame）的 `lanes` 多泳道扩展（specs/bpmn.md §3）：

- 数据：`lanes` optional（`z.array(z.string().max(64)).max(8)`，无 default）——旧
  文档零迁移；仅 `headerSide === 'left'` 且长度 ≥ 2 时生效，其余情况保持单列
  112px 左表头，渲染 / 命中 / 池标题编辑 / `container-sample` 逐像素不变。
- 双列头几何：池表头 `FRAME_POOL_HEADER_WIDTH = 88`、次级泳道表头
  `FRAME_LANE_HEADER_WIDTH = 88`（两列合计 176px）；泳道按容器高度等分，
  池/泳道标题均水平左对齐、垂直居中，单行超出按字素截断加省略号；分隔线为
  池/泳道两列右边线 + 各泳道间水平线（从泳道表头右缘贯通到容器右缘）。
- 命中：池标题带 ∪ 泳道表头带 ∪ 边框环；泳道内部空白仍不拦截指针（拖入/
  点选子元素丝滑无阻）。内部只看 `parentId` 归属，泳道只是同一池内的几何
  分组，不引入嵌套容器。
- 编辑：池标题与各泳道标题都走 `EditingService` plain 内核（`nodeKey 'title'`
  / `'lane:i'`；单行、Enter 提交、Esc 丢弃、点外 blur 提交、空名保留）；编辑
  某道时只隐藏该道的画布文字，其余标题正常；编辑框 `getRect` 取对应标题矩形
  并加世界坐标 `d.x / d.y`。
- ActionBar：`headerSide === 'left'` 显示「泳道」popover（1 / 2 / 3 / 4）；
  1 = 清 `lanes` 回单泳道，2–4 保留已有名称、缺省补 `泳道 N`，单步撤销；
  `headerSide === 'top'` 不显示该项。
- 工具/预设：容器工具、UML 包、时序图组合片段等既有 `createPreset` 行为不变；
  `lanes` 随通用 Yjs / .spinth.zip / 导出管线闭环，无新增资产。

### 8.11 BPMN 工具（B）

BPMN 2.0 核心子集的复合工具（specs/bpmn.md §4），不新增顶层控件类型：

- 单一 `CursorMode 'bpmn'` + 快捷键 B；`BpmnService` 是该模式唯一指针注册者，
  按 15 种 kind 转发：事件/网关 → `SymbolService.createSymbol`（6 个
  `bpmn-*` 符号与默认色）；任务/子流程 → 白底黑框 `round-rect` SHAPE（可带
  `badge`，最小 80×48）；池/双泳道池 → `FrameService` + 预设（按函数引用归属
  清理，不误杀 UML 包/时序片段）；顺序/消息/关联流 → `LineService` 拉线管线，
  `presetOnly + ELBOWED` 预设。
- 工具坞第 14 钮「BPMN (B)」四组二级菜单：事件与网关（6）/ 任务与池泳道（6）/
  流（3）/ 校验流程动作。任务、池与事件图标全部互异。
- 可选校验：纯函数 `validateBpmnDiagram` 四条规则（跨池顺序流、同池消息流、
  缺起止事件、网关分支不足）；`BpmnService` 把 `{ issues, checkedAt }` JSON
  经 `defaultToolOptions['bpmn'].validation` 推给 React，`Board` 上的
  `BpmnValidationPanel` 展示通过条 / 告警列表；有 widgetIds 的告警可点击选中
  定位，全局提示（如缺起止事件）为静态文本；Esc 或关闭收起；画布写入或离开
  BPMN 工具自动清空。只读态工具禁用，校验本身零写操作。
- 真实样本 `bpmn-sample`（订单审批：2 池 3 泳道、10 节点、8 顺序流、2 消息流）
  进入 E2E 与 darwin / linux 双平台视觉基线（specs/bpmn.md §6）。
