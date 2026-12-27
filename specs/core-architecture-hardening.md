# Core 架构加固：纵横切契约收口、显式依赖与目录命名规范化

> 状态：提案（进行中）。交付后将持久设计沉淀入 `docs/` 并删除本文件。
>
> 本提案**不改变任何用户可见行为、公共 API（`BOARD_PUBLIC_MEMBERS`）、包导出子路径（`@spinth/core` / `/host` / `/dev`）与文档数据 schema**；只调整 `@spinth/core` 内部的契约形态、依赖表达、生命周期管理、目录拓扑与文件命名规范。

## 0. 背景与目标

### 0.1 设计理念

spinth Core 采用**插件式微内核架构**，整体是一张正交二维网格：

- **纵向（功能切片）**：每个业务功能是自洽单元。持久化控件切片 = `Model + Vm + Service (+ ActionBar) + 注册`；纯工具/复合图工具 = `Service` 编排；平台子域 = 单一内核能力。
- **横向（能力特征 Trait）**：跨多个纵向功能共享的能力沿层抽取一次复用，包含**横向能力契约/守卫**（供平台层多态消费）与**横向复用骨架**（模板方法基类、声明式模型工厂、通用编辑协议）。
- **交叉点（显式依赖）**：横纵相遇处只通过构造函数显式依赖注入与 rxjs 流连接——构造签名即依赖全貌，组合根即依赖图。

由此推出四条可由工具检验的架构契约：

1. **横向只认 Trait，不认类型**：`platform/`（及 `board/` 的通用命令）不出现具体控件类型字面量。
2. **能力从声明可见**：一个控件具备哪些横向能力，从 `WIDGET_REGISTRY` 静态声明与 Vm 类的 `implements I*Trait` 列表即可读出。
3. **依赖从签名可见**：一个服务询问谁、通知谁，从构造签名与对外流（`$` 后缀）即可读出；组合根只负责连线与生命周期托管，不承载业务逻辑。
4. **目录与命名即角色**：横向功能统一归入 `traits/` 层且文件均以 `*Trait.ts` 结尾；纵向控件归入 `widgets/`、非持久化工具归入 `tools/`，目录入口形态统一；常驻有状态服务统一以 `*Service.ts` 结尾。

### 0.2 目标

- 把上述四条契约从「文档约定」变成「自动化门禁」（ESLint 分层与语法禁令、目录与后缀静态快检、类型约束与测试）。
- 消除现存全部架构偏差与命名失焦（§1 全量清单）。
- 重整 `@spinth/core` 顶层目录拓扑（`types / common ← base ← traits ← platform ← widgets ← tools ← board`）与横纵命名体系。
- 用类型化控件工厂与 LIFO 生命周期容器替换 `ServiceRegistry` 服务定位用法，使铁律 4 的文案与实现完全对齐。

### 0.3 非目标

- 不引入装饰器 DI 或通用 IoC 容器。
- 不重写控件的绘制、命中与交互几何算法。
- 不调整 `@spinth/app`（公共导出入口保持不变，app 零改动）。

## 1. 现状问题清单

> 证据以当前工作区代码为准；统计不含测试文件，类型字面量统计不含 `board/templates`、`board/dev`。

### 1.1 【P1】横向代码按类型分支

`platform/` + `board/`（及横向文本服务）中存在约 40 处控件类型字面量判断：

| 编号 | 位置                                                                                    | 现状                                                                                          | 根因归类                     |
| ---- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------- |
| T1   | `widgets/text/textService.ts`（`beginEdit` 段）                                         | SHAPE / SYMBOL / STICKY 各自的编辑框几何、内容序列化、anchor、singleLine、heightMode 写在一处 | 缺 Vm 级内联编辑 Trait       |
| T2   | `platform/selector/selectorDblClick.ts`                                                 | `EDITABLE_BY_DBLCLICK = new Set(['TEXT','STICKY','SHAPE'])`                                   | 重复 `editable` 能力位       |
| T3   | `board/assembly/boardAssemblyTools.ts`（`enterEditSelection`）                          | 同一三元集合第三份拷贝                                                                        | 同 T2                        |
| T4   | `board/assembly/boardAssemblyInteraction.ts`（`selector.onActivate`）                   | SYMBOL / FRAME / COMPARTMENT / LIFELINE / tree 的编辑入口 if-else 链                          | 缺编辑入口路由服务           |
| T5   | `platform/selector/selectorVm.ts`、`selectorDragOps.ts` ×2、`groupService.ts`           | `type === 'LINE'` 特判                                                                        | 缺「点集几何 / 连接线」Trait |
| T6   | `board/commands/alignCommands.ts`、`board/api/boardCommands.ts`、`boardAssemblyCore.ts` | `LINE` / `FRAME` 特判                                                                         | 同 T5                        |
| T7   | `platform/clipboard/cloneWidgets.ts`                                                    | 克隆排序 FRAME→LIFELINE→其他；LINE / ACTIVATION 引用重映射                                    | 缺克隆特征 Trait             |
| T8   | `board/api/multiSelectActionBar.ts`（18 处）、`efficiencyActionBar.ts`                  | 类型集合决定批量样式项与默认色                                                                | 缺样式特征 Trait             |
| T9   | `platform/minimap/minimapItems.ts`、`board/api/boardStyleBrush.ts`                      | `SHAPE && fill === 'none'`                                                                    | 缺空心填充判定函数           |
| T10  | `widgets/frame/frameService.ts`                                                         | 可被容器收纳的类型用排除列表写死                                                              | 缺容器收纳 Trait             |
| T11  | `platform/selector/selectorMarquee.ts`、`board/commands/styleActionDispatch.ts`         | `type === 'MIND_MAP'`                                                                         | 应按 `family` 判定           |
| T12  | `board/api/boardQueries.ts`                                                             | `kind === 'ORG_CHART'`                                                                        | 应进 `TREE_KINDS`            |
| T13  | `platform/dataEngine/{assetMigration,assetGc,dbMaintenance}.ts`、`projectAssetRefs.ts`  | `type !== 'IMAGE'` 扫描资产引用（4 处重复）                                                   | 缺资产持有者 Trait           |
| T14  | `board/api/boardActionBar.ts`                                                           | 单选属性栏按类型分发表写在 `board/api/`                                                       | 并入 `WIDGET_RUNTIME` 纵向项 |

合理保留（列入 lint 白名单）：`board/templates/`、`board/dev/`、`board/api/boardMermaid.ts`（互操作翻译层天然认识图种）、`board/assembly/widgetRuntime.ts`（全仓唯一运行时纵向注册表）。

### 1.2 【P1】能力表达四套机制并存

1. 静态能力位 `IWidgetCapabilities`（`types/widgets/capabilities.ts`）；
2. `IBaseWidgetVm` 上的可选探针；
3. 局部 `Set` 常量（T2 / T3 / T8）；
4. 直接比较类型字面量。

新增控件时需要在四处分别判断是否登记，横向可读性被稀释。

### 1.3 【P1】`IBaseWidgetVm` 胖接口

`types/base.ts` 的基接口有 9 个可选探针，其中 6 个只服务时序图：

| 探针                  | 实现方                               | 消费方                                                    |
| --------------------- | ------------------------------------ | --------------------------------------------------------- |
| `constrainResize`     | Compartment / Lifeline / Activation  | `resizeMath.planResize`                                   |
| `getAxisAnchor`       | Lifeline（Line 经 `lineAxisAnchor`） | line 绘制/命中/缩放、sequence、activation、boardActionBar |
| `isConnectionTarget`  | Activation                           | `lineHitTest`                                             |
| `canQuickAdd`         | Frame / Symbol                       | `lineHitTest`                                             |
| `isRouteObstacle`     | Shape / Lifeline / Activation        | `lineRoute`、`lineFollowPolicy`                           |
| `anchorFollowHosts`   | Activation                           | alignCommands、组合根 ×2、`lineAnchorFollow`、sequence    |
| `isAxisMessage`       | Line                                 | alignCommands、组合根、`selectorDragOps`、line hover/text |
| `resizeAxis`          | Activation                           | `rectEditorService`、`multiResizeSession`                 |
| `getSelectionOutline` | Lifeline                             | `selectorVm`、`hoverController`                           |

每新增一类图就向全体控件共享的契约追加方法，让纵向特性污染了横向基契约。

### 1.4 【P2】构造后补线的隐式依赖

组合根在构造后对实例做 22 处字段赋值（另有 `boardAssemblyCore.ts` 中 `if (vm instanceof ImageVm) vm.setImageTextures(...)` 的构造后注入）；平台/控件层存在一批可变公共 hook 字段：

