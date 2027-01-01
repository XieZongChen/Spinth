# 选中、拖拽、缩放、编组与渲染同步

## 1. 渲染同步六原则（核心不变量）

画布上所有视觉对象（控件、选区框、缩放手柄、参考线、锚定连线）都是同一份数据的投影。修改交互与跟随逻辑必须严格遵守以下六条铁律：

1. **视觉代理禁止增量累加，一律绝对定位**：跟随框按 `f(起点状态, 当前全量输入)` 幂等计算（如 `moveTo(initUnion.x + dx, initUnion.y + dy)`），严禁在当前位置上叠加全量 delta。
2. **先渲染，后广播**：`BaseWidgetVm.setState` 微任务合批后先执行 `render(prev, next)` 更新 root 几何，再在 `afterUpdate` 发出 `onStateChanged$`，确保订阅者读取 `getBounds()` 恒为最新帧。
3. **交互数学无隐式跨帧状态**：纯函数只从「起点 + 当前输入 + 显式会话状态」推导，幂等无副作用；会话状态（如参考线粘滞线、`lastDx/lastDy`、`lastNext`）由 Service 持有并显式传参；屏幕→世界换算每帧现算，绝不跨帧缓存世界坐标。
4. **几何读取必须缩放感知**：`getBounds()` 必须把 `root.scale` 计入尺寸，不能只读未缩放的局部包围盒。
5. **松手落库使用最后一帧数学输出，不从视觉反推**：落库直取会话记录的 `lastDx/lastDy`（已含吸附修正）或 `lastNext`，避免「拖拽对齐、松手跳回」；points 世界坐标型（`LINE` / `PEN`）的 `getBounds()` 必须计入预览期间的 `root.position` 偏移。
6. **交互几何 per-type 分派**：拖拽与缩放的「视觉预览 + 松手落库」收口在 `IBaseWidgetVm` 必选的 `applyDragPreview / commitDrag / applyResizePreview / commitResize` 四个方法；可选的缩放整形、轮廓与锚定委托经 `traits/*Trait.ts` 集中守卫（`IResizeShapedTrait`、`ISelectionOutlineTrait`、`IAnchorDelegateTrait` 等）识别；横向层由 ESLint 禁止具体控件类型字面量分支。

## 2. 选中体系与悬停轮廓

选中状态唯一权威源为 `SelectorService.selected$`（有序 widget id 数组）。同一元素任何时刻仅展示一层选中视觉，主题功能蓝 `#2878ff`、1.5px 屏幕恒定边框、2px 微圆角与零内部填充统一来自 `common/selectionStyle.ts`。

| 组件                           | 职责                                         | 触发条件                      |
| ------------------------------ | -------------------------------------------- | ----------------------------- |
| `SelectorVm`                   | 空白处拖出的框选橡皮筋（半透明填充）         | `cursor` 模式空白处按下拖拽   |
| `SelectionVm`                  | 1.5px 选区外框或自定义轮廓（无内部填充）     | 单选或多选（单选连线不画框）  |
| `HoverVm`                      | 未选中图元的 1.5px 多原语悬停轮廓（零填充）  | `cursor` 模式指针命中未选中件 |
| `RectEditorVm`                 | 单选边框 + 四角缩放手柄 + 四边不可见缩放热区 | 单选可缩放控件                |
| `AwarenessVm` / `PeerRenderer` | 协同远端用户光标与选中框（单机不启用）       | 协同 awareness                |

关键命中与轮廓规则：

