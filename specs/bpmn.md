# BPMN 2.0 核心子集（4.7）技术方案

> 对应 `docs/13-roadmap.md` 阶段 4.7「BPMN」，也是阶段 4「常见图能力」七类图的收官项。
>
> 状态：**四批全部落地，4.7 收官**。实施偏差与实测记录见 §10；验收清单见 §8。
>
> 依据：`docs/04-widget-system.md`、`docs/08-line.md`、`docs/12-ui-layer.md`、
> `docs/13-roadmap.md`、`docs/17-editing-service.md`；
> 先例：`specs/symbol-widget.md`、`specs/container-frame.md`、`specs/sequence-diagram.md`、
> `specs/uml-er.md`。

---

## 0. 摘要

### 0.1 一句话

**零新增顶层控件类型**，全部建立在已落地的 4.3 `SYMBOL`、4.4 `FRAME`、4.6 箭头族与既有
`SHAPE` 四大底座之上：

1. `SYMBOL` 新增 6 个 BPMN 矢量符号（开始 / 中间 / 结束事件 + 排他 / 并行 / 包容网关），
   按域分池不膨胀网络符号菜单；
2. `SHAPE` 新增 optional `badge`（`bpmn-user / bpmn-service / bpmn-subprocess`）承载任务类型与
   折叠子流程标记，复用圆角矩形框内文字、撑高与锚点；
3. `FRAME`（`headerSide: 'left'`）新增 optional `lanes?: string[]` 表达一池多泳道，**严守单层
   `parentId` 归属不引入嵌套容器**，同时天然区分「同池」与「跨池」语义；
4. `LINE` 箭头族补第 11 态 `hollow-circle`（起点空心圆），完整表达 BPMN 2.0 顺序流 /
   消息流 / 关联；
5. 工具坞新增单一入口 **「BPMN (B)」**（`CursorMode: 'bpmn'`），附 4 条纯函数语义校验规则。

旧文档零迁移，既有流程图 / 网络图 / 容器 / 时序图 / UML / ER 行为零回归。

### 0.2 关键决策（待拍板清单）

| 编号 | 分叉                       | 推荐方案                                                                                                                                                                                                                                  | 备选方案（不推荐及理由）                                                                                                                                     |
| ---- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1   | 事件与网关承载             | 复用 4.3 `SYMBOL` 控件，新增 6 个 `bpmn-*.svg` 资产；菜单与 ActionBar 按域分池（网络 13 / BPMN 6）                                                                                                                                        | 新建 `BPMN_EVENT` / `BPMN_GATEWAY` 控件：完全重复 `SYMBOL` 的两段几何、图形区锚点、着色与外置标签                                                            |
| D2   | 任务与子流程承载           | 复用 `SHAPE`（`round-rect`）+ optional `badge: 'bpmn-user' \| 'bpmn-service' \| 'bpmn-subprocess'`；绘制独立抽 `shapeBadge.ts`                                                                                                            | ① 塞进 `SYMBOL`：符号控件无框内多行文字与撑高；② 新建 `BPMN_TASK` 控件：95% 重复 `SHAPE`                                                                     |
| D3   | 池与多泳道承载             | 复用 4.4 `FRAME`（`headerSide: 'left'`）+ optional `lanes?: string[]`（单池单容器、单层 `parentId` 归属、左侧双列池/泳道表头与等分分隔线）                                                                                                | ① 嵌套容器（池套泳道）：违背单层归属铁律，把 culling / 导出 / 剪贴板 / undo 拖入递归；② 独立拼接多个 `FRAME`：拖池不能整池带走，且无法判定同池跨泳道 vs 跨池 |
| D4   | 消息流起点符号             | `LineArrowSchema` 新增第 11 态 `hollow-circle`（消息流 = 虚线 + 起点 `hollow-circle` + 终点 `hollow-triangle`）                                                                                                                           | 仅用虚线 + 开箭头：略偏离 BPMN 2.0 视觉识别度；补 1 个空心圆仅 ~20 行几何且可跨图复用                                                                        |
| D5   | 边界事件（Boundary Event） | **MVP 不做**贴边绑定语义（用户可用普通中间事件手放任务边近似）；列二期                                                                                                                                                                    | 做宿主边绑定跟随：需新一套类似激活条的级联绑定机制，超出核心子集收益比                                                                                       |
| D6   | 工具入口与快捷键           | 工具坞单入口「BPMN (B)」，单一 `CursorMode: 'bpmn'`，三组二级菜单（事件与网关 / 任务与池泳道 / 流）；快捷键 `b`（当前空闲）                                                                                                               | 拆多个工具坞入口：工具坞已有 13 钮，单入口复合工具是树/时序/UML 统一范式                                                                                     |
| D7   | 可选校验的呈现方式         | 落地纯函数 `validateBpmnDiagram`（4 条规则：跨池顺序流 / 同池消息流 / 起止事件 / 网关分支）+ 工具坞 BPMN 菜单末尾增「校验」轻量按钮，触发后弹出可关闭的紧凑提示列表（点击条目选中定位对应元素），零阻塞编辑、不新增 `BoardPublicApi` 成员 | ① 仅做纯函数无 UI 入口：用户不可达；② 实时在画布标红：强侵入渲染层且干扰草稿期                                                                               |
| D8   | 执行语义 / BPMN XML        | **不做**（明确遵循 `docs/13 §4.7` 边界）；样本进 E2E 夹具与双平台视觉基线                                                                                                                                                                 | —                                                                                                                                                            |

### 0.3 不做什么（明确边界）