| 类别         | 字段                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 输出（通知） | `selector.onDragCommitted / onCloneDragCommitted / onActivate / onLockedHint`、`rectEditor.onResizeCommitted / onRotateCommitted / onRotatePreview`、`textService.onLockedHint`、`lineService.onToolHint`、`sequence.onToolHint`、`activationService.onToolHint`、`clipboard.onPasteImage / onPastePlainText` |
| 输入（询问） | `rectEditor.editingProbe`、`lineService.editingProbe / busyProbe / drawPolicyProbe / quickAddShapeTypeProbe / quickAddParentProbe / quickAddAdoptProbe`、`frame.laneOverlayBusyProbe`、`sequence.lifelineOverlayBusyProbe`                                                                                    |
| 委托（转交） | `selector.treeDragDelegate`、`selector.lineGestureHook`                                                                                                                                                                                                                                                       |

后果：

- 构造签名看不全依赖；
- `onXxx =` 单槽回调，后赋值者静默覆盖前者；`selector.lineGestureHook` 已在 `boardAssemblyTools.ts` 中以「读旧值再包一层」的方式手工串链；
- 桩测试漏设时「缺省值 = 静默无行为」。

### 1.5 【P2】组合根承载业务编排

- `selector.onDragCommitted`、`rectEditor.onResizeCommitted / onRotateCommitted` 的实现（锚定线重路由、端口重写、智能复写重置）写在 `boardAssemblyInteraction.ts`；
- `boardAssemblyCore.ts` 中订阅 `vm.onStateChanged$` 触发几何变化重路由（含 `vm.type === 'LINE'` 判断）；
- `selector.onActivate` 的编辑入口分派（T4）。

### 1.6 【P2】构造参数过长与依赖环

| 文件                                                                                                       | 参数数 | 现象                                                       |
| ---------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------- |
| `platform/contextMenu/contextMenuService.ts`                                                               | 10     | 后 6 个是带缺省值的 `() => boolean` 位置参数               |
| `platform/selector/selectorService.ts`                                                                     | 8      | `getRefLine / getGroups / getFrames` 三个惰性 getter 解环  |
| `widgets/bpmn/bpmnService.ts`                                                                              | 8      |                                                            |
| `widgets/uml/umlService.ts`、`platform/clipboard/clipboardService.ts`、`widgets/line/draw/lineQuickAdd.ts` | 7      |                                                            |
| 其余 6 参数服务                                                                                            | 6      | tree ×5、text、lifeline、activation、line ×4、image、frame |

### 1.7 【P3】平台层知道具体图种

`selectorService` 持有 `treeDragDelegate`；`selectorMarquee` 判断 `MIND_MAP`（T11）。注册表已有 `family` 字段可承载。

### 1.8 【P3】`ServiceRegistry` 退化为服务定位器

- 只注册 4 个服务 token（`DataProcessor / TextRender / ViewportService / SequenceLookup`）与 13×2 个控件工厂；约 70 个服务在组合根手工 `new`。
- Vm 工厂体内 `r.resolve(Tokens.X)`：工厂签名看不出依赖；`SequenceLookup` 晚注册靠 `try/catch` 兜底。
- `DataEngineService`、`VmEngineService` 构造参数带 `registry + tokens`。
- AGENTS.md 铁律 4 与 ADR-3 写的是「通过 ServiceRegistry 获取依赖」，与实际不符。

### 1.9 【P3】创建与销毁顺序双份维护

- 创建顺序在 `boardAssembly*.ts`，销毁顺序在 `boardTeardown.ts` 中手写约 50 项逆序清单。
- 新增一个服务需改 4 处：组合根 `new`、`BoardSDK` 可选字段、`IBoardServices` 类型、teardown 插位。漏改 teardown 不报错。
- `BoardSDK` 上服务字段全部可选，消费处大量 `?.`。

### 1.10 【P2】目录职责混杂与横纵命名失焦

1. **横向能力散落，缺少独立 `traits/` 层**：
   - 横向能力契约塞在 `types/base.ts`；
   - 跨控件共享的横向复用骨架却放在纵向目录 `widgets/kit/`（`defineWidgetModel`、`rectWidgetVm`、`dragCreateServiceBase`、`multiKindToolServiceBase`、`plainWidgetEditor`、`actionBarOptions`），其中 `actionBarOptions.ts` 反向 import 具体控件文件（`textVm / penService / shapeVm`），`rectWidgetVm.ts` 跨层引用 `platform/rectEditor/rotateMath`，且文件命名看不出「横向特征」定位。
2. **`widgets/` 混装非控件工具与平台纹理缓存**：
   - `eraser`、`uml`、`bpmn` 无 `Model` 与 `Vm`，不在 `WIDGET_REGISTRY`，本质是纯工具或复合多图元编排工具，与「控件 = 三件套」同处一目录，迫使文档处处注明特例；
   - `widgets/image/{imageTextureCache,imageKeepAlive}.ts` 在 `assembleCore` 先于 `engine.initialize` 构造并与 `AssetStore` 配对，实为平台级资产纹理由底座，却逆向放在具体控件目录。
3. **`platform/` 子域混装与协同边界隐没**：
   - `platform/dataEngine/` 同时承担 Yjs 文档引擎与二进制内容寻址资产库（`assetStore / assetGc / assetMigration`）两套独立职责；
   - `platform/network/`（1 文件）与 `platform/awareness/`（3 文件）同属后置协同扩展，却平铺混在单机核心平台目录中。
4. **纵向控件目录形态不统一**：
   - 10 个控件切片把 `<slice>{Model,Vm,Service,ActionBar}.ts` 直接放在切片根目录，唯独 `widgets/tree/` 多套 `service/treeService.ts`、`model/`、`vm/` 子目录；
   - `widgets/tree/{connector,drop,kinds,layout,nav}/` 下存在 9 个重名裸文件（`mind.ts` ×4、`org.ts` ×5），检索与标签页辨识度差。
5. **常驻服务与协作者后缀分裂**：
   - 同为常驻 `Disposable` 服务，混用 `Service`（41 处）、`Controller`（`HoverController`、`TreeFocusController`、`TreeDragController`、`TreeToolController`）、`Ops`（`TreeOps` 实为有状态 `Disposable` 类，与全仓其余无状态纯函数 `*Ops.ts` 冲突）以及无后缀名词（`SpatialIndex`、`AssetStore`、`DbProvider`、`ImageTextureCache`、`SelectorDblClick`、`LineAnchorFollow`、`LineQuickAdd`、`LineEndpointDrag`、`LineSegTextSlide`）；
   - 双文本编辑内核一个叫 `plainTextKernel.ts`，对偶的富文本内核却叫 `richTextEditor.ts`（与控件局部字段 `*Editor.ts` 撞名）。

## 2. 设计

### 2.1 目录拓扑与横纵命名规范（解决 1.10）

#### 2.1.1 顶层七层单向架构

在 `base` 与 `platform` 之间设立独立的横向能力层 **`traits/`**，在 `widgets` 之上分离非持久化工具层 **`tools/`**，依赖方向严格自左向右单向流动，由 `eslint.config.js` 的 `no-restricted-imports` 强制执行：

```text
types / common  ←  base  ←  traits  ←  platform  ←  widgets  ←  tools  ←  board（+ mermaid）
```

