# BPMN 2.0 核心子集设计

## 1. 功能定位与零新顶层控件架构

BPMN 2.0 核心子集覆盖业务流程建模最常用的**事件、网关、任务、折叠子流程、池与多泳道、顺序流/消息流/关联流**以及**轻量可选校验**。架构上**零新增顶层控件类型**，全部复用既有四大底座并保持旧文档零迁移：

| BPMN 概念                                      | 承载底座                                                | 增量扩展                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 开始 / 中间 / 结束事件；排他 / 并行 / 包容网关 | `SYMBOL`                                                | 新增 6 个 `bpmn-*.svg` 矢量符号，按域分池（`BPMN_SYMBOL_OPTIONS`）                                                       |
| 普通 / 人工 / 服务任务；折叠子流程             | `SHAPE`（`round-rect`）                                 | optional `badge`（`bpmn-user / bpmn-service / bpmn-subprocess`）纯描边角标                                               |
| 单泳道池 / 多泳道池                            | `FRAME`（`headerSide: 'left'` 行泳道 / `'top'` 列泳道） | optional `lanes?: string[]` + `laneRatios?: number[]`：双列/双带表头、可自定义跨度与拖拽分隔线，严守单层 `parentId` 归属 |
| 顺序流 / 消息流 / 关联流                       | `LINE`（`ELBOWED`）                                     | 箭头族第 11 态 `hollow-circle`（空心圆起点 + 8px 尾退让，圆内透底）                                                      |

**明确非目标**：不做 BPMN 执行语义引擎、BPMN XML 导入/导出、完整规范合规校验、边界事件（Boundary Event）宿主边绑定。

## 2. 图元与视觉设计

### 2.1 事件与网关（6 个内置矢量符号）

遵循 `SYMBOL` 内置 SVG 硬护栏（`48×48` 光学包围盒归一化、纯描边 `currentColor`、禁 `polygon/polyline`），创建时自带语义默认着色（可逐实例修改）：

- **事件**：`bpmn-start-event`（细单圆环，绿 `#16a34a`）、`bpmn-intermediate-event`（双同心细圆环，琥珀 `#d97706`）、`bpmn-end-event`（粗单圆环 4.5 描边，红 `#dc2626`）。
- **网关**：`bpmn-gateway-exclusive`（菱形 + `×`）、`bpmn-gateway-parallel`（菱形 + `+`）、`bpmn-gateway-inclusive`（菱形 + 空心圆），默认深琥珀 `#b45309`。
- 选中 BPMN 符号时，ActionBar 种类切换仅展示 6 项 BPMN 符号池，与网络符号工具（13 项）完全隔离。

### 2.2 任务与折叠子流程（`ShapeSchema.badge`）

- 默认创建为 `140 × 72` 白底黑框 `round-rect`（`color: '#ffffff'`、`borderColor: '#1f2937'`、`borderWidth: 1.5`、`autoHeight: true`）。
- 角标绘制独立位于 `shapeBadge.ts`（框小于 `48×36` 时跳过防挤压，纯描边取边框色或自适应文字色）：
  - `bpmn-user`：左上角 `(8, 8)` 14×14 极简人像；
  - `bpmn-service`：左上角 `(8, 8)` 14×14 齿轮（中心圆 + 6 齿短线）；
  - `bpmn-subprocess`：底部居中 `(w/2 - 7, h - 18)` 14×14 圆角框 + `+`。
- 仅当 `shapeType === 'round-rect' && badge !== undefined` 时在 ActionBar 展示「任务标记」popover（含「无」清写 `undefined`），不影响普通流程图矩形。

### 2.3 池与多泳道（`FRAME.lanes`）

单池单容器、单层 `parentId` 归属天然支持精准区分「同池跨泳道」与「跨池」：

- 行泳道（`headerSide === 'left'`）左侧双列水平表头（池表头 `88px` + 泳道表头 `88px`），沿高度分道并绘贯通水平分割线；列泳道（`headerSide === 'top'`）顶部池带 `28px` + 泳道带 `28px`，沿宽度分道并绘竖直分隔线；
- 单击创建默认尺寸：单泳道池 `560 × 220`、双泳道池 `600 × 320`；拖拽创建严格采用指针矩形（预设不写 `width`/`height`，不覆盖拖拽尺寸）；
- 跨度由 optional `laneRatios` 按权重归一化决定，缺省等分；**分隔线可拖拽**（只调相邻两道、每道最小 `48px`、拖拽期零 Yjs 写、松手单事务落库、取消回弹），因此天然支持不等高泳道；
- 双击泳道表头进入 `plain` 编辑（`nodeKey: 'lane:i'`），ActionBar「泳道」支持 `1 / 2 / 3 / 4`（增长无损撑大池/道）以及「追加泳道 (+)」「等分泳道高度/宽度」动作项（详见 [containers-and-frames.md](containers-and-frames.md)）；
- 画布内泳道浮层另提供「+ 追加并行泳道」（不足 8 道）与「+ 并列池」（相邻 `24px` 同结构新池）；池内用连接点 Quick-Add 建步骤时，新节点继承池归属并在越界时同捕获窗撑大池容器。