- **选中轮廓探针（`ISelectionOutlineTrait.getSelectionOutline`）**：实现 `ISelectionOutlineTrait` 的 Vm（如 `LIFELINE` 返回「头区 ∪ 轴带」多边形）由 `SelectionVm.showOutline` 直接绘制探针多边形而非外接矩形，拖拽/缩放跟随按目标矩形现算；平台层统一经 `traits/selectionOutlineTrait.ts` 的 `getSelectionOutline(vm)` 守卫取值，不按类型判断，`HoverService` 的悬停轮廓回落同源。
- **容器命中与框选**：`FRAME` 仅在「标题带 ∪ 边框环（屏宽 8px 折算世界值上限 32）」命中，内部空白清选区；框选时容器必须**完全包含**才入选，且入选容器的子元素从选区结果剔除。
- **树形图选中**：`selected$` 仍为树 widget id，节点级选中与框选由 `TreeService` 焦点体系承载。
- **手柄手势抑制单击编辑**：`RectEditorService` 手柄按下时设置单击抑制并执行 `setPointerCapture`，仅匹配手势指针的 `pointerup / pointercancel / lostpointercapture / cancelGesture` 才终止手势并清除抑制，防止缩放松手误触发文本编辑。
- **选中框与手柄视觉**：选区框 `1.5px` 功能蓝（`/ vpScale` 屏幕恒定）、`2px` 微圆角、零内部填充；框选橡皮筋保留 `8%` 淡蓝填充与 `0.6` 半透明蓝边。`RectEditorVm` 四角手柄为 `4.5px` 半径白心蓝边圆（hover 放大至 `5.5px`）、`7px` 圆形命中区，底影为纯 Graphics 半透明偏移圆（零 Filter）。缩放手势期间在选区底边中点下方 `10 / vpScale` 显示 `W × H` 蓝色胶囊，旋转态取世界 AABB 底边中点；松手、取消或隐藏立即消失，普通选中静止与拖拽移动不显示。
- **悬停轮廓**：`HoverService` 只读视口指针观察流做命中与显隐判定（显隐闸门与命中规则集中于此），`HoverVm` 挂在 `optionLayer` 最低层（`eventMode = 'none'`）只负责绘制，线宽 `1.5 / vpScale`（屏幕恒定）、复用 `SELECTION_COLOR`、`alpha 0.78`、零内部填充。命中取 `vmEngine.getVmByPoint` 最顶层；命中件已在 `selected$` 或无命中时隐藏，未选中 `LINE` / `PEN` 同样参与。`getHoverGeometry(world)` 优先：`rect`（世界 px `radius`，缺省 `SELECTION_RADIUS / scale`；θ=0 画圆角矩形，θ≠0 画旋转四边形）、`poly`、`ellipse`（旋转时采样闭合多边形）、`path`（开放路径；`2.5 / vpScale`、alpha 0.45、圆头圆角）；无探针或返回 null 时依次回落 `getSelectionOutline()`（≥3 点多边形）与 `getLocalRect() + root.rotation`。形状的 diamond / triangle-up / hexagon 走顶点多边形，ellipse 走椭圆，round-rect / stadium 带圆角，Sticky / Compartment / FRAME 使用自身圆角（多泳道池为直角），BPMN 事件贴合图标圆、网关贴合图标菱形，连线与画笔贴合完整有效路径（含 preview root 偏移），树图则只贴合 `hitNode(world)` 命中的单节点及 `presentation.radius`。仅在 cursor 模式、可写、非拖拽/框选、非缩放/旋转手势（`rectEditor.isResizing`）、无编辑会话且非视口平移时生效；指针离开画布、切工具、只读、进入编辑、按下或开始视口平移立即隐藏；`vpScale$` 变化时按最近指针位置重绘；同 id 同几何短路，不重复触发 `markRender()`。

## 3. 拖拽、起拖阻尼与单击创建容差

### 3.1 阻尼阈值与坐标零漂移

- **统一阻尼阈值**：`DRAG_TRACTION_SCREEN = 10` 屏幕 px（定义在 `common/interaction.ts`，每帧按缩放换算），由三处共用：
  1. 选中元素起拖阻尼；
  2. 框选启动边缘自动滚屏的锁存判据；
  3. `DragCreateTrait` 单击与拖拽画图的分界（低于 10px 视为单击：以**按下点**为中心放置默认尺寸、不选中、工具保持激活可连击；达到阈值转为拖拽画图，松手选中并切回选择工具。便签 `STICKY` 仅分界覆写为两轴各 `>= 24` 屏幕 px）。
- **Offset 法防漂移**：`dragStart` 记录 `offset = 鼠标世界坐标 − 选区左上角`，每帧 `目标位置 = 当前鼠标世界坐标 − offset`，拖拽期间视口同步平移或缩放也零漂移。

### 3.2 拖拽期零写库与松手事务