```text
packages/core/src/
├── index.ts / host.ts / dev.ts / createBoard.ts / version.ts   # 稳定公开入口（签名零变更）
├── types/          纯类型契约与 zod schema（I*Service / I*Vm / I*Model / WIDGET_REGISTRY）
├── common/         无状态白板域纯工具（geometry / color / colorPalettes / font / grid / render / theme ...）
├── base/           运行时底座原语（Disposable / LifetimeScope / BaseModel / BaseVm / BaseWidgetVm / DataProcessor / yRect）
├── traits/         横向能力层（全部以 *Trait.ts 结尾：跨控件能力契约/守卫 + 可复用模型/视图/交互模板骨架）
├── platform/       平台内核服务层（按单一平台职责划分子目录，常驻协调者统一 *Service.ts）
│   ├── asset/          内容寻址资产与纹理缓存（assetStoreService / imageTextureService / imageKeepAlive / assetGc / assetMigration）
│   ├── dataEngine/     Yjs 文档引擎与 IndexedDB 持久化（dataEngineService / dbProviderService / dbWriteQueue / dbSchema / dbMaintenance / compactWorker / syncProvider）
│   ├── vmEngine/       VM 生命周期引擎（vmEngineService）
│   ├── spatial/        空间索引与视口裁剪（spatialIndexService / cullingService）
│   ├── viewport/       无限画布视口、滚屏与网格偏好（viewportService / edgeAutoScrollService / gridSnapService ...）
│   ├── interaction/    跨服务交互状态、手势仲裁与编辑入口路由（interactionStateService / gestureArbiterService / editRouterService）
│   ├── textEngine/     文本纹理渲染与双内核编辑（textRenderService / editingService / plainTextKernel / richTextKernel ...）
│   ├── selector/       选择、框选、编组、锁定与对齐（selectorService / groupService / selectorVm / selectionVm / marqueeSession / *Ops）
│   ├── rectEditor/     缩放与旋转手柄交互（rectEditorService / rectEditorVm / multiResizeSession / *Math）
│   ├── refLine/        参考线吸附与等距引导（refLineService / refLineVm / adsorber / spacingGuides）
│   ├── hover/          悬停高亮（hoverService / hoverVm）
│   ├── clipboard/      剪贴板、克隆、智能复写与格式刷（clipboardService / duplicateService / cloneWidgets / styleBrush ...）
│   ├── keyboard/       快捷键服务与声明表（keyboardService / shortcuts）
│   ├── contextMenu/    右键菜单上下文判定（contextMenuService）
│   ├── history/        撤销重做（historyService）
│   ├── layer/          层级次序（layerService / layerOps）
│   ├── minimap/        小地图纯数据投影（minimapItems）
│   ├── projectFile/    .spinth.zip 归档导入导出（projectFileService / projectExport / projectImport ...）
│   ├── storage/        本地存储配额状态（storageStatusService / storageMath）
│   ├── tabSession/     多标签单写者锁会话（tabSessionService / browserLockPort）
│   └── collab/         后置协同可选扩展（networkService / awarenessService / awarenessVm / peerRenderer；不进默认启动路径）
├── widgets/        纵向控件三件套层（100% 对应 WIDGET_REGISTRY 注册控件，无 kit、无纯工具特例）
│   ├── shape/          shapeModel / shapeVm / shapeService / shapeActionBar + 几何/绘制纯协作者
│   ├── sticky/         stickyModel / stickyVm / stickyService / stickyActionBar + stickyEditLayout
│   ├── text/           textModel / textVm / textService / textActionBar + textCommit / textEditStyle
│   ├── line/           lineModel / lineVm / lineService / lineActionBar + {anchor,draw,handles,hover,route,text}/
│   ├── pen/            penModel / penVm / penService / penActionBar
│   ├── image/          imageModel / imageVm / imageService + imageLoader / imageRetry
│   ├── symbol/         symbolModel / symbolVm / symbolService / symbolActionBar + symbolGeometry / symbolGlyphs.generated
│   ├── frame/          frameModel / frameVm / frameService / frameActionBar + frameTitleEditor / frameLaneOverlay / *Ops
│   ├── compartment/    compartmentModel / compartmentVm / compartmentService / compartmentActionBar + compartmentEditor / *Layout / *Paint
│   ├── sequence/       lifeline{Model,Vm,Service,ActionBar} + activation{Model,Vm,Service} + sequenceService + 协作者
│   └── tree/           treeMapModel / treeMapVm / treeService / treeActionBar / treeRegistry + tree{Focus,Drag,Tool,Mutation}Service + 具名子模块
├── tools/          纯工具与复合图编排工具层（无持久化新类型，组合或操作下层控件）
│   ├── eraser/         eraserService / eraserCursor
│   ├── uml/            umlService / umlCompartmentCreateService / umlOptions
│   └── bpmn/           bpmnService / bpmnCreateService / bpmnOptions / bpmnValidate / smartFlow
├── board/          组合根、命令编排与冻结公共面（boardSdk / api/ / assembly/ / commands/ / dev/ / templates/）
└── mermaid/        按需懒加载离线 Mermaid 双向互操作子域
```

**前移铺垫（保证 `traits/` 零上层依赖）**：

- 将 `platform/rectEditor/rotateMath.ts` 中的纯几何函数 `pointInRotatedRect`、`rotatedRectIntersectsRect` 下沉至 `common/geometry.ts`（与已在该处的 `rotatedRectBounds` 同源，`rotateMath.ts` re-export 或直接引用）；
- 将原 `widgets/kit/actionBarOptions.ts` 反向从 `textVm / penService / shapeVm` 取用的字号档位、画笔色板与填充对比文字色推导函数下沉至 `common/font.ts` 与 `common/colorPalettes.ts`（控件侧反向引用 `common/`）。

#### 2.1.2 横向文件命名：`traits/*Trait.ts`

**规则**：凡跨多个纵向控件复用的横向能力文件，统一放入 `packages/core/src/traits/`，文件名强制以 `Trait.ts` 结尾；其他任何目录禁止使用 `*Trait.ts`。

`traits/` 共包含 17 个文件，分两类：

| 类别                     | 文件名                     | 核心导出                                                                         | 来源 / 解决的问题                              |
| ------------------------ | -------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------- |
| **契约与守卫 Trait**     | `resizeShapedTrait.ts`     | `IResizeShapedTrait`、`isResizeShaped`、`getResizeAxis`                          | 拆自 `IBaseWidgetVm` 缩放探针                  |
| **契约与守卫 Trait**     | `connectionPolicyTrait.ts` | `IConnectionPolicyTrait`、`isConnectionTarget`、`canQuickAdd`、`isRouteObstacle` | 拆自 `IBaseWidgetVm` 连线策略探针              |
| **契约与守卫 Trait**     | `axisHostTrait.ts`         | `IAxisHostTrait`、`isAxisHost`                                                   | 拆自 `IBaseWidgetVm.getAxisAnchor`             |
| **契约与守卫 Trait**     | `anchorDelegateTrait.ts`   | `IAnchorDelegateTrait`、`getAnchorFollowHosts`                                   | 拆自 `IBaseWidgetVm.anchorFollowHosts`         |
| **契约与守卫 Trait**     | `connectorTrait.ts`        | `IConnectorTrait`、`isConnector`、`isAnchoredConnector`、`isAxisMessage`         | 解决 T5 / T6 的 `LINE` 特判与轴消息探针        |
| **契约与守卫 Trait**     | `selectionOutlineTrait.ts` | `ISelectionOutlineTrait`、`getSelectionOutline`                                  | 拆自 `IBaseWidgetVm.getSelectionOutline`       |
| **契约与守卫 Trait**     | `inlineEditableTrait.ts`   | `IInlineEditableTrait`、`IInlineEditSession`、`isInlineEditable`                 | 解决 T1 `textService` 按类型算编辑框           |
| **数据与静态特征 Trait** | `containableTrait.ts`      | `isContainableWidget`                                                            | 解决 T10 `frameService` 收纳排除表             |
| **数据与静态特征 Trait** | `cloneableTrait.ts`        | `cloneRankOf`、`remapWidgetRefs`                                                 | 解决 T7 `cloneWidgets` 排序与引用重映射        |
| **数据与静态特征 Trait** | `styleableTrait.ts`        | `StyleTraitKind`、`sharedStyleTraitsOf`、`isHollowFill`、`sameTypoFields`        | 解决 T8 / T9 批量样式面板与空心填充特判        |
| **数据与静态特征 Trait** | `assetHolderTrait.ts`      | `assetRefsOf`                                                                    | 解决 T13 4 处 `IMAGE` 资产扫描特判             |
| **横向复用骨架 Trait**   | `widgetModelTrait.ts`      | `defineWidgetModel`                                                              | 迁自 `widgets/kit/defineWidgetModel.ts`        |
| **横向复用骨架 Trait**   | `rectWidgetTrait.ts`       | `RectWidgetTrait`（矩形旋转命中与交互几何抽象骨架）                              | 迁自 `widgets/kit/rectWidgetVm.ts`             |
| **横向复用骨架 Trait**   | `dragCreateTrait.ts`       | `DragCreateTrait`（框型单击/拖拽创建三段流模板骨架）                             | 迁自 `widgets/kit/dragCreateServiceBase.ts`    |
| **横向复用骨架 Trait**   | `multiKindToolTrait.ts`    | `MultiKindToolTrait`（多图元工具转发骨架，宿主契约下沉 `types/`）                | 迁自 `widgets/kit/multiKindToolServiceBase.ts` |
| **横向复用骨架 Trait**   | `plainEditTrait.ts`        | `createPlainKeyDownHandler`、`beginPlainWidgetEdit`                              | 迁自 `widgets/kit/plainWidgetEditor.ts`        |
| **横向复用骨架 Trait**   | `actionBarTrait.ts`        | `SHAPE_PALETTE`、`typoActionBarItems` 等跨控件属性栏选项构建器                   | 迁自 `widgets/kit/actionBarOptions.ts`         |

#### 2.1.3 纵向与平台角色后缀规范

除 `common/`、`types/`、`base/` 与 `mermaid/` 外，`platform/`、`widgets/`、`tools/` 内所有文件按职责统一后缀，见名知角色：