- 不做 BPMN 2.0 执行语义引擎、BPMN 2.0 XML 导入 / 导出、完整规范合规校验。
- 不做边界事件（Boundary Event）宿主边绑定、数据对象 / 数据存储专用连线规则、事件子流程 / 展开式子流程嵌套容器。
- 不做泳道不等高拖拽调整（v1 按 `lanes.length` 等分，SWIMLANE 高级车道交互仍归二期 `specs/swimlane.md`）。
- 不做 SVG 导出（仍列 backlog，本阶段只做 PNG 导出）。
- 不新增 `BoardPublicApi` 成员（`CursorMode` 增 `'bpmn'` 属类型面 additive，同 4.5 `'sequence'` / 4.6 `'uml'` 先例）。
- 不改 `dataEngine` / `vmEngine` / `culling` / 空间索引 / 导出 / 项目文件管线。

---

## 1. 现状审计（函数级核对）

### 1.1 能力地图与缺口表

| #   | 能力                   | 现状基线（已核实）                                                                                    | 4.7 需要                                                                                  | 缺口 |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---- |
| A   | 事件 / 网关符号        | `SYMBOL` 已有 13 个网络/存储/文档 SVG（`build-symbol-glyphs.mjs` 内联生成 + 光学包围盒护栏）          | 补 6 个 BPMN 事件/网关 SVG；菜单与 ActionBar 按域分池                                     | G-01 |
| B   | 任务 / 子流程          | `SHAPE` 已有 `round-rect` + 框内富文本 + `autoHeight` + 白底黑框；`shapeVm.ts` 356 行（超 350 预警）  | 增 optional `badge`（人工/服务/子流程角标），独立 `shapeBadge.ts` 绘制                    | G-02 |
| C   | 池与多泳道             | `FRAME` 已支持 `headerSide: 'left'` 行泳道表头、单层 `parentId` 归属、移动带子、删容器连子删          | 增 optional `lanes?: string[]` 表达一池多泳道、双列头渲染与泳道名编辑                     | G-03 |
| D   | 顺序流 / 消息流 / 关联 | `LineArrowSchema` 已有 10 态（含 `solid`、`hollow-triangle`、`arrow`），`dashed` 虚线已现成           | 补第 11 态 `hollow-circle`（空心圆起点 + 尾退让），凑齐标准消息流                         | G-04 |
| E   | 工具入口与快捷键       | 工具坞 13 钮（390px 支持内部横滚）；`shortcuts.ts` 中 **`b` 空闲**；`toolbarCompositeTools.ts` 169 行 | 增单入口 `'bpmn'`（快捷键 `b`）与三组二级菜单；`FrameService.createPreset` 按引用归属清理 | G-05 |
| F   | 可选语义校验           | 无                                                                                                    | 纯函数 `validateBpmnDiagram`（4 条规则）+ 轻量按需触发展示                                | G-06 |
| G   | 持久化 / 只读 / 导出   | 全部走既有 Yjs / IndexedDB / `.spinth.zip` / 只读态 / Pixi 导出管线                                   | 零管线改动，补全链路与往返 E2E                                                            | —    |

### 1.2 关键代码事实与约束核对

1. **符号资产硬护栏（`scripts/build-symbol-glyphs.mjs` + `symbolGlyphs.test.ts`）**：
   - `viewBox="0 0 48 48"`，元素白名单 `g/path/circle/rect/line`（**严禁 `polygon` / `polyline`**，因 PIXI 8 `GraphicsContext.svg` 对 `points` 解析有缺陷）；
   - `fill` / `stroke` 仅允许 `none` 或 `currentColor`（生成期归一为 `#ffffff` 供 PIXI 乘法 `tint`）；
   - **光学包围盒归一化**：含描边后 `minX ≥ 1.9, maxX ≤ 46.1`、`maxY ∈ [45, 46.5]`（底边贴齐防图标与标签间出现大空隙）、`maxSide ≥ 40`、水平中心 ∈ `[22.5, 25.5]`；
   - `symbolGlyphs.test.ts` 当前锁死 `SYMBOL_OPTIONS.length === 13`，分池后改为锁定 `ALL_SYMBOL_OPTIONS`（网络 13 + BPMN 6 = 19）与 `SYMBOL_KINDS` 双向 1:1 覆盖，同时保持「符号工具 (N)」面板仍只显示 13 个网络/存储/文档符号。
2. **`shapeVm.ts` 行数红线**：当前 356 行，超过 350 预警线。任务角标绘制必须放进独立纯模块 `packages/core/src/widgets/shape/shapeBadge.ts`，`shapeVm.ts` 仅增加极少接线行（严守 < 400 行，最好顺手保持 ≤ 365 行）。
3. **`FrameService.createPreset` 多服务共存**：4.6 终审已将 `SequenceService` 与 `UmlService` 统一为**按自身预设引用归属清理**。`BpmnService` 必须严格沿用同款归属清理纪律，确保三者切换互不误杀。
4. **`as unknown as` 棘轮**：当前 `85 / 85`（零余量），4.7 全程不得新增 `as unknown as`。
5. **首屏包体预算**：当前 478,074 / 481,280 B（余量 3,206 B）；按 `docs/16 §7` 功能增量口径，如合理增量超限则向上取整至 5 KiB 更新并记录。

---

## 2. 底座扩展设计（批次 1）

### 2.1 BPMN 矢量符号（6 个 SVG 资产）

存放在 `packages/core/src/widgets/symbol/assets/`，执行 `pnpm symbols:build` 内联到 `symbolGlyphs.generated.ts`：