- **视觉预览**：每帧对参与 VM 调用 `vm.applyDragPreview(init, dx, dy)`，并对选区框绝对定位 `moveTo(initUnion + delta)`，期间零 Yjs 写入；拖拽开始即通过 `dragMove$` 通知 UI 隐藏 `ActionBar` 与 `TreeAddButtons`。锚定连线同样按预览几何实时重算——移动集合取拖拽会话的 `selector.previewIds`（级联展开全集），拖容器时子元素的连线一并跟随；与手势同源，零模型写。
- **级联展开（`composeCascadeLookup`）**：容器钩子与激活条随行钩子合成为统一 `IFrameLookup`——拖动容器携带其全部存活子元素，拖动生命线携带其绑定激活条（`selectedIds` 保持展开前集合，归属判定仅作用于用户选中的元素）。
- **单事务落库**：松手用最后一帧吸附/量化后的 `lastDx/lastDy` 批量调 `vm.commitDrag`，包入单次 `engine.transact`（一步撤销），事务内同步执行容器归属三态判定、激活条绑定重判；`selector.dragCommitted$` 在 `stopCapturing()` 前触发 `LineAnchorFollowService` 急切重路由锚定连线，委托宿主经 `delegatedAnchorHostsOf` 展开。
- **纯线选区特例**：普通连线不可整体拖动，纯线选区不建空拖拽会话（避免仅触发隐藏 `ActionBar` 的副作用）；仅当选区含时序图**轴消息**时建立纵向受限会话（`axis: 'v'`，`dx = 0`）。

### 3.3 Alt / Option + 拖拽克隆

- **按下语义**：命中件已在选区且按住 Alt（非 Shift）时，按下暂不拆组，记录 `altClickTarget`；未拖动松手才收敛为 `setSelected([top.id])`（保留既有 Alt 进组直选单体）。命中件不在选区时直接选中单体；越过 `DRAG_TRACTION_SCREEN` 后按当前帧 `e.altKey` 进入克隆预览。
- **交互期零写库**：克隆态下所有原件 `applyDragPreview(init, 0, 0)` 保持原地，不改 VM 位置、不写 Yjs；`optionLayer` 的 `SelectorClonePreview` 绘制 `init + (dx, dy)` 的半透明虚影（矩形/旋转四边形），选区框照常 `moveTo(initialUnion + delta)`，参考线与网格吸附照常。拖拽中按下/松开 Alt 实时切换虚影与普通移动预览。
- **松手落库**：`finishDragGesture` 以最终帧 Alt 状态分派；克隆分支不调用 `vm.commitDrag`，经 `selector.cloneDragCommitted$` 发出 `{ ids, dx, dy }`，组合根订阅后调用 `ClipboardService.cloneByOffset`——与 `Cmd+D` 共用单一克隆内核，在一个撤销捕获窗内写入新副本并选中。原件纹丝不动，一次 `Cmd+Z` 完整撤回全部克隆件。
- **取消与纯线特例**：pointercancel / Esc / 切工具 / 只读降级清虚影、原件预览复位，零 Yjs 残留。纯线选区沿用「不可整体拖动」契约，不建立拖拽会话，因此 Alt+拖不克隆纯线；含形状的混合选区、容器与编组按克隆内核的级联/组语义处理。

## 4. 交互几何契约、缩放与比例锁

### 4.1 per-type 交互几何方法

| 方法                              | rect 型（SHAPE/SYMBOL/TEXT/STICKY/IMAGE/FRAME/COMPARTMENT 等） | points 世界坐标型（LINE / PEN）                                |
| --------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| `applyDragPreview(init, dx, dy)`  | `root.position = init + delta`                                 | `root.position = delta`（`LINE` 常规为 no-op，轴消息仅改 `y`） |
| `commitDrag(init, dx, dy)`        | `updateRect({ x, y })`                                         | `update({ points: 平移后点集 })`（轴消息写端口 + points）      |
| `applyResizePreview(start, next)` | `root.position + root.scale`                                   | `mapPointsRect(points, start, next)`（禁止 `root.scale`）      |
| `commitResize(start, next)`       | `updateRect(next)`                                             | `update({ points: 重映射点集 })`，保持线宽不变                 |

### 4.2 缩放数学、探针与比例锁

单帧缩放矩形由 `resizeMath.planResize(start, dir, world, theta, ratio, snaps)` 统一产出：