| 角色类别               | 标准文件后缀                                                         | 职责边界与约束                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 数据模型               | `*Model.ts`                                                          | 封装 `Y.Map` / `Y.Array`，只经 `DataProcessor` 写库，不含 PIXI 与交互状态                                                                                               |
| 视图投影               | `*Vm.ts`                                                             | PIXI 显示树与命中/交互几何投影，只订阅数据与局部状态，禁止写 Yjs                                                                                                        |
| **常驻服务**           | **`*Service.ts`**                                                    | **画布或子域生命周期内常驻（`Disposable` / `LifetimeScope` 托管）、持有状态或流订阅、编排交互与命令的类；禁用 `Controller / Manager / Coordinator / Router / Arbiter`** |
| 属性栏描述             | `*ActionBar.ts`                                                      | 产出纯数据 `IActionBarItem[]`，无副作用                                                                                                                                 |
| 单次手势会话           | `*Session.ts`                                                        | 单次指针按下→移动→松手生命周期的临时手势对象（如 `lineDrawSession`、`multiResizeSession`、`marqueeSession`）                                                            |
| 局部字段编辑器与内核   | `*Editor.ts` / `*Kernel.ts`                                          | `*Editor.ts` 专指控件局部字段桥接 `EditingService` 的协作者；通用编辑内核统一以 `*Kernel.ts` 结尾                                                                       |
| 交互浮层与手柄         | `*Overlay.ts` / `*Handles.ts`                                        | 挂载于交互层的纯 PIXI 视觉附属物（快捷加号、幽灵线、端点手柄）                                                                                                          |
| 无状态纯函数与常量模块 | `*Math / *Geometry / *Layout / *Paint / *Style / *Ops / *Options.ts` | 纯函数或只读配置表；**`*Ops.ts` 严禁导出有状态类或继承 `Disposable`**                                                                                                   |

**存量异名服务与协作者统一改名清单**：

| 原路径（类名）                                                      | 新路径（类名）                                                                       | 归类说明                                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `platform/hover/hoverController.ts` (`HoverController`)             | `platform/hover/hoverService.ts` (`HoverService`)                                    | 常驻平台悬停服务                                      |
| `platform/spatial/spatialIndex.ts` (`SpatialIndex`)                 | `platform/spatial/spatialIndexService.ts` (`SpatialIndexService`)                    | 组合根装配的常驻空间索引服务                          |
| `platform/dataEngine/assetStore.ts` (`AssetStore`)                  | `platform/asset/assetStoreService.ts` (`AssetStoreService`)                          | 常驻资产存储服务（补齐 `dispose()` 转调 `close()`）   |
| `widgets/image/imageTextureCache.ts` (`ImageTextureCache`)          | `platform/asset/imageTextureService.ts` (`ImageTextureService`)                      | 常驻纹理缓存与保活服务，归位 `platform/asset/`        |
| `platform/dataEngine/dbProvider.ts` (`DbProvider`)                  | `platform/dataEngine/dbProviderService.ts` (`DbProviderService`)                     | 常驻 IndexedDB 持久化与压缩服务                       |
| `platform/selector/selectorDblClick.ts` (`SelectorDblClick`)        | 并入 `platform/interaction/editRouterService.ts` (`EditRouterService`)               | 双击监听与编辑入口路由合一（或 `dblClickService.ts`） |
| `platform/selector/selectorMarquee.ts` (`MarqueeSession`)           | `platform/selector/marqueeSession.ts` (`MarqueeSession`)                             | 文件名与导出类名 `MarqueeSession` 对齐                |
| `platform/textEngine/richTextEditor.ts` (`RichTextEditor`)          | `platform/textEngine/richTextKernel.ts` (`RichTextKernel`)                           | 与对偶 `PlainTextKernel` 统一 `*Kernel` 命名          |
| `platform/textEngine/richTextEditorLoader.ts`                       | `platform/textEngine/richTextKernelLoader.ts` (`RichTextKernelLoader`)               | 随内核命名同步                                        |
| `widgets/tree/service/treeService.ts` (`TreeService`)               | `widgets/tree/treeService.ts` (`TreeService`)                                        | 提升至切片根目录，与其他控件对齐                      |
| `widgets/tree/model/treeMapModel.ts` / `vm/treeMapVm.ts`            | `widgets/tree/treeMapModel.ts` / `widgets/tree/treeMapVm.ts`                         | 主 Model/Vm 提升至切片根目录                          |
| `widgets/tree/focus/treeFocusController.ts` (`TreeFocusController`) | `widgets/tree/treeFocusService.ts` (`TreeFocusService`)                              | `Controller` → `Service`                              |
| `widgets/tree/drag/treeDragController.ts` (`TreeDragController`)    | `widgets/tree/treeDragService.ts` (`TreeDragService`)                                | `Controller` → `Service`                              |
| `widgets/tree/tool/treeToolController.ts` (`TreeToolController`)    | `widgets/tree/treeToolService.ts` (`TreeToolService`)                                | `Controller` → `Service`                              |
| `widgets/tree/ops/treeOps.ts` (`TreeOps`)                           | `widgets/tree/treeMutationService.ts` (`TreeMutationService`)                        | 有状态 `Disposable` 命令服务，脱离 `*Ops.ts`          |
| `widgets/tree/{connector,drop,kinds,layout,nav}/{mind,org}.ts`      | `<dir>/mind<Role>.ts`、`<dir>/org<Role>.ts`（如 `mindConnector.ts`、`orgLayout.ts`） | 消除 9 个重名裸文件                                   |
| `widgets/image/imageLoadController.ts` (`ImageLoadController`)      | `widgets/image/imageLoader.ts` (`ImageLoader`)                                       | 单 `ImageVm` 实例私有的加载状态机，去 `Controller`    |
| `widgets/line/anchor/lineAnchorFollow.ts` (`LineAnchorFollow`)      | `widgets/line/anchor/lineAnchorFollowService.ts` (`LineAnchorFollowService`)         | 升级为锚定跟随重路由唯一常驻服务（§2.4.5）            |
| `widgets/line/draw/lineQuickAdd.ts` (`LineQuickAdd`)                | `widgets/line/draw/lineQuickAddService.ts` (`LineQuickAddService`)                   | 常驻快捷建图编排服务                                  |
| `widgets/line/handles/lineEndpointDrag.ts` (`LineEndpointDrag`)     | `widgets/line/handles/lineEndpointDragService.ts` (`LineEndpointDragService`)        | 常驻端点拖拽重锚服务                                  |
| `widgets/line/text/lineSegTextSlide.ts` (`LineSegTextSlide`)        | `widgets/line/text/lineTextSlideService.ts` (`LineTextSlideService`)                 | 常驻线上文字滑动手势服务                              |

#### 2.1.4 结构与命名自动化门禁

1. **`eslint.config.js` 七层依赖门禁**：补齐 `traits/`（仅可依赖 `types / common / base`）与 `tools/`（可依赖 `widgets` 及下层，`widgets` 禁止反向依赖 `tools`）。
2. **`scripts/check-core-structure.mjs`**（并入 `pnpm verify` 静态快检，零外部依赖）：
   - `packages/core/src/traits/` 下所有非测试 `.ts` 文件必须匹配 `^[a-z][a-zA-Z0-9]*Trait\.ts$`；`traits/` 之外禁止使用 `*Trait.ts`；
   - `packages/core/src/` 非测试文件禁止匹配 `*(Controller|Manager|Coordinator|Arbiter|Router)\.ts$`（路由与仲裁统一以 `*RouterService.ts` / `*ArbiterService.ts` 归入 `*Service.ts`）；
   - 所有 `*Ops.ts` 文件禁止包含 `export class`；
   - `packages/core/src/widgets/*/` 每个一级子目录必须同时存在 `*Model.ts`、`*Vm.ts`、`*Service.ts`（确保非控件工具与横向套件不会再次混入 `widgets/`）。

---

### 2.2 能力表达统一规则（解决 1.1、1.2）

| 能力性质                                     | 唯一表达方式                                       | 所在层      |
| -------------------------------------------- | -------------------------------------------------- | ----------- |
| 与实例状态无关的布尔 / 枚举 / 字段名列表     | `WIDGET_REGISTRY` 静态声明                         | `types/`    |
| 基于静态声明或数据字段的横向特征查询与重映射 | 数据特征 `*Trait.ts` 纯函数                        | `traits/`   |
| 依赖实例运行时状态、且只有部分控件有意义     | **Vm Trait 接口 + 集中守卫**（`traits/*Trait.ts`） | `traits/`   |
| 所有控件都有、各自实现                       | `IBaseWidgetVm` 必选方法（如交互几何）             | `types/`    |
| 需要控件服务参与的行为（编辑入口、拖拽委托） | 控件服务构造时向平台 `*Service` **自注册**（§2.5） | `platform/` |
| 局部 `Set` 常量 / 类型字面量比较             | **禁止**（lint 拦截，白名单见 §1.1）               | —           |