| 资产 id                   | 图形设计（`48×48`，底贴 `maxY ≈ 45.5`，中心 `x = 24`）                                 | 语义            | 创建建议默认色（`color`） |
| ------------------------- | -------------------------------------------------------------------------------------- | --------------- | ------------------------- |
| `bpmn-start-event`        | 细单圆环（`cx=24 cy=24 r=20.5 stroke-width=2.2`）                                      | 开始事件        | `#16a34a`（绿）           |
| `bpmn-intermediate-event` | 双同心细圆环（外 `r=20.5`、内 `r=16.5`，`stroke-width=2`）                             | 中间事件        | `#d97706`（琥珀）         |
| `bpmn-end-event`          | 粗单圆环（`cx=24 cy=24 r=19.5 stroke-width=4.5`）                                      | 结束事件        | `#dc2626`（红）           |
| `bpmn-gateway-exclusive`  | 菱形外框（`path` `M24 3.5 L44.5 24 L24 44.5 L3.5 24 Z`，`stroke-width=2.2`）+ 居中 `×` | 排他网关（XOR） | `#b45309`（深琥珀）       |
| `bpmn-gateway-parallel`   | 菱形外框 + 居中 `+`                                                                    | 并行网关（AND） | `#b45309`                 |
| `bpmn-gateway-inclusive`  | 菱形外框 + 居中空心圆（`r=7`）                                                         | 包容网关（OR）  | `#b45309`                 |

> 菱形顶点取 3.5 / 44.5：PIXI 描边光学包围盒按 45° 斜接外扩 1.556，3 / 45 会到
> 46.556 超 `maxY ≤ 46.5`；3.5 / 44.5 实测 1.944…46.056 全过。

- 分池导出（`packages/core/src/widgets/symbol/symbolService.ts`）：
  - 既有 `SYMBOL_OPTIONS`（13 项，网络/存储/文档）保持不变；
  - 新增 `BPMN_SYMBOL_OPTIONS`（6 项）与 `isBpmnSymbolKind(id)`；
  - `boardActionBar.ts` 选中 `SYMBOL` 时：若 `isBpmnSymbolKind(data.symbol)`，种类 popover 展示 `BPMN_SYMBOL_OPTIONS`，否则展示 `SYMBOL_OPTIONS`；
  - `SymbolService` 增 `createSymbol(rect, kind, preset?)` 供 `BpmnService` 复用创建（支持传入默认 `color` 与 `label`）。

### 2.2 任务与子流程角标（`ShapeSchema.badge`）

- 类型契约（`packages/core/src/types/widgets/shape.ts`）：
  ```ts
  export const ShapeBadgeSchema = z.enum(['bpmn-user', 'bpmn-service', 'bpmn-subprocess']);
  export type ShapeBadge = z.infer<typeof ShapeBadgeSchema>;
  // ShapeSchema 内新增：
  badge: ShapeBadgeSchema.optional(),
  ```
- 渲染模块（`packages/core/src/widgets/shape/shapeBadge.ts`）：
  - 纯函数 `drawShapeBadge(g: Graphics, badge: ShapeBadge, width: number, height: number, color: number): void`；
  - 当框尺寸过小（`width < 48 || height < 36`）时跳过绘制避免挤压；
  - `bpmn-user`：左上角 `(8, 8)` 起 `14×14` 区域画极简人像（头圆 + 弧肩，只描边）；
  - `bpmn-service`：左上角 `(8, 8)` 起 `14×14` 区域画齿轮（中心圆 + 外圈 6 齿短线，只描边）；
  - `bpmn-subprocess`：底部居中 `(width / 2 - 7, height - 18)` 画 `14×14` 圆角小方框 + 居中 `+` 号（只描边）；
  - 颜色单源取自 `resolveShapeStyle(next).stroke`（若无边框则回退 `defaultTextColorForFill(next.fill, next.color)`），浅色/暗色/深填充均保证对比度；
  - `ShapeVm` 在 `render()` 快速路径 diff 中补 `prev.badge === next.badge`，绘制完图形本体后调 `drawShapeBadge`。
- ActionBar 集成：
  - 普通流程图矩形（`data.badge === undefined`）**不显示**「任务标记」项，保持普通 `SHAPE` ActionBar 零变化；
  - 当 `data.shapeType === 'round-rect' && data.badge !== undefined` 时，ActionBar 展示「任务标记」popover（`none` 清除写 `undefined` / `bpmn-user` 人工 / `bpmn-service` 服务 / `bpmn-subprocess` 子流程）。

### 2.3 空心圆箭头（`LineArrowSchema` 第 11 态）

- `packages/core/src/types/widgets/line.ts`：`LineArrowSchema` 新增 `'hollow-circle'`。
- `packages/core/src/widgets/line/route/lineArrowGeom.ts`：
  - `HOLLOW_CIRCLE_RADIUS = 4`，圆心在 `p(HOLLOW_CIRCLE_RADIUS)`（前缘紧贴 `tip`），只 `stroke` 不 `fill`；
  - `arrowTailInset('hollow-circle') = HOLLOW_CIRCLE_RADIUS * 2`（`8px`，线身停在圆后缘，圆内真正透明不穿线）；
- `actionBarOptions.ts` 的 `ARROW_BAR_OPTIONS` 增第 11 项 `{ id: 'hollow-circle', label: '空心圆', icon: 'arrow-hollow-circle' }`；
- `packages/react/src/components/icons/` 补 `arrow-hollow-circle` 自绘 SVG 图标并更新 `iconRegistry.render.test.tsx`（122 → 129；含 6 个符号图标）。

---

## 3. 容器底座扩展：`FRAME` 多泳道（批次 2）

### 3.1 类型契约（`packages/core/src/types/widgets/frame.ts`）

```ts
/** 子泳道标题列表（specs/bpmn.md §3，optional 无 default，旧文档零迁移）：
 *  仅在 headerSide === 'left' 且长度 ≥ 2 时生效——在左侧池标题带右侧增绘次级泳道
 *  表头带与等分水平分隔线；容器仍是单层 parentId 归属，不引入嵌套 */
lanes: z.array(z.string().max(64)).max(8).optional(),
```

### 3.2 纯几何与命中（`packages/core/src/widgets/frame/frameGeometry.ts`）