- **图片 Shift 比例锁（能力位 `keepRatio`，当前仅 `IMAGE`）**：普通拖拽自由缩放；按住 `Shift` 时按手势起点矩形宽高比（`start.width / start.height`）锁定，手势中途按/松 `Shift` 即时切换（无跨帧状态）。主轴判定：边柄取自身轴，角柄取相对变化量大的一轴；**参考线与网格吸附仅作用于主轴**，另一轴按比例派生，角柄锚定对侧角、边柄锚定对边，任一轴不足最小尺寸时两轴等比放大；旋转态同样生效（不吸附）。
- **缩放整形（`IResizeShapedTrait.constrainResize`）**：在吸附与网格量化之后的末位应用一次 `constrainResize(start, next, dir)`，确保预览、编辑框、选区框与落库拿到同一矩形，且保持被拖边位置不漂移（`LIFELINE` 以轴对称定宽，`ACTIVATION` 锁宽 10 仅改高，`COMPARTMENT` 守下限 `140×72`）。
- **纵轴缩放约束（`IResizeShapedTrait.resizeAxis`）**：返回 `'v'` 的控件（`ACTIVATION`）仅对纵向分量吸附且不渲染左右边缩放热区，避免窄条身被边热区覆盖无法拖动；横向层经 `traits/resizeShapedTrait.ts` 的 `isResizeShaped` / `getResizeConstraint` / `getResizeAxis` 守卫消费。
- **边热区让出中段（全控件平台规则）**：每条边热区厚度为 `min(10, 屏幕边长 − 8)` 屏幕 px，不足时不画该边热区，确保任意极小/极矮控件选中后中段至少保留 8 屏幕 px 可拖动。
- **缩放期跟随与松手重路由**：缩放期间（单选与多选一致）经 `resizeMove$` 调 `previewFollow()` 按预览矩形重算锚定线，仅视觉、零 Yjs 写；`commitResize` 后、`stopCapturing()` 前 `rectEditor.resizeCommitted$` 触发 `LineAnchorFollowService` 急切重路由锚定连线：先经 `rewirePortsAfterResize` 按旧锚点高度重写轴宿主消息端口（保住消息时间位置），再 `reattach` 宿主与 `delegatedAnchorHostsOf` 委托宿主，与缩放同一步撤销；旋转提交经 `rectEditor.rotateCommitted$` 以手势 θ 重路由。

### 4.3 网格吸附落库量化

网格吸附（视图偏好 `localStorage`，默认关，`GRID_SPACING = 16` 位于 `common/grid.ts`）仅量化落库坐标，覆盖拖拽、缩放固定角、拖拽创建起止角与自由线端点，与参考线的竞争裁决见 [snapping-and-refline.md](snapping-and-refline.md) §5。

## 5. 边缘自动滚屏（元素拖拽 / 树节点拖拽 / 框选）

当拖拽元素、拖拽树节点或框选进入视口边缘热区时，由 `EdgeAutoScrollService`（纯数学在 `edgeScrollMath.ts`）独占 rAF 逐帧平移视口：

- **热区与速度曲线**：四边热区宽 `120` 屏幕 px（缩放无关，两轴独立判定，四角支持斜向）；速度为连续线性斜坡 `v = 1080 × (1 − d / 120)` 屏幕 px/s（外沿 0、边缘上限 1080，越界钳顶），帧步长 `dt` 钳制在 `[0, 50ms]` 防止切后台恢复瞬移。
- **重放补偿零漂移**：每帧 `panBy` 后以最后一次指针屏幕坐标调用 `viewport.replayLastPointerMove()` 重算世界坐标，元素屏幕位置与框选角天然贴手，不做加法补偿。
- **启停条件**：仅在越过 10 屏幕 px 阻尼阈值后启用（框选同样锁存 10px 判据仅门控滚屏，不延迟实时框选本身，且选中集按帧去重实现稳态零重复写入）；松手、离热区、离开画布容器、切工具、只读降级、`blur`、`pointercancel` 或进入编辑会话时立即停止。缩放/旋转与创建工具不触发滚屏。

## 6. 对齐、分布与键盘微移

- **键盘微移**：方向键每次 1px、`Shift` 10px，支持八向组合；容器与生命线经级联查找带子/带激活条同事务移动；普通连线忽略微移，轴消息响应 `↑/↓` 沿轴平移。
- **对齐六向与分布两向**（`alignOps.ts`）：以选中集最小包围盒为基准，单次 `engine.transact` 落库 + 急切重路由 + `stopCapturing()`。
  - 整组在选区内折叠为单个参与体（delta 同值摊回组内成员）；
  - 自由线经 points 平移参与，锚定线不参与（随宿主重路由）；
  - `FRAME` 不作为对齐/分布参与体（容器内子元素照常参与）；生命线参与时绑定激活条同事务随行。