#### 2.2.1 新增静态声明

在 `IWidgetCapabilities` 旁新增 `IWidgetStaticTraits`（并入 `WIDGET_REGISTRY` 条目，保持「只声明偏离项」的 `caps()` 写法）：

```ts
interface IWidgetStaticTraits {
  /** 几何形态：rect = x/y/w/h；points = 世界坐标点集（LINE/PEN）；tree = 布局派生 */
  geometryKind: 'rect' | 'points' | 'tree';
  /** 可被容器（FRAME）收纳；锚定线等运行时排除仍由 connectorTrait 判定 */
  containable: boolean;
  /** 克隆/粘贴建序（小者先建）：FRAME 0、LIFELINE 1、其他 2 */
  cloneRank: number;
  /** 引用其他控件 id 的字段，克隆时统一重映射：LINE ['startNodeId','endNodeId']、ACTIVATION ['lifelineId'] */
  refFields: readonly string[];
  /** 批量样式面板特征：fill / stroke / text */
  styleTraits: readonly ('fill' | 'stroke' | 'text')[];
}
```

`editable`、`rotatable` 等既有能力位保持不变；`geometryKind` 与既有 `family` 的关系：`family: 'tree'` ⇔ `geometryKind: 'tree'`，由注册表单测锁定。

#### 2.2.2 数据特征 Trait 函数

```ts
// traits/styleableTrait.ts
export const isHollowFill = (d: { fill?: unknown }): boolean => d.fill === 'none';
// traits/assetHolderTrait.ts
export const assetRefsOf = (d: IWidgetData): string[] => /* 从 schema 约定的资产字段提取 */;
// traits/cloneableTrait.ts
export const cloneRankOf = (type: WidgetType): number => WIDGET_REGISTRY[type].traits.cloneRank;
export const remapWidgetRefs = <D extends IWidgetData>(data: D, idMap: ReadonlyMap<string, string>): D => /* 按 refFields 重映射 */;
```

T7、T8、T9、T13 统一调用 `traits/*Trait.ts`，不再判断具体类型。

#### 2.2.3 消费方改写映射

| 编号     | 改写为                                                                                     |
| -------- | ------------------------------------------------------------------------------------------ |
| T1       | `inlineEditableTrait`：`IInlineEditableTrait.getEditSession()`（§2.3.2）                   |
| T2 / T3  | `capabilities.editable` + `EditRouterService`                                              |
| T4       | `EditRouterService`（§2.5.1）                                                              |
| T5 / T6  | `geometryKind === 'points'` 与 `connectorTrait`（§2.3.1）                                  |
| T7       | `cloneableTrait`（`cloneRankOf` + `remapWidgetRefs`）                                      |
| T8       | `styleableTrait`（`sharedStyleTraitsOf` 交集；默认色由注册表或控件 ActionBar 提供）        |
| T9 / T13 | `styleableTrait.isHollowFill` / `assetHolderTrait.assetRefsOf`                             |
| T10      | `containableTrait.isContainableWidget`（结合静态 `containable` 与 `!isAnchoredConnector`） |
| T11      | `family === 'tree'` + 按 family 的拖拽委托（§2.5.2）                                       |
| T12      | `TREE_KINDS[kind].defaultOrientation`                                                      |

#### 2.2.4 横向类型字面量门禁

`eslint.config.js` 对 `packages/core/src/traits/**`、`packages/core/src/platform/**` 与 `packages/core/src/board/**`（§1.1 白名单除外）新增：

```js
'no-restricted-syntax': ['error', {
  selector: "Literal[value=/^(SHAPE|TEXT|STICKY|LINE|PEN|IMAGE|SYMBOL|FRAME|LIFELINE|ACTIVATION|COMPARTMENT|MIND_MAP|ORG_CHART)$/]",
  message: '横向层不认具体控件类型：改用 WIDGET_REGISTRY 静态能力或 traits/*Trait.ts（docs/04-widgets-and-diagrams/widget-system.md）',
}]
```

迁移期先以 `warn` 接入并在 `scripts/ratchets.json` 记录计数棘轮（只降不升），清零后切 `error`；单测锁定该正则覆盖 `Object.keys(WIDGET_REGISTRY)` 全集。

---

### 2.3 Vm Trait 拆分（解决 1.3）

#### 2.3.1 契约 Trait 清单

`IBaseWidgetVm` 移除全部 9 个可选探针，按横向关注点拆入 `traits/*Trait.ts`：

| 文件（`traits/`）          | 接口名                   | 方法                                                             | 实现方                                         |
| -------------------------- | ------------------------ | ---------------------------------------------------------------- | ---------------------------------------------- |
| `resizeShapedTrait.ts`     | `IResizeShapedTrait`     | `constrainResize(start, next, dir)`、`resizeAxis(): 'v' \| null` | Compartment / Lifeline / Activation            |
| `connectionPolicyTrait.ts` | `IConnectionPolicyTrait` | `isConnectionTarget()`、`canQuickAdd()`、`isRouteObstacle()`     | Shape / Symbol / Frame / Lifeline / Activation |
| `axisHostTrait.ts`         | `IAxisHostTrait`         | `getAxisAnchor(geom?)`                                           | Lifeline                                       |
| `anchorDelegateTrait.ts`   | `IAnchorDelegateTrait`   | `anchorFollowHosts(): string[]`                                  | Activation                                     |
| `connectorTrait.ts`        | `IConnectorTrait`        | `isAnchored()`、`isAxisMessage()`                                | Line                                           |
| `selectionOutlineTrait.ts` | `ISelectionOutlineTrait` | `getSelectionOutline(rect?)`                                     | Lifeline                                       |
| `inlineEditableTrait.ts`   | `IInlineEditableTrait`   | `getEditSession(): IInlineEditSession`                           | Text / Sticky / Shape / Symbol                 |

`IConnectionPolicyTrait` 的三个方法在接口内为必选；未实现该 Trait 的控件由 `connectionPolicyTrait.ts` 内的查询函数缺省返回「是连接目标 / 出快捷点 / 是障碍」，与既有缺省语义完全一致。

#### 2.3.2 内联编辑会话 Trait（T1）

```ts
// traits/inlineEditableTrait.ts
export interface IInlineEditSession {
  getRect(): IEditRect; // 由各 Vm 给出自身局部编辑几何（SHAPE 内接中心、SYMBOL 标签带、STICKY 全盖、TEXT 内缩）
  getContent(): string; // html；SYMBOL 负责纯文本 label ↔ <p> 互转
  commit(html: string): Record<string, unknown>;
  style: IEditStyleOverrides; // anchor / singleLine / heightMode / padding / allowRichFormat
}

export interface IInlineEditableTrait {
  getEditSession(): IInlineEditSession;
}
```

`textService` 只负责：通过 `isInlineEditable(vm)` 取得 `vm.getEditSession()` → 合并通用排版样式与旋转角 → `editing.begin()`。各控件专属编辑框几何回到各自纵向切片内（如 `shapeEditLayout.ts`、`stickyEditLayout.ts`）。

#### 2.3.3 守卫约束

```ts
// traits/axisHostTrait.ts
export const isAxisHost = (vm: IBaseWidgetVm): vm is IBaseWidgetVm & IAxisHostTrait =>
  typeof (vm as Partial<IAxisHostTrait>).getAxisAnchor === 'function';
```

- 守卫只允许定义在对应的 `traits/*Trait.ts` 内，消费方禁止手写 `'xxx' in vm`；
- 实现方 Vm 类声明必须显式写 `implements IAxisHostTrait, ...`，由编译器校验方法签名，同时让人一眼从类头读出该控件挂载了哪些横向能力。

---

### 2.4 依赖显式化与通信形态统一（解决 1.4、1.5、1.6）

#### 2.4.1 服务间通信四形态

| 依赖方向         | 标准形态                                                  | 示例                                                     |
| ---------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| 输出：通知别人   | 只读 rx 流（`$` 后缀，`Subject` 私有、对外 `Observable`） | `selector.dragCommitted$`、`rectEditor.resizeCommitted$` |
| 输入：询问别人   | 构造注入的 `deps` 窄接口对象                              | `deps.isEditing()`、`deps.quickAdd.parentOf(id)`         |
| 多方参与的优先链 | 平台仲裁服务，参与方构造时自注册                          | `GestureArbiterService`                                  |
| 共享的交互忙碌态 | 平台状态服务                                              | `InteractionStateService`                                |

#### 2.4.2 输出回调改流