- 常量（沿用 `headerSide: 'left'` 既有水平表头风格，不旋转文字，与 `PlainTextKernel` 编辑框逐像素对齐）：
  - 单泳道（无 `lanes` 或 `lanes.length < 2`）：保持既有 `FRAME_HEADER_LEFT = 112` 不变（旧容器与 `container-sample` 逐像素零变化）；
  - 多泳道（`headerSide === 'left'` 且 `lanes.length >= 2`）：池表头列宽 `FRAME_POOL_HEADER_WIDTH = 88`，次级泳道表头列宽 `FRAME_LANE_HEADER_WIDTH = 88`（两列合计 176px，每列可完整容纳 4–5 个汉字并支持省略号截断）。
- 纯函数 `frameLaneLayout(width, height, headerSide, lanes)`:
  - 当 `headerSide !== 'left'` 或 `!lanes || lanes.length < 2` 时返回 `null`（既有单层容器行为 100% 不变）；
  - 否则返回：
    - `poolHeaderRect`：`{ x: 0, y: 0, width: Math.min(FRAME_POOL_HEADER_WIDTH, width), height }`
    - `laneHeaderX`：`poolHeaderRect.width`，宽 `Math.min(FRAME_LANE_HEADER_WIDTH, Math.max(0, width - laneHeaderX))`
    - `laneRects`：按 `lanes.length` 等分 `height`，每条泳道的 `{ index, title, headerRect, titleRect, bodyRect }`
    - `dividerYs`：相邻泳道间的 `lanes.length - 1` 条水平分割线 y 坐标（从 `laneHeaderX` 贯通至 `width`）。
- 命中扩展（`frameHitTest`）：
  - 有多泳道时，命中区 = 池标题带 ∪ **泳道表头带** ∪ 边框环；泳道内部空白仍不拦截指针（拖入/点选子元素丝滑无阻）。
  - 新增 `hitFrameLaneHeader(localPt, width, height, headerSide, lanes): number | null`，返回命中的泳道索引 `0..lanes.length-1`。

### 3.3 渲染、编辑与 ActionBar

- **渲染（`FrameVm`）**：
  - 池标题带右侧画竖直分隔线（`x = laneHeaderX`）与泳道表头右侧竖直分隔线（`x = laneHeaderX + laneHeaderW`），再画 `dividerYs` 水平泳道线（从 `laneHeaderX` 到 `width`）；
  - 池标题与各泳道标题均水平左对齐、垂直居中（与 `headerSide: 'left'` 既有方向完全一致），颜色遵循同一双态对比度护栏；
  - 处于泳道标题编辑态时仅隐藏该道画布文字（`setEditingLane(index: number | null)`），不重影。
- **双击编辑（`FrameTitleEditor` / `FrameService`）**：
  - 双击 `FRAME` 时：先判 `hitFrameLaneHeader(localPt)` → 命中某泳道表头则进 `plain` 编辑该道名称（`nodeKey: 'lane:${i}'`，`Enter` 提交、`Esc` 丢弃、`getRect()` 加世界坐标 `d.x / d.y`）；未命中泳道表头则走既有池标题编辑。
- **ActionBar（`frameActionBar.ts` + `styleCommands.ts`）**：
  - 当 `headerSide === 'left'` 时展示「泳道」popover（选项 `1 / 2 / 3 / 4`，`text` 短标识）：
    - 选 `1`：将 `lanes` 置 `undefined`（退回普通单泳道池）；
    - 选 `2 / 3 / 4`：保留已有泳道名，多出部分补 `'泳道 N'`，缩减时截断；单步撤销。
  - 当 `headerSide === 'top'`（普通分组框 / UML 包 / 时序片段）时**不显示**「泳道」项，保持现有容器 UI 零变化。

---

## 4. 工具集成与可选语义校验（批次 3）

### 4.1 单一工具模式 `'bpmn'`（`packages/core/src/widgets/bpmn/`）

严格参照 4.6 `UmlService` 先例（各文件 < 300 行）：

- `CursorMode` 新增 `'bpmn'`；快捷键 `B`（`shortcuts.ts`：`{ id: 'tool.bpmn', keys: 'b', description: 'BPMN 工具' }`）。
- `bpmnOptions.ts` 三组菜单单源常量（由 `@spinth/core` 导出）：
  1. **`BPMN_EVENT_GATEWAY_OPTIONS`**（6 项，均为独立图标，两两互异）：
     - `start-event`（开始事件）、`intermediate-event`（中间事件）、`end-event`（结束事件）
     - `gw-exclusive`（排他网关 ×）、`gw-parallel`（并行网关 +）、`gw-inclusive`（包容网关 ○）
  2. **`BPMN_ACTIVITY_POOL_OPTIONS`**（6 项）：
     - `task`（任务：白底黑框 `round-rect`）、`user-task`（人工任务：`badge: 'bpmn-user'`）、`service-task`（服务任务：`badge: 'bpmn-service'`）、`subprocess`（子流程：`badge: 'bpmn-subprocess'`）
     - `pool`（单泳道池：`FRAME` 预设 `{ title: '池', headerSide: 'left', fill: 'solid', color: '#ffffff', borderColor: '#64748b' }`）
     - `pool-lanes`（双泳道池：`FRAME` 预设 `{ title: '池', headerSide: 'left', lanes: ['泳道 1', '泳道 2'], fill: 'solid', color: '#ffffff', borderColor: '#64748b' }`）
  3. **`BPMN_FLOW_OPTIONS`**（3 项，均转发 `LineService`，`presetOnly: true`，`ELBOWED`）：
     - `seq-flow`（顺序流：实线 + `endArrow: 'solid'`，icon `arrow-solid`）
     - `msg-flow`（消息流：虚线 + `startArrow: 'hollow-circle'` + `endArrow: 'hollow-triangle'`，icon `arrow-dashed-hollow-triangle`）
     - `assoc-flow`（关联：虚线 + `endArrow: 'arrow'`，icon `arrow-dashed-open`）
