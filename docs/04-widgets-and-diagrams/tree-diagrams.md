# 树形图族（脑图与组织架构图）

## 1. 架构定位：共享骨架 + 策略注入

树形图族涵盖 `WIDGET_REGISTRY` 中 `family: 'tree'` 的全部控件（当前为 `MIND_MAP` 与 `ORG_CHART`）。整棵树作为一个顶层 widget 存在，节点不是独立 widget，不进 `yWidgets` 数组、不占 `zOrder`，整体豁免空间索引与视口 culling。

- **三张单源注册表**：`WIDGET_REGISTRY`（`family: 'tree'` + schema + capabilities + traits）、`WIDGET_RUNTIME`（Model/Vm 工厂与单选 ActionBar 构建器）、`TREE_KINDS`（`widgets/tree/treeRegistry.ts` 种类策略表，与 `family: 'tree'` 双向编译锁，缺一处即编译失败）。
- **引擎唯一判据**：`isTreeWidgetType()` 统一分流 `vmEngine` 查询豁免与 culling 豁免；`SelectorService` 的子元素级交互委托按 `WidgetFamily` 分派，树族在组合根装配期经 `selector.registerFamilyDelegate('tree', treeService)` 注册，接管节点按下命中、拖拽重排、框选聚焦与焦点选区框。
- **策略接口（`ITreeKind`）**：骨架（`TreeMapModel` / `TreeMapVm` / `TreeService` / `TreeMutationService`）**零种类分支**，全部差异经策略注入：
  - `layout(orientation)`：纯函数布局算法；
  - `connector(orientation)`：输出纯绘图指令数组（`IConnectorCmd`: `moveTo / lineTo / arc / cubicTo`），VM 仅负责执行，使贝塞尔曲线与预览路径均可脱离 PIXI 单测；
  - `nav(orientation)`：方向键导航与删后焦点落点；
  - `drop(orientation)`：拖拽热区装配与命中判定；
  - `style`：节点呈现与测量单源。

## 2. 数据模型与增量同步

```text
MIND_MAP / ORG_CHART（顶层 Y.Map）
 ├── type: 'MIND_MAP' | 'ORG_CHART', zOrder
 ├── orientation?: 'horizontal' | 'vertical' | 'top-down'（optional 零迁移）
 ├── rect: YKeyValue（x/y 锚定根节点左上角，w/h 派生占位）
 └── root: Y.Map（TreeNode）
      ├── id, type: 'MIND_NODE', text（纯文本）
      ├── collapsed?: boolean（折叠态入文档，缺省展开）
      ├── direction?: 'left' | 'right'（逻辑侧，仅脑图根直接子节点落盘）
      ├── lineColor?, lineType?（缺省沿父链继承）
      └── children: Y.Array<Y.Map>（递归子树）
```

关键架构约束：

- **增量树同步**：`TreeNodeModel` 监听 `yChildren` 的 Yjs delta 并转译为 `childrenChange$` splice 事件，VM 按 delta 增量增删子节点而非重建整棵树；`toJSON()` 严格剥离 `children`，防止叶子编辑引起全祖先 O(子树) 序列化。
- **逻辑侧不重写**：`direction` 恒存逻辑侧 `left / right`（竖向脑图映射为上/下），切换 `orientation` 仅改图级字段、不重写任何节点，一步撤销且旧客户端降级无损。
- **跨种类投影（`projectSpecFor`）**：跨种类拖拽搬移时，`mind → org` 自动剥离 `direction / lineColor`；`org → mind` 落根层时按落点侧写入 `direction` 并分配未占用分支色。
- **根锚定与冒泡重排**：节点尺寸变更经渲染后 `onStateChanged$` 自底向上冒泡到根收敛，局部坐标系内完成对齐与平衡，绝不回写 `rect` 造成死循环（仅整体拖动整图时写 `rect`）。

## 3. 布局与连线设计

### 3.1 脑图（`MIND_MAP`）

- **横向布局（`mindHorizontal.ts`）**：左右分侧、子树按高纵向堆叠、父子互居中、每侧首末节点中点对齐根中心（根→一级水平距 `100`、普通父子 `48`、兄弟 `4`、根层兄弟下限 `38`；字号：根 28px / 一级 18px / 深层 14px，`maxWidth = 360` 自动换行）。
- **竖向布局（`mindVertical.ts`）**：横向算法的**严格转置**（宽高互换 → 横向计算 → 坐标互换），常量完全同值。
- **轻量化视觉**：中心主题为靛蓝 `#4f46e5` 圆角卡片（`12px`，白字对比 `6.3:1`），普通节点 `8px` 圆角；根与一级节点带纯 Graphics 柔和底影；分支色板为 6 色柔和高饱和（`#f43f5e / #3b82f6 / #10b981 / #f59e0b / #8b5cf6 / #06b6d4`）。
- **连线绘制**：
  - 普通节点：鱼骨聚合线（长 `24`）+ `R8` 真圆弧，线宽 `4`，颜色沿父链继承（兜底 `#10b981`）；
  - 根节点：二次贝塞尔曲线（转 cubic 指令），起点参数 `t` 由三段单调函数（指数/线性/饱和）按子节点距根中心距离计算，竖向脑图经 `(x, y)` 镜像变换。