| 现可变回调字段                                   | 新只读流                                           |
| ------------------------------------------------ | -------------------------------------------------- |
| `selector.onDragCommitted`                       | `selector.dragCommitted$: Observable<IDragCommit>` |
| `selector.onCloneDragCommitted`                  | `selector.cloneDragCommitted$`                     |
| `selector.onActivate`                            | 移除，改由 `EditRouterService`（§2.5.1）           |
| `rectEditor.onResizeCommitted`                   | `rectEditor.resizeCommitted$`                      |
| `rectEditor.onRotateCommitted / onRotatePreview` | `rotateCommitted$ / rotatePreview$`                |
| `*.onLockedHint`、`*.onToolHint`                 | 各服务 `hint$`，组合根 `merge` 进 `outputs` 提示流 |
| `clipboard.onPasteImage / onPastePlainText`      | `clipboard.pasteImage$ / pastePlainText$`          |

**时序契约**：`Subject.next` 为同步派发，发射位置保持在原回调调用点（含事务内外位置），不改变撤销分界与同步读写语义。

#### 2.4.3 输入探针改构造 `deps` 与参数对象化

```ts
interface ILineServiceDeps {
  interaction: IInteractionStateReader;
  quickAdd: {
    defaultShapeType(): ShapeType;
    parentOf(srcId: string): string | null;
    adopt(parentId: string, childId: string, rect: IRect): void;
  };
  drawPolicy(): ILineDrawPolicy | undefined;
}
```

- 6 个及以上参数的构造函数统一收敛为 `(core: ICoreDeps, deps: IXxxDeps)` 两段式：`core` 为核心平台服务窄集合，`deps` 为该服务专属查询端口；
- `ContextMenuService` 的 6 个布尔查询闭包收为 `IContextMenuQueries`；
- 单测侧配套 `createXxxDeps(overrides)` 桩工厂，消除位置参数错位风险。

#### 2.4.4 平台交互状态与手势仲裁服务（`platform/interaction/`）

- **`InteractionStateService`**（`interactionStateService.ts`）：集中维护 `dragging / resizing / rotating / editing / labelEditing` 等交互期活跃标志，替代 `lineService.busyProbe`、`frame.laneOverlayBusyProbe`、`sequence.lifelineOverlayBusyProbe` 与各处 `editingProbe`。
- **`GestureArbiterService`**（`gestureArbiterService.ts`）：提供 `register(priority, handler): IDisposable`，`SelectorService` 按下时按优先级询问仲裁器，首个返回 `true` 者消费手势。frame 泳道浮层、sequence 生命线浮层、line 端点手柄各自在构造时按明确优先级常量自注册，彻底消除 `selector.lineGestureHook` 的手工覆盖串链。

#### 2.4.5 `LineAnchorFollowService`（解决 1.5）

将原 `widgets/line/anchor/lineAnchorFollow.ts` 升级为完整的常驻协调服务 `LineAnchorFollowService`（`lineAnchorFollowService.ts`）：

- 构造注入 `vmEngine / engine / lineService / selector / rectEditor`；
- 统一订阅 `selector.dragCommitted$`、`rectEditor.resizeCommitted$ / rotateCommitted$`、手势实时移动流（吸收原 `wireGestureMoveStreams`）与 `vmEngine` 节点几何变更流（迁出 `boardAssemblyCore.ts` 中的重路由逻辑）；
- 内部通过 `connectorTrait` 与 `anchorDelegateTrait` 完成轴消息刷新、关联宿主展开、`rewirePortsAfterResize` 与 `reattach`；
- `DuplicateService` 自行订阅 `dragCommitted$ / resizeCommitted$ / rotateCommitted$` 重置步进记忆，不再借道重路由回调。

#### 2.4.6 `SelectorService` 解环

对 `selector ↔ refLine / group / frame` 三个惰性 getter 解环：

1. **`RefLineService` 显式传参排除集**：`RefLineService` 不持有 `SelectorService`，先于 `SelectorService` 构造并以窄接口 `ISnapService` 注入 `SelectorService`；拖拽吸附调用 `adsorb(rect, excludeIds)` 时由调用方显式传入当前排除 ID 集，契合渲染同步铁律第 3 条（交互数学无隐式跨帧状态）。
2. **`IGroupLookup` / `IFrameLookup` 窄查询注入**：`GroupService` 与 `FrameService` 的只读查询契约保留在 `types/`，若需响应选区变化则单向订阅 `selector.selected$`，消除构造期循环。

验收：`SelectorService` 构造签名不再包含 `() => Service` 惰性 getter。

---

### 2.5 平台编辑路由与 family 委托（解决 T4、1.7）

#### 2.5.1 `EditRouterService`（`platform/interaction/editRouterService.ts`）

```ts
export interface IEditRouterService {
  readonly hint$: Observable<string>;
  register(type: WidgetType, enter: (id: string, world?: IPoint) => void): IDisposable;
  enter(id: string, world?: IPoint): boolean; // 统一处理锁定拦截、发 hint$ 并分派已注册处理器
}
```

- 各纵向服务在构造期自注册自身负责的编辑入口（`TextService` 注册 TEXT / STICKY / SHAPE / SYMBOL，`FrameService` 注册 FRAME，`CompartmentService` 注册 COMPARTMENT，`LifelineService` 注册 LIFELINE，`TreeService` 注册 MIND_MAP / ORG_CHART）；
- 双击激活与键盘 `Enter` 统一调 `editRouter.enter(id, world)`，一举消除 `selector.onActivate`、`EDITABLE_BY_DBLCLICK` 与 `enterEditSelection` 三处硬编码（T2 / T3 / T4）。

#### 2.5.2 按 `WidgetFamily` 注册的交互委托

`SelectorService` 的 `treeDragDelegate` 改为构造期或平台委托表的 `familyDelegates: Partial<Record<WidgetFamily, IFamilyInteractionDelegate>>`；框选聚焦与样式命令分发按 `WIDGET_REGISTRY[type].family` 查表转发，`platform/` 与 `board/commands/` 不再出现 `MIND_MAP` 或 `tree` 专属字段（解决 T11、1.7）。

---

### 2.6 类型化控件工厂与生命周期容器（解决 1.8、1.9）

#### 2.6.1 `IWidgetFactory` 替换 `ServiceRegistry`

```ts
// types/：Vm 构造期可用依赖全集（签名即依赖，漏传编译期即报错）
export interface IWidgetVmContext {
  textRender: ITextRenderService;
  imageTextures: IImageTexturePort; // 直接构造注入 ImageVm，消除 assembleCore 中 instanceof 补线
  vpScale(): number;
  sequence: ISequenceLookup;
}

export interface IWidgetFactory {
  createModel(type: WidgetType): IBaseModel;
  createVm(type: WidgetType): IBaseWidgetVm;
  has(type: string): boolean;
}

// board/assembly/widgetRuntime.ts（含纵向单选 ActionBar 注册，消除 boardActionBar.ts 类型分发表 T14）
SHAPE:    { Model: ShapeModel, createVm: (c) => new ShapeVm(c.textRender), buildActionBar: shapeActionBarItems },
IMAGE:    { Model: ImageModel, createVm: (c) => new ImageVm(c.imageTextures) },
LIFELINE: { Model: LifelineModel, createVm: (c) => new LifelineVm(c.vpScale, c.sequence), buildActionBar: lifelineActionBarItems },
```

- `DataEngineService`、`VmEngineService` 构造参数由 `(registry, tokens)` 简化为 `factory: IWidgetFactory`；
- `ISequenceLookup` 采用显式 `createDeferredSequenceLookup()`（未绑定前返回空轴/空数组，与现 `try/catch` 兜底等价，`SequenceService` 构造后单次 `bind`）；
- 删除 `platform/registry/serviceRegistry.ts` 与 `board/assembly/tokens.ts`。

#### 2.6.2 `LifetimeScope` 统一托管逆序销毁

在 `base/disposable.ts` 基于既有 LIFO + 幂等的 `DisposableBag` 扩展 `LifetimeScope`：

```ts
export class LifetimeScope extends DisposableBag {
  own<T extends IDisposable>(resource: T): T {
    this.add(resource);
    return resource;
  }
}
```

- 组合根每创建一个服务即 `const selector = scope.own(new SelectorService(...))`，横切 `Subscription` 也统一 `scope.add(sub)`（替代独立 `teardownBag`）；`AssetStoreService` 实现 `dispose()` 转调 `close()`；
- `boardTeardown.ts` 收敛为语义前置收口（`editingService.exitActive()` flush 尾字、取消 idle 预取）+ `scope.dispose()`；
- 实施前先用顺序锁测试对比现手写序列与 LIFO 序列（重点核验 `textRender`、`history`、`gridSnap` 后移无副作用），必要处用显式 `scope.add()` 定序并写明原因。