- **`BpmnService`**：
  - 唯一注册 `'bpmn'` 模式全局指针监听，按 `kind$` 转发：
    - 6 种事件/网关 → 自有 `DragCreateServiceBase` 子类调用 `symbolService.createSymbol`（含默认着色与单击容差、网格吸附）；
    - 4 种任务/子流程 → 自有 `DragCreateServiceBase` 子类创建 `SHAPE`（默认 `140 × 72`，白底 `#ffffff` + 边框 `#1f2937` + `borderWidth: 1.5` + 对应 `badge` + `autoHeight: true`）；
    - 2 种池 → 转发 `FrameService` + 注入对应 `createPreset`，并**按自身预设引用归属清理**（`ownedFramePreset`），绝不误杀 `SequenceService` / `UmlService`；
    - 3 种流 → 串联 `line.drawPolicyProbe`（同 `UmlService` 链式 `prevProbe` 模式，只拦截 `cursorMode === 'bpmn'`）。
  - 装配接入 `boardAssemblyTools.ts`、`boardHost.ts`、`boardPublicApi.ts`（`BoardInternalMember`）、`boardTeardown.ts`（末尾追加）。
- **工具坞 UI**：
  - `toolbarCompositeTools.ts` 新增 `bpmnDef`（第 14 钮「BPMN (B)」，`icon: 'bpmn'`），`Toolbar.tsx` 接入；
  - 核验 390px 移动端横滚与 `mobile.spec.ts` / `a11yLayout.spec.ts` / `toolbarMenu.spec.ts` 零回归。

### 4.2 可选语义校验（`packages/core/src/widgets/bpmn/bpmnValidate.ts`）

纯函数 `validateBpmnDiagram(widgets: readonly IBpmnWidgetSnapshot[]): IBpmnValidationIssue[]`（零写操作、零副作用，不阻塞编辑；快照为扁平 `{ id, type, parentId, shapeType, badge, symbol, dashed, startArrow, endArrow, startNodeId, endNodeId }`）：

| 规则 id                    | 触发条件                                                                                                     | 提示信息                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| `sequence-flow-cross-pool` | 顺序流（`!dashed && endArrow === 'solid'`）两端锚定元素都在池内，且 `start.parentId !== end.parentId`        | 跨池连线应使用消息流（虚线）   |
| `message-flow-same-pool`   | 消息流（`dashed && startArrow === 'hollow-circle'`）两端锚定元素在同一个池内（`parentId` 相同且非空）        | 同池连线应使用顺序流（实线）   |
| `missing-start-or-end`     | 存在 BPMN 任务（带 `bpmn-*` badge）或网关（`bpmn-gateway-*`），但缺少 `bpmn-start-event` 或 `bpmn-end-event` | 流程缺少开始或结束事件         |
| `gateway-branch-count`     | `bpmn-gateway-*` 节点的相连入边数 ≤ 1 且出边数 ≤ 1                                                           | 网关应有至少两条分支或汇聚连线 |

- **UI 轻量入口（按 D7 拍板）**：
  - BPMN 二级菜单第 4 组 `BPMN_VALIDATE_OPTIONS` 的「校验流程」动作项 → `setDefaultToolOption('bpmn', 'action', 'validate')` → `BpmnService.runValidation()`；
  - `runValidation` 只读快照跑 `validateBpmnDiagram`，把 `{ issues, checkedAt }` JSON 经 `defaultToolOptions['bpmn'].validation` 推送；画布写入或离开 `bpmn` 模式推空串清面板；
  - `BpmnValidationPanel`（Board 上）0 条显示 role=status 的「BPMN 校验通过（0 条提示）」轻提示条；≥1 条显示紧凑可关闭列表，点击条目经 `focus` 动作选中对应 `widgetIds` 定位，Esc 或关闭按钮清空；面板 `data-spinth-ui` 且 390px 视口内。
  - 若拍板时希望简化为仅 core 纯函数 + 单测（不加 UI 浮层），则只保留 `validateBpmnDiagram` 导出，UI 入口留二期。

---

## 5. 公共面、存储、只读与跨系统集成检查