### 2.4 三类流程连线

| 流型                   | 线型 | 起点箭头        | 终点箭头          | 适用语义                   |
| ---------------------- | ---- | --------------- | ----------------- | -------------------------- |
| 顺序流（`seq-flow`）   | 实线 | `none`          | `solid`           | 同池内步骤流转（含跨泳道） |
| 消息流（`msg-flow`）   | 虚线 | `hollow-circle` | `hollow-triangle` | 跨池通信协作               |
| 关联流（`assoc-flow`） | 虚线 | `none`          | `arrow`           | 注释与辅助关联             |

**落定自动选型（`smartFlow.ts`）**：拉线落定与端点重锚定时按「同池 / 跨池」自动纠正流型——两端 `parentId` 指向不同存活容器且命中 BPMN 资格 → 消息流；同一池内选了消息流 → 顺序流；注释关联永不被改。资格 = 处于 BPMN 流工具（`seq-flow` / `msg-flow`）∨ 任一端是显式 BPMN 图元（`symbol` / `badge` 以 `bpmn-` 开头）∨ 两端分属两个不同的多泳道池。普通容器图、池内顺序流、池外自由连线均零写。

Quick-Add 在 BPMN 图元上生成「白底深框圆角普通任务 + 顺序流」，结束事件不出出边连接点。`bpmnValidate` 的规则 1/2 保留为手动改箭头后的校验兜底。

## 3. 工具编排与可选语义校验

### 3.1 单一工具入口（`CursorMode: 'bpmn'`，快捷键 `B`）

`BpmnService` 是 `'bpmn'` 模式唯一指针注册者；按 `B` 或从图表库「BPMN 2.0」组进入后，图表库按钮上方二级菜单分为四组（15 种图元 + 1 个校验动作，图标两两互异）：

1. **事件与网关（6）**：经 `DragCreateServiceBase` 子类调 `SymbolService.createSymbol`；
2. **任务与池泳道（6）**：普通/人工/服务任务、折叠子流程、单泳道池、双泳道池（池预设按自身引用归属清理，不误杀 UML 包与时序片段）；
3. **流（3）**：链式挂接 `line.drawPolicyProbe`（保留 UML / 时序既有探针，仅拦截 `'bpmn'` 模式，`presetOnly + ELBOWED`）；
4. **校验流程**：触发按需静态校验，零写操作。

### 3.2 纯函数可选校验与面板交互（`bpmnValidate.ts`）

`validateBpmnDiagram(widgets)` 基于只读扁平快照执行四条零副作用规则，不阻断编辑、不自动标红画布：

| 规则 id                    | 触发条件                                                        | 提示文案                       |
| -------------------------- | --------------------------------------------------------------- | ------------------------------ |
| `sequence-flow-cross-pool` | 顺序流两端元素均在池内且 `start.parentId !== end.parentId`      | 跨池连线应使用消息流（虚线）   |
| `message-flow-same-pool`   | 消息流两端元素在同一池内（`parentId` 相同且非空）               | 同池连线应使用顺序流（实线）   |
| `missing-start-or-end`     | 存在 BPMN 任务（带 `bpmn-*` badge）或网关，但缺少开始或结束事件 | 流程缺少开始或结束事件         |
| `gateway-branch-count`     | 网关节点入边 `<= 1` 且出边 `<= 1`                               | 网关应有至少两条分支或汇聚连线 |

交互流程：

- 点击菜单「校验流程」→ `BpmnService.runValidation()` 将 `{ issues, checkedAt }` 经 `defaultToolOptions['bpmn'].validation` 推给 React；
- `BpmnValidationPanel`（位于 `Board`，带 `data-spinth-ui` 作用域，窄窗由 `max-w` 钳制）：
  - 0 条告警：展示 `role="status"` 轻提示「BPMN 校验通过（0 条提示）」；
  - `>= 1` 条告警：展示紧凑列表，含 `widgetIds` 的条目渲染为可点击按钮（点击即选中对应画布元素定位），全局提示（如缺少起止事件）渲染为静态文本；
- 按 `Esc`、点击关闭、画布产生任意写入或离开 BPMN 工具时自动清空面板。

## 4. 跨系统闭环与视觉样本

全部增量字段（`badge`、`lanes`、`hollow-circle`、`bpmn-*` 符号）均走既有 Yjs 事务、只读门禁、剪贴板、`.spinth.zip`（零新增资产）与 PNG 导出闭环。真实订单审批样本 `bpmn-sample`（2 池 3 泳道、10 节点、8 顺序流、2 消息流，校验 0 告警）纳入 E2E 与 darwin / linux 双平台视觉基线。