## 7. 编组（Group）

编组是轻量**选择聚合层**（非画布实体），通过在成员挂 optional `groupId` 实现（无容器渲染、无组级变换、无嵌套）：

- **数据与能力位**：`GroupIdField` 混入 10 类控件（`SHAPE` / `SYMBOL` / `TEXT` / `STICKY` / `IMAGE` / `PEN` / 自由 `LINE` / `COMPARTMENT` / `LIFELINE` / `ACTIVATION`）；锚定连线运行时禁止入组（吸附宿主时自动清除 `groupId`）；仅 `FRAME`、`MIND_MAP`、`ORG_CHART` 能力位 `groupable: false`。同组存活成员 `<= 1` 时语义自然消解，但不主动清字段以支持 undo 复活。
- **建组与解组**：`Mod+G` 建组（要求多选 `>= 2` 且全可组；同事务写入新 `groupId` 并经 `computeGroupZOrderContraction` 将成员 zOrder 归拢到连续区段防夹层）；`Mod+Shift+G` 解组（清除涉及全部组的 `groupId`）。`ActionBar` 多选区单按钮按 `groupService.getGroupActionState()` 在「编组 / 解组 / 禁用」间动态切换。
- **选择与框选集成**：点击组员自动扩展选中整组存活成员（按 zOrder 序）；`Alt+点击` 跳过扩展直选单体（进入组内缩放或再点编辑）；`Shift+点击` 整组切换；框选遵循**整组全入框才入选**（半含全剔）。
- **与容器的关系**：容器是几何归属层，编组是选择聚合层；容器内元素可自由编组，框选时若容器子元素包含已选组成员则容器不入选（不拆组），拖动容器按几何归属优先带走容器内成员。

## 8. 锁定、旋转与多选整体缩放

- **元素锁定**：`LockedField.locked?: boolean` 混入 13 类控件 schema；缺省/ false 即未锁。锁定后点选仍可选中以解锁，但拖拽、缩放、旋转、删除、微移、对齐/分布、编组/解组、层级、样式、剪切、编辑、连线段滑移与橡皮均跳过；框选/全选过滤锁定件。锁/解锁单事务 + `stopCapturing`（涉组时按整组原子生效），一次撤销；副本经克隆内核自动剔除 `locked`。尝试对已锁定元素拖拽、进入编辑或删除时弹出轻提示（拖拽手势期间切 `not-allowed` 光标），混合选区跳过锁定件时提示跳过数量。
- **锁态视觉与入口**：未选中锁定元素悬停显示中性灰屏幕恒定虚线轮廓（与未锁强调蓝实线区分）；全选锁定显示中性灰选中框与微填充；所有控件类型（含 `LINE`）的 ActionBar 均提供「锁定」入口，全锁 ActionBar 渲染紧贴选区的「已锁定 · 解锁」胶囊（无缩放/快捷按钮净空让位、Tooltip 附 `⇧⌘L` 快捷键，隐藏固定导出/删除尾部）；混合选区锁按钮文案切「锁定全部」；全锁右键菜单将「解锁」置顶并隐藏不可用写操作项（仅留解锁、复制、创建副本、复制样式、导出 PNG）。
- **角外侧旋转热区**：`SHAPE / TEXT / STICKY / IMAGE` 启用 `rotatable: true`；四角外斜 16 屏幕 px 的中心 / 10px 命中区（`/scale` 补偿），四角缩放手柄在命中层之上，缩放永远优先。悬停出 `ROTATE_CURSOR`，无可见常驻圆点。
- **实时角度胶囊**：旋转拖动中在选中框下方显示整数角度（归一到 -180..180），Shift 15° 吸附实时更新；松手/取消隐藏。纯 PIXI，零 Yjs 写。
- **多选整体等比缩放**：≥2 且全部可缩放/未锁/无纵轴限制/θ=0 时，联合外框只出四角手柄；拖角按对角锚点投影统一 k、保持组合宽高比并钳制最小成员尺寸。预览期零写，松手单事务逐成员 `commitResize`，`resizeCommitted$` 触发 `LineAnchorFollowService` 重路由，一次撤销；取消回弹。
- **降级约定**：旋转件不参与参考线与等间距吸附，多选框与 ActionBar 定位按世界 AABB 计算。