#### 2.6.3 分阶段强类型服务包

`assembleInteraction`、`assembleTools` 与 `assembleCore` 对齐，均返回强类型非空服务对象，在组合根汇聚为 `sdk.services: IBoardServices`，消除 `BoardSDK` 上数十个可选字段与 `?.` 链；`BOARD_PUBLIC_MEMBERS` 投影与分类编译锁保持不变。

---

### 2.7 文档与脚本同步清单

| 文件                                                        | 更新内容                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `AGENTS.md` 铁律 4 / 铁律 7 / 代码风格（已确认）            | 更新铁律 4（去 ServiceRegistry，明确定位 `LifetimeScope` 与 `IWidgetFactory`）、铁律 7 与后缀规范      |
| `docs/01-architecture/conventions.md` §1–§3、ADR-3 / ADR-4  | 七层目录拓扑与 ESLint 边界、`traits/*Trait.ts` 与 `*Service.ts` 角色后缀规范、ADR-3 与通信四形态       |
| `docs/01-architecture/overview.md` §4                       | 组合根只连线与托管生命周期；`platform/asset`、`platform/interaction`、`platform/collab`、`tools/` 职责 |
| `docs/04-widgets-and-diagrams/widget-system.md` §1–§2       | 能力表达规则表、`traits/` 17 项清单、`widgets/` 与 `tools/` 边界                                       |
| `docs/02-data-and-storage/assets.md`                        | `AssetStoreService` 与 `ImageTextureService` 归属 `platform/asset/` 及 `ImageVm` 构造注入契约          |
| `docs/03-render-and-interaction/text-and-editing.md`        | `inlineEditableTrait`、`EditRouterService`、`PlainTextKernel / RichTextKernel` 对偶命名                |
| `docs/03-render-and-interaction/selection-and-transform.md` | 规则 6 指向 `traits/` 与横向类型字面量 lint 门禁                                                       |
| `docs/04-widgets-and-diagrams/flowchart.md`                 | `LineAnchorFollowService` 作为锚定线跟随与重路由唯一常驻服务                                           |
| `scripts/check-font-units.mjs`                              | 同步 `richTextEditor.ts → richTextKernel.ts` 白名单路径                                                |

AGENTS.md 已确认改写措辞（在 WP11 同步落库）：

- **铁律 4（显式依赖）**：构造函数注入，在组合根按顺序手工装配，生命周期由 `LifetimeScope` 按创建逆序释放；控件 Model/Vm 经类型化 `IWidgetFactory` 创建；服务间通知走 rx 流、询问走构造注入的窄接口；禁止装饰器 DI、服务定位器（运行时按 token 取依赖）、构造后补线与全局单例。
- **铁律 7（新增控件 = 三件套）**：`widgets/<name>/` 下 `xxxModel.ts + xxxVm.ts + xxxService.ts (+ xxxActionBar.ts)` + `WIDGET_REGISTRY / WIDGET_RUNTIME` 注册；无持久化模型的纯工具/复合工具放 `tools/<name>/`；跨控件横向能力抽入 `traits/*Trait.ts`；不改 `dataEngine / vmEngine`。
- **代码风格文件命名**：横向能力文件统一 `xxxTrait.ts`（仅限 `traits/`）；纵向与平台常驻协调类统一 `xxxService.ts`（禁用 `Controller / Manager / Coordinator`），视图 `xxxVm.ts`，模型 `xxxModel.ts`，无状态操作纯函数 `xxxOps.ts`；接口 `I` 前缀；rx 流 `$` 后缀；常量 `UPPER_SNAKE`。

## 3. 实施步骤

> 每个工作包独立提交、独立可回退；新建文件一律直接落在 §2.1 的目标目录与最终命名上，避免二次搬迁。每完成一个工作包执行 `pnpm verify:log`，涉及交互的工作包补跑 `pnpm test:e2e`。

### 3.1 工作包划分

#### WP0 护栏、特征测试与棘轮基线

- 新增**销毁顺序锁测试**：组装完整画布后 `dispose()`，记录全部服务释放顺序快照。
- 新增**行为特征测试**：覆盖 13 类控件双击/`Enter` 编辑入口、克隆建序与引用重映射、多选 ActionBar 面板项、拖拽/缩放/旋转后锚定线重路由、指针手势优先链（生命线浮层 > 泳道浮层 > 连线端点）。
- 在 `eslint.config.js` 接入横向类型字面量规则与组合根禁止构造后补线规则（均先设 `warn`），并在 `scripts/ratchets.json` 建立只降不升的计数棘轮。

验收：`pnpm verify:log` 全绿；棘轮基线生效。

#### WP1 类型化控件工厂与资产纹理归位

- 新建 `platform/asset/`，使用 `git mv` 迁入 `assetStoreService.ts`、`assetGc.ts`、`assetMigration.ts`、`imageTextureService.ts`、`imageKeepAlive.ts`（纹理端口契约下沉 `types/`）。
- 新增 `IWidgetVmContext`（含 `imageTextures`）与 `IWidgetFactory`；重写 `widgetRuntime.ts`（同时将单选 `buildActionBar` 并入各控件纵向注册条目，消除 `boardActionBar.ts` 的按类型分发表 T14），移除 `boardAssemblyCore.ts` 中 `vm instanceof ImageVm` 补线。
- `DataEngineService`、`VmEngineService` 切换为注入 `IWidgetFactory`；删除 `platform/registry/serviceRegistry.ts` 与 `board/assembly/tokens.ts`。

验收：core 内无 `ServiceRegistry / Tokens`；图片粘贴、刷新恢复与资产 GC 测试通过。

#### WP2 `LifetimeScope` 与 teardown 收敛

- `base/disposable.ts` 新增 `LifetimeScope`；组合根全部服务改 `scope.own(new ...)`，横切订阅并入 `scope`。
- 对照 WP0 销毁顺序快照逐项核验 LIFO 顺序差异，必要处以显式 `scope.add()` 定序并注释原因；收缩 `boardTeardown.ts`。

验收：销毁顺序锁测试更新且无泄漏；StrictMode 双挂载、项目导入销毁与只读标签切换 e2e 通过。

#### WP3 建立 `traits/` 层与静态/数据特征去类型化

- 将旋转矩形几何纯函数与共享色板/字号常量下沉至 `common/`。
- 新建 `packages/core/src/traits/`，在 `eslint.config.js` 配置 `traits` 层单向边界；将 `widgets/kit/` 全部 6 个文件迁入并规范命名为 `{widgetModel,rectWidget,dragCreate,multiKindTool,plainEdit,actionBar}Trait.ts`，删除 `widgets/kit/`。
- 在 `WIDGET_REGISTRY` 补齐 `IWidgetStaticTraits`；新建 `{containable,cloneable,styleable,assetHolder}Trait.ts`，改写 T7、T8、T9、T10、T12、T13。

验收：`widgets/kit/` 已移除；`traits/` 下全部文件符合 `*Trait.ts` 且零上层依赖；类型字面量棘轮计数显著下降。

#### WP4 Vm 契约 Trait 拆分与内联编辑会话

- 在 `traits/` 新建 7 个契约 Trait（`{resizeShaped,connectionPolicy,axisHost,anchorDelegate,connector,selectionOutline,inlineEditable}Trait.ts`）；从 `IBaseWidgetVm` 移除全部 9 个可选探针。
- 各控件 Vm 补齐 `implements I*Trait`；消费方改走 Trait 守卫与查询函数，消除 T5、T6。
- TEXT / STICKY / SHAPE / SYMBOL 实现 `IInlineEditableTrait`，`textService` 移除全部具体类型分支（T1）。

验收：`IBaseWidgetVm` 无可选方法；`textService.ts` 无类型字面量；文本编辑与视觉基线通过。

#### WP5 `EditRouterService` 与按 family 交互委托

- 新建 `platform/interaction/editRouterService.ts`；各纵向服务在构造期自注册编辑入口；双击与键盘 `Enter` 统一调 `editRouter.enter()`，消除 T2、T3、T4。
- `SelectorService` 的 `treeDragDelegate` 泛化为按 `WidgetFamily` 分派的交互委托，消除 T11 与 `platform/` 中的 `tree` 专属耦合。

验收：横向类型字面量棘轮计数清零；13 类控件编辑入口特征测试与思维导图框选/拖拽测试通过。

#### WP6 事件流化、`InteractionStateService` 与 `GestureArbiterService`

- 按 §2.4.2 将可变输出回调全部改为只读 `$` 流。
- 在 `platform/interaction/` 新建 `interactionStateService.ts` 与 `gestureArbiterService.ts`，替换全部 `*BusyProbe / *EditingProbe` 与 `selector.lineGestureHook` 串链；剩余查询收敛入各服务构造 `deps`。