| 子系统                 | 影响与要求                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BoardPublicApi`       | 零新增成员；`CursorMode` 增 `'bpmn'`（类型面 additive）；`BPMN_*_OPTIONS` 与 `validateBpmnDiagram` 由 `@spinth/core` 导出                             |
| 只读态（docs/21 §4）   | `'bpmn'` 工具在只读下禁用并钳制回 `'cursor'`；双击泳道表头、任务或符号标签不进编辑；ActionBar 隐藏                                                    |
| 剪贴板 & 撤销          | 新增字段（`ShapeSchema.badge`、`FrameSchema.lanes`、`LineArrow` 新枚举、`SYMBOL` 新 id）全走通用序列化与 `engine.transact`，一步撤销/复制粘贴自动闭环 |
| 项目文件 `.spinth.zip` | 零新资产类型（BPMN 符号全部内联）；往返测试须验证 `lanes`、`badge`、`hollow-circle`、`bpmn-*` 符号与 `parentId` 逐值保真                              |
| 导出 PNG               | 全部走 Pixi 场景图，泳道双列头、任务角标、空心圆消息流、事件/网关着色均应正确出图                                                                     |
| 文件规模与棘轮         | 新增文件全部 < 300 行；`shapeVm.ts` 与 `frameVm.ts` 保持 < 400 行；`as unknown as` 严守 ≤ 85                                                          |

---

## 6. 真实样本与视觉基线

按 `docs/13-roadmap.md` §4.7 完成标志，构建真实样本 **`bpmn-sample`（订单审批：2 池 3 泳道）**，进 E2E 夹具与 darwin / linux 双平台视觉基线：

- **池 1「客户」**（单泳道 `FRAME`，`headerSide: 'left'`）：
  - `bpmn-start-event`「提交订单」→ 人工任务「填写订单」→（消息流发往销售「审核订单」）
  - `bpmn-intermediate-event`「等待通知」→ `bpmn-end-event`「完成」
- **池 2「订单中心」**（双泳道 `FRAME`，`headerSide: 'left'`，`lanes: ['销售', '财务']`）：
  - 泳道 1「销售」：人工任务「审核订单」→ `bpmn-gateway-exclusive`「通过?」
    - 条件分支「是」→ 跨泳道顺序流连入泳道 2「财务」
    - 条件分支「否」→ 结束事件「已驳回」（并有消息流通知客户）
  - 泳道 2「财务」：服务任务「扣款开票」→ 折叠子流程「发货履约」→ `bpmn-end-event`「归档」（并有消息流连到客户「等待通知」）
- 样本在 `validateBpmnDiagram` 下必须返回 **0 条告警**。

---

## 7. 分批实施路线

每批独立提交、独立跑 `pnpm verify:log` + 相关 E2E，可单独回退：

| 批次       | 主题                                 | 主要交付                                                                                                                                                       | 验收重点                                                                                        |
| ---------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **批次 1** | 符号 + 任务角标 + 空心圆箭头         | 6 个 `bpmn-*.svg` + `symbols:build` + 分池；`ShapeSchema.badge` + `shapeBadge.ts`；`LineArrowSchema` 增 `hollow-circle` + 图标                                 | `symbolGlyphs.test`（含光学包围盒）、`shapeBadge` 单测、`lineArrowGeom` 单测、`docs/04/08` 同步 |
| **批次 2** | `FRAME` 多泳道扩展                   | `FrameSchema.lanes`、`frameLaneLayout` / `hitFrameLaneHeader`、`FrameVm` 双列头与分割线、双击泳道名 plain 编辑、ActionBar 泳道数切换                           | `frameGeometry` / `frameService` 单测、`container.spec.ts` 多泳道用例、`docs/04` 同步           |
| **批次 3** | `BpmnService` + 工具坞入口 + 校验    | `'bpmn'` 模式 + 快捷键 `B` + 三组菜单 + `BpmnService`（归属清预设）+ `Toolbar` 第 14 钮 + `bpmnValidate.ts`（+ 轻量校验展示）                                  | `bpmnService` / `bpmnValidate` 单测、`toolbarMenu` / `mobile` / `a11yLayout` 零回归             |
| **批次 4** | 订单审批样本 + 双平台视觉基线 + 收尾 | `bpmn.spec.ts` 全链路 E2E（工具创建、跨池/同池移动撤销、只读、`.spinth.zip` 往返、PNG 导出、校验正负用例）、`bpmn-sample` 双平台视觉基线、`docs/12/13/16` 同步 | 全量 `pnpm verify:log` + 全量 E2E + 双平台 `--stability`                                        |

---

## 8. 验收清单

- [x] **B-1 BPMN 符号族**：6 个事件/网关 SVG 通过生成期白名单与光学包围盒护栏；网络符号菜单保持 13 项不被污染；ActionBar 按域切种类。
- [x] **B-2 任务与子流程角标**：普通任务、人工任务、服务任务、折叠子流程渲染清晰（浅/暗主题可读），`autoHeight` 与文字居中不撞角标；普通流程图矩形 ActionBar 零变化。
- [x] **B-3 空心圆消息流**：`hollow-circle` 起点圆内真正透明不穿线，与 `hollow-triangle` + 虚线组成标准 BPMN 消息流。
- [x] **B-4 池与多泳道**：单泳道池与双泳道池双列头对齐；双击泳道表头改名；ActionBar 切换 1–4 泳道可撤销；拖池带动全部泳道内元素；删池连子删且一步撤销恢复；普通 `headerSide: 'top'` 容器零变化。
- [x] **B-5 工具坞与预设隔离**：`B` 激活 `'bpmn'`，三组菜单全部图标/文字互异无重复；切换 `bpmn` / `uml` / `sequence` / `frame` 时 `FrameService.createPreset` 互不误杀；390px 移动端横滚正常无溢出。
- [x] **B-6 可选校验**：4 条规则正/负用例全过；订单审批样本 0 告警；人为将跨池线改顺序流或删结束事件可检出对应告警。
- [x] **B-7 平台闭环**：撤销/重做、复制粘贴、只读禁用、刷新恢复、`.spinth.zip` 项目文件往返逐值保真、PNG 导出。
- [x] **B-8 视觉基线**：`bpmn-sample` darwin / linux 双平台基线入库，`--stability` 双跑全等。

---

## 9. 手工验证步骤（不写入 docs）

1. 按 `B` 选「双泳道池」拖出池 2，双击池标题改为「订单中心」，分别双击左侧两道泳道表头改为「销售」「财务」；
2. 选「单泳道池」在上方拖出池 1「客户」；
3. 在两池内点出开始/中间/结束事件、排他网关、人工任务、服务任务与子流程，双击编辑各任务名称与事件/网关标签；
4. 用「顺序流」连接同池及跨泳道元素，用「消息流」连接两池之间元素，核对消息流起点空心圆透底、终点空心三角透底；
5. 拖动「订单中心」整个池，确认「销售」「财务」两道内的所有任务/网关/事件一起跟随移动，连线自动重路由；按 `Cmd/Ctrl+Z` 一步撤销；
6. 触发 BPMN 校验确认 0 告警；将一条跨池消息流改成实线顺序流后再校验，确认检出跨池顺序流提示；
7. 切暗色主题核对对比度；导出 PNG 核对清晰度；导出 `.spinth.zip` 并重新导入验证所有泳道、角标、空心圆与归属关系无损。

---

## 10. 实施记录（实施阶段回写）

> 本节在批次 1–4 实施时逐批补充提交哈希、偏差说明与实测门禁结果。

### 批次 1（BPMN 符号 + 任务角标 + 空心圆箭头）

- 提交：`bc70fa4`（specs/bpmn.md 定稿）、`904fe06`（docs/04、docs/08 规格同步）、
  `bb47584`（6 个符号 + 分池）、`c87df1f`（任务角标）、`391dc5a`（空心圆箭头）、
  `385b895`（定向 E2E）、`e5d2ea5`（字色解析收口到 shapeStyle，re-export 保旧路径）。
- 光学包围盒实测（PIXI `GraphicsContext().svg()` 含描边）：开始 2.40…45.60；
  中间 2.50…45.50；结束 2.25…45.75；网关（3.5 / 44.5）1.944…46.056。原定
  3 / 45 会到 46.556 超 `maxY ≤ 46.5`，已按实测定稿并同步 §2.1。
- 分池：`SYMBOL_OPTIONS` 仍 13 项（符号工具坞不污染）、`BPMN_SYMBOL_OPTIONS`
  6 项；`createSymbol` 覆盖 preset label / color 与省略 color 不落键；ActionBar
  按 `isBpmnSymbolKind` 切池（未知 bpmn-* 走 BPMN 池）。
- 角标：`shapeBadge.ts` 119 行；`shapeVm` 快速路径补 `badge` 键 + 无边框角标
  主题版本守卫；ActionBar 仅 `round-rect + badge !== undefined` 展示「任务标记」
  （无 / 人工 / 服务 / 折叠，短文本无重复图标）；`badge:'none'` 转写
  `badge: undefined`。
- 空心圆：第 11 态，R4 圆心距 tip 4、尾退让 8；箭头面板 11 项在 390px 下按
  366px 单行收纳（11×28 + 10×4 + 16 + 2 边框 < 374），E2E 断言面板在视口内且
  `scrollWidth === clientWidth`。
- 验证：`pnpm verify:log` 全绿 86.56s；core 1890 → **1913 tests**（+23：
  符号服务 4 + 角标 12 + 符号覆盖 1 + ActionBar 1 + 线箭头 1 + 线 schema 2 +
  shapeVm 2）；react 99 tests（icon golden 122 → 129）；定向 E2E
  `symbol.spec` S-1…S-10 + `lineStyle.spec` 11/11 共 21/21；
  `visual.spec` 13/13。
- 体积：首屏 gzip 472,007 → **473,484**（+1,477 B），预算 476,160 B 不变。
- 行数 / 棘轮：`shapeVm` **359**（<400 且 <365）、`shapeStyle` 62、
  `shapeBadge` 119（<120）、`symbolService` 118、`boardActionBar` 367、
  `lineArrowGeom` 215；`as unknown as` 85/85 不增。

### 批次 2（FRAME 多泳道）

- 提交：`f612a14`（docs/04 §8.10、docs/12、specs §3.2 双列头）、
  `81ec8ef`（lanes schema + 纯几何 + FrameVm 渲染）、`fdc60af`（泳道名编辑 +
  setLaneCount + ActionBar）、`24e1bb9`（container E2E）。
- 几何实测：单泳道仍 112px；多泳道池 88 + 泳道 88，标题矩形各留 10px 内边距；
  320×220 两道的 titleRect 为 (10,101,68,18) / (98,46,68,18) / (98,156,68,18)；
  窄宽 80 时池 80、泳道列宽 0、titleRect/bodyRect 全钳 0，无负尺寸。
- 编辑：池标题有 lanes 时改用 poolTitleRect；泳道 `nodeKey 'lane:i'`，getRect
  加 `d.x / d.y`；world 命中判定用 `world - d.x/d.y` 后 `hitFrameLaneHeader`。
- ActionBar：left（含无 lanes）显示「泳道」1–4，作为 1→2 入口；top 零变化。
  schema 允许 5–8 道，渲染正常，ActionBar 高位钳到 4。
- E2E：`container.spec` **21/21**（新增 C-19 切道 + undo/redo、C-20 第 2 道改名
  - 刷新持久化、C-21 两任务随池移动 + 连线跟随 + 删池一步 undo）；`visual.spec`
    **13/13**，`container-sample` 零 diff。既有 C-15 在基线 `0bd6987` 同样红：
    `engineAdd` 预置建件未出 500ms 捕获窗，随后粘贴被并入建件撤销项；补 650ms
    等待后稳定（测试时序修正，非产品回归）。
- 验证：`pnpm verify:log` 全绿 **119.04s**；core 1913 → **1944 tests**（+31：
  frameLanes 13 + frameSchema 1 + frameVm 4 + frameTitleEditor 5 + frameService 5 +
  ActionBar 1 + styleCommands 2）；react 99 tests 不回归。
- 体积：首屏 gzip 473,484 → **474,805**（+1,321 B），预算 476,160 B 不变。
- 行数 / 棘轮：`frameService` 391、`frameVm` 372、`frameGeometry` 252、
  `frameTitleEditor` 208、`frameActionBar` 86、`styleCommands` 124；均 < 400；
  `as unknown as` 85/85 不增。

### 批次 3（批次 2 补修 + BPMN 工具与可选校验）

- 提交：`a228dd0`（批次 2 两处编辑态 bug + 规格重复行）、`10aef53`（docs/04/09/12
  - specs §4.2）、`9090b64`（BPMN 核心模式 + 校验）、`a20386b`（首屏预算
    476,160 → 481,280）、`45e8c4f`（工具坞 / 图标 / 校验面板）、`9f40e94`
    （200% 文本缩放工具坞溢出修正）。
- 项 0：空泳道（`['销售', '']`）编辑退出后画布空白——laneTextsReady 由
  `!== null` 改 `Boolean(...)`，空槽位 undefined 不再误判就绪；泳道名提交前
  `clampSingleLineLabel(text, FRAME_LANE_TITLE_MAX_CHARS = 64)` 折单行截断，
  超长/换行不再触发 ZodError；两处均有单测复现。
- BPMN 模式：`CursorMode 'bpmn'` + B 快捷键；`BPMN_*_OPTIONS` 15 种 kind
  （事件/网关 6、任务/池 6、流 3）+ 校验动作；`BpmnService` 唯一注册，符号
  createSymbol、任务 SHAPE（round-rect + badge + 最小 80×48）、池 FRAME 预设
  按函数引用归属清理、流 presetOnly/ELBOWED；drawPolicyProbe 链式包装 UML/时序
  并在 dispose 只摘自身。
- 校验：纯函数 `validateBpmnDiagram` 四条规则（跨池顺序流 / 同池消息流 /
  缺起止事件 / 网关分支不足），池只认存活 FRAME；`BpmnService.runValidation`
  推 `{issues, checkedAt}` JSON 到 `defaultToolOptions['bpmn'].validation`，
  写入或离开模式清空。`BpmnValidationPanel` 0 条 role=status 通过条，多条可点
  定位，Esc/关闭清空；文件 105 行。
- 工具坞：第 14 钮 BPMN (B) 四组菜单；新增 8 个自绘图标（bpmn、bpmn-check、
  bpmn-task / user-task / service-task / subprocess、bpmn-pool / pool-lanes），
  icon golden 129 → **137**。200% rem 下 14 钮工具坞改 `overflow-x-auto` +
  视口 max-w，Z2 不再越界（390px 行为不变）。
- 验证：`pnpm verify:log` 全绿 **109.92s**；core 1944 → **1973 tests**（+29：
  bpmnOptions 6 + bpmnValidate 11 + bpmnCreate 4 + bpmnService 6 + 项 0 两例）；
  react 99 → **104 tests**（+5：校验面板 3 + 工具坞 BPMN 2）；定向 E2E
  container + toolbarMenu + mobile **38/38**；a11yLayout + umlEr + sequence
  **24/24**；mobile 复跑 9/9；`BoardPublicApi` 仍 71。
- 体积：首屏 gzip 474,805 → **477,987**（+3,182 B）；预算按 docs/16 §7 功能增量
  由 476,160 上调至 **481,280 B（470 KiB）**，最终体积仍在档内。
- 行数 / 棘轮：`bpmnService` 188、`bpmnOptions` 155、`bpmnValidate` 132、
  `bpmnCreateService` 94、`BpmnValidationPanel` 105、`toolbarCompositeTools`
  211、`Toolbar` 238、`boardCommands` 324、`svgIcons` 360、
  `bpmnIcons` 51；均 < 400；`as unknown as` 85/85 不增。
- 行数 / 棘轮：`bpmnService` 188、`bpmnOptions` 155、`bpmnValidate` 132、
  `bpmnCreateService` 94、`BpmnValidationPanel` 105、`toolbarCompositeTools`
  211、`Toolbar` 238、`boardCommands` 324、`svgIcons` 360、
  `bpmnIcons` 51；均 < 400；`as unknown as` 85/85 不增。

### 批次 4（订单审批样本 + 双平台视觉基线 + 收官）

- 提交：`466a525`（规则 3 / 面板静态项 / focus 存活过滤 + 规格重复行）、
  `4332bfe`（bpmn-sample 与 B-5/B-6/B-7 E2E）、`4f78019`（bpmn-sample
  darwin/linux 基线）。
- 项 0：规则 3 的 hasBpmnElement 扩为 task / gateway / start / end /
  intermediate 任意明确 BPMN 元素，覆盖「开始事件 + 普通任务缺结束」；
  `BpmnValidationPanel` 对 widgetIds 空的全局提示渲染静态文本、不进按钮；
  `focusValidationIssue` 先按 engine.getModelById 过滤存活 id，全删不选中；
  删 specs 批次 2 重复「行数 / 棘轮」。新增 2 条单测（validate 遗漏 /
  focus 过滤），面板用例覆盖静态项。
- 样本：`bpmn-sample` 2 池（客户单泳道 / 订单中心销售+财务双泳道）、
  10 节点（事件 5 / 网关 1 / 任务 4，含角标）、8 条顺序流、2 条跨池消息流
  （hollow-circle + hollow-triangle + 虚线）；节点显式 parentId，线 pinned
  固定折点，validateBpmnDiagram **0 告警**。
- E2E：`bpmn.spec.ts` B-5（工具创建 / 四工具预设隔离 / 只读）、B-6（通过条 /
  跨池顺序流告警定位 / 删全部结束事件静态提示）、B-7（拖订单池带子与线跟随 /
  一步撤销 / 刷新 / .spinth.zip 逐值往返 / PNG）共 4/4；全量 visual 14/14；
  container + umlEr + sequence + mobile 44/44。
- 视觉：`bpmn-sample` darwin + linux 双平台入库，stem 15 → **16**、32 张；
  `pnpm visual:linux --stability` 两轮 **16 张 SHA-256 逐字节全等**（631s）。
- 验证：`pnpm verify:log` 全绿 **121.66s**；core 1973 → **1975 tests**（+2，
  react 104 不变）；`BoardPublicApi` 仍 71。
- 体积：首屏 gzip 477,987 → **478,074**（+87 B），预算 481,280 B 不变。
- 行数 / 棘轮：`bpmnE2e` 268、`bpmn.spec` 339、`bpmnValidate` 139、
  `BpmnValidationPanel` 114；均 < 400；`as unknown as` 85/85 不增。