### 3.2 组织架构图（`ORG_CHART`）

- **层对齐布局（`orgLayout.ts`，`top-down`）**：自底向上累计子树宽度，按层统一确定 `y` 坐标（层顶 = 上层最大底边 + `56`），自顶向下分配 `x` 槽位（父居子跨度中心，兄弟间隙 `24`，单子同中线垂直连线）。
- **卡片样式与正交总线**：节点采用白卡 `#ffffff` + 描边 `#cbd5e1` 卡片样式；连线采用正交总线（父底中心 → 中间横线 `midY` → 子顶中心，`R8` 圆角折线），线宽 `2`、默认色 `#64748b`。

## 4. 交互设计：焦点、折叠、拖拽与导航

### 4.1 选中、编辑与快捷键

- **节点级选中**：点击根节点选中整图（可整体拖动），点击子节点聚焦该节点；再点一次已聚焦节点或直接键入任意单字符进入 `plain` 内核编辑（直接键入全量替换节点文本）。工具单击创建树图时，按下即建图、松手只选中整图并聚焦根节点，不自动打开节点编辑器；创建后的第一次单击/键入才进入该节点编辑。节点编辑态消费与画布同一 `presentation`（字号/字重/字色/底色/描边/圆角/内边距），并隐藏底层文本节点防重影。
- **核心键位**：
  - `Tab`：新建子节点并聚焦（编辑态先落库再建子并继续编辑）；连续建节点每步 `stopCapturing()` 逐步撤销；
  - `Enter`：选中态建同级节点（根节点退化为建子）；编辑态提交退出，`Shift+Enter` 换行；
  - `Cmd/Ctrl + .`：折叠/展开焦点子树；
  - `Delete / Backspace`：删除节点（删根即删整图），焦点按种类规则自动落回后兄弟 → 前兄弟 → 父；
  - **方向键导航**（消费事件不回落 1px 微移，并驱动视窗安全区自动跟随）：
    - 脑图横向：`↑/↓` 同侧兄弟（越界上溯叔节点），`←/→` 依左右侧切子/父；
    - 脑图竖向：`↑/↓` 依上下侧切子/父，`←/→` 同侧兄弟；
    - 组织架构：`↑` 父、`↓` 最近子、`←/→` 同层兄弟（不跨叔）。

### 4.2 子树折叠（两种树共享）

- 折叠节点的子树不参与布局、渲染（VM 置 `visible = false`）、命中、导航、框选、拖拽落点与 `+` 按钮；隐藏后代总数一次 O(n) 后序统计。
- **徽标交互**：仅折叠节点在朝子侧边中点显示直径 `24` 深底白字 `+N` 徽标（折叠根锚在右下角）；点击徽标直接展开（优先于拖拽判定，不建拖拽会话）。
- **多入口与自动展开**：支持 ActionBar 折叠开关（有子才显示）、`Cmd/Ctrl + .` 与点击徽标；对折叠节点执行 `Tab` 建子或拖入子节点时，在同一事务内自动展开（一步撤销）。折叠导致焦点位于隐藏后代时焦点自动上移至折叠节点。

### 4.3 节点拖拽重排与跨图搬移

- 拖拽单轴位移 `>= 10` 屏幕 px 启动：原节点半透明 + 绝对定位拖影跟手 + 边缘自动滚屏，交互期零 Yjs 写入；被拖子树自身与后代不作为合法落点。
- **落点策略**：
  - 脑图：三层 `DropArea` 热区（扩区本体 + 同级列带 + 子节点零宽缝隙条；按 `orientation` 主轴参数化）；
  - 组织架构：节点本体三带（左 25% 前插 / 中 50% 作为子节点 / 右 25% 后插）> 子缝隙 > 父下 24px 空带。
- **落定动作**：命中源图或其他树图 → 蓝色预置块 + 预连线预览，松手走「序列化 → 删除 → 跨种类投影 → 反序列化插入」（协同安全，一步撤销）；未命中任何图 → 拖出成为一张独立新树。

### 4.4 工具入口与 UI

- 按 `M`（脑图）/ `O`（组织架构）或从图表库「树形图」组进入后，工具坞图表库按钮上方展开类型二级菜单并记忆上次种类；脑图排列方向（左右/上下）作为图级属性置于 ActionBar（一步撤销）。
- `TreeAddButtons` 由 `getTreeAddButtons()` 按种类与方向产出槽位（脑图横向左/右+下、竖向上/下+右；组织架构下+右），只读态完全隐藏。

## 5. 扩展新树种类指南

新增一种树形图（如文件树或放射脑图）无需修改 `TreeMapVm`、`TreeService`、`vmEngine`、`culling` 或公开 API 形状：

1. 在 `WIDGET_REGISTRY`（`family: 'tree'`）与 `WIDGET_RUNTIME` 注册新类型与 schema；
2. 实现纯策略模块（`layout` / `connector` / `nav` / `drop` / `style`）并组装为 `ITreeKind`；
3. 在 `TREE_KINDS` 与 `TREE_KIND_OPTIONS` 中登记即可接入全部编辑、撤销、折叠、拖拽与持久化闭环。