验收：组合根「构造后补线」棘轮清零；平台/控件层无可变公共 hook 字段；手势优先链测试通过。

#### WP7 `LineAnchorFollowService` 收口重路由编排

- 将 `lineAnchorFollow.ts` 升级为 `lineAnchorFollowService.ts`，吸收组合根中的三个手势提交重路由回调、`boardAssemblyCore.ts` 的几何变更重路由订阅与 `wireGestureMoveStreams`；`DuplicateService` 改为自订阅手势提交流。
- 为 `LineAnchorFollowService` 补齐独立单测。

验收：组合根中无任何重路由与端口改写业务代码；`renderSync / adsorber / refLineService` 与连线 e2e 全绿。

#### WP8 构造参数对象化与 `SelectorService` 解环

- 将 ≥ 6 参数的构造函数统一重构为 `(core, deps)` 两段式，并提供测试桩工厂 `createXxxDeps`。
- 按 §2.4.6 消除 `SelectorService` 的三个惰性 getter 解环。

验收：非测试源码中无 ≥ 7 个位置参数的构造函数；`SelectorService` 构造签名无 getter 依赖。

#### WP9 目录拓扑重整与 `*Service.ts` 命名统一

- 新建顶层 `tools/`，使用 `git mv` 将 `eraser/`、`uml/`、`bpmn/` 迁出 `widgets/`，并在 `eslint.config.js` 启用 `widgets ← tools` 单向边界。
- 归并 `platform/network/` 与 `platform/awareness/` 为 `platform/collab/`。
- 扁平化 `widgets/tree/` 根目录主三件套入口，并将子目录 9 个 `mind.ts / org.ts` 裸文件改为带职责后缀的具名文件。
- 按 §2.1.3 对照表完成剩余存量类与文件重命名（`HoverService`、`SpatialIndexService`、`DbProviderService`、`RichTextKernel`、`Tree{Focus,Drag,Tool,Mutation}Service`、`Line{QuickAdd,EndpointDrag,TextSlide}Service`、`ImageLoader`、`marqueeSession`），同步 `scripts/check-font-units.mjs`。
- 接入 `scripts/check-core-structure.mjs` 并挂入 `pnpm verify` 静态快检。

验收：`check-core-structure` 全绿；全仓 `core/src` 零 `*Controller.ts`、`*Ops.ts` 零有状态类、`widgets/*/` 100% 为标准三件套切片；`@spinth/app` 零改动且构建预算达标。

#### WP10 分阶段强类型服务包

- 按 §2.6.3 让 `assembleInteraction / assembleTools` 返回强类型服务包并汇聚至 `sdk.services`，同步 `BoardSDK` 分类编译锁与窄宿主契约。

验收：`BoardSDK` 服务容器非可选；`BOARD_PUBLIC_MEMBERS` 数量与行为完全不变。

#### WP11 门禁封板与文档沉淀

- 将 `eslint.config.js` 中横向类型字面量与禁止构造后补线两条规则由 `warn` 提升为 `error`，清理 `scripts/ratchets.json` 临时棘轮项。
- 按 §2.7 完成 `docs/` 与 `AGENTS.md` 原地更新，通过 `check-doc-refs` 与 `hygiene`。
- 删除 `specs/core-architecture-hardening.md`。

### 3.2 工作包依赖图

```mermaid
flowchart LR
  WP0["WP0 护栏与特征基线"] --> WP1["WP1 控件工厂与 asset 归位"]
  WP0 --> WP3["WP3 traits 层与静态特征"]
  WP0 --> WP6["WP6 事件流与交互仲裁"]
  WP1 --> WP2["WP2 LifetimeScope"]
  WP3 --> WP4["WP4 Vm Trait 拆分"]
  WP4 --> WP5["WP5 EditRouterService"]
  WP6 --> WP7["WP7 LineAnchorFollowService"]
  WP6 --> WP8["WP8 参数对象化与解环"]
  WP2 --> WP9["WP9 目录与 Service 命名收口"]
  WP5 --> WP9
  WP7 --> WP9
  WP8 --> WP9
  WP9 --> WP10["WP10 强类型服务包"]
  WP10 --> WP11["WP11 门禁封板与文档沉淀"]
```

前中期三条主线可并行推进：**工厂与生命周期**（WP1 → WP2）、**`traits/` 层与去类型化**（WP3 → WP4 → WP5）、**显式通信流与解环**（WP6 → WP7 / WP8）；待新建/重写模块均落定后，在 **WP9** 一次性完成存量目录搬迁与 `*Service.ts` 重命名，避免并行分支上的文件路径冲突。

## 4. 风险与对策

| 风险                                                       | 对策                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 回调改 rx 流后事务内外同步时序变化                         | `Subject` 同步派发且发射点原位保留；特征测试锁死撤销步数与重路由结果                        |
| LIFO 自动销毁顺序与原手写顺序局部不一致                    | WP0 录制释放序列快照，WP2 逐项比对审查；确有逆序例外的资源以 `scope.add()` 显式定序         |
| 目录搬迁与批量重命名导致 git 历史断裂或脚本路径失效        | 全程使用 `git mv` 保持 rename 检测；核验 `index.ts / host.ts / dev.ts` 与 `scripts/*.mjs`   |
| `traits/` 引入后意外产生向 `platform / widgets` 的反向依赖 | WP3 建立目录当场开启 ESLint 分层禁令，`traits` 仅可 import `types / common / base`          |
| Trait 鸭子类型守卫误判                                     | 守卫集中于对应 `*Trait.ts`；实现类强制 `implements I*Trait`；单测遍历 13 类 Vm 校验守卫矩阵 |
| 约 30 个单测文件因构造签名或内部路径调整需同步             | 提供 `createXxxDeps` / `createTestWidgetFactory` 桩工厂；WP9 集中改路径避免多次折腾         |
| 公共面或首屏分包体积意外退化                               | `BOARD_PUBLIC_MEMBERS` 编译锁、`@spinth/app` 零改动验收、`check-bundle-budget` 门禁兜底     |

## 5. 总验收标准

- [ ] 顶层七层单向依赖（`types / common ← base ← traits ← platform ← widgets ← tools ← board`）由 ESLint 强制且零违规。
- [ ] `traits/` 下全部文件以 `*Trait.ts` 结尾；`widgets/*/` 100% 为三件套控件切片（无 `kit`、无纯工具）；常驻有状态协调类统一以 `*Service.ts` 结尾（零 `*Controller.ts`，`*Ops.ts` 零有状态类），由 `check-core-structure` 守护。
- [ ] `traits/**`、`platform/**` 与 `board/**`（白名单外）无控件类型字面量，ESLint 为 `error`。
- [ ] `IBaseWidgetVm` 无可选方法；所有 Trait 实现方显式 `implements I*Trait`。
- [ ] 组合根无构造后补线、无 `instanceof` 注入、无重路由与编辑分派业务逻辑；平台/控件层无可变公共 hook 字段。
- [ ] core 中无 `ServiceRegistry / Tokens`；`boardTeardown.ts` 收敛为前置收口 + `scope.dispose()`；`BoardSDK` 内部服务容器为强类型非空对象。
- [ ] 无 ≥ 7 位置参数的构造函数；`SelectorService` 无惰性 getter 解环。
- [ ] `@spinth/app` 零改动；`pnpm verify` 与 `pnpm test:e2e` 全绿；双平台视觉基线与首屏包体积预算无退化。
- [ ] §2.7 文档与脚本同步完成；本提案文件已清理。

## 6. 已拍板设计决策

1. **横向复用骨架导出类名**：与 `*Trait.ts` 文件名严格一致，命名为 `RectWidgetTrait`、`DragCreateTrait`、`MultiKindToolTrait`。
2. **`AGENTS.md` 条款更新**：认可 §2.7 中铁律 4、铁律 7 与代码风格命名条款的新措辞，在 WP11 同步落库。
3. **分阶段强类型服务包（WP10）**：正式纳入实施范围，消除 `BoardSDK` 上的可选服务字段与 `?.` 防御链。
4. **Trait 守卫方式**：采用集中于 `traits/*Trait.ts` 内的方法存在性守卫 + 实现类强制 `implements I*Trait` + 13 类 Vm 守卫矩阵单测。
5. **单选属性栏归属**：各控件单选 `buildActionBar` 并入 `WIDGET_RUNTIME` 纵向注册条目，`board/api/boardActionBar.ts` 不再保留按类型分发表，也不列入类型字面量白名单。
6. **`SelectorService` 与 `RefLineService` 解环**：`RefLineService` 先于 `SelectorService` 构造，拖拽吸附调用时显式传入排除选区 ID 集，不引入隐式选区缓存。
