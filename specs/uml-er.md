# UML 类图 / ER（4.6）技术方案

> 对应 `docs/13-roadmap.md` 阶段 4.6「UML 类图 / ER」。
>
> 状态：**四批全部落地，4.6 完成**。按 §8 分四批实施，每批独立提交、
> 独立验收、可回退；实施偏差与实测记录回写 §11。
>
> 依据：`docs/04-widget-system.md`、`docs/05-selection-drag.md`、`docs/08-line.md`、
> `docs/12-ui-layer.md`、`docs/13-roadmap.md`、`docs/17-editing-service.md`；
> 先例：`specs/container-frame.md`、`specs/symbol-widget.md`、`specs/sequence-diagram.md`。

---

## 0. 摘要

### 0.1 一句话

在连线子系统补齐 **UML / ER 箭头族（+6 种）** 与 **两端多重性标签（`startLabel` / `endLabel`）**
两个跨图种底座（4.7 BPMN 与 4.5 时序可直接复用）；新增单一分栏控件 **`COMPARTMENT`**
（`variant: 'class' | 'entity'`）同时承载 UML 类/接口与 ER 实体表，逐栏走既有 `plain`
编辑内核；包 / 命名空间复用 4.4 `FRAME` 预设；工具坞增单一入口 **「类图 / ER (U)」**
（`CursorMode: 'uml'`）。全部写入走既有 Yjs 事务，旧文档零迁移，既有流程图/时序图行为零回归。

### 0.2 关键决策（待拍板清单）

| 编号 | 分叉                   | 推荐方案                                                                                                                                                                  | 备选方案（不推荐及理由）                                                                              |
| ---- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| D1   | 类框与实体表承载       | 单一新控件 `COMPARTMENT`（`variant: 'class' \| 'entity'`），一套三件套 + 注册表 1 项                                                                                      | 拆 `CLASS` + `ENTITY` 两套控件：布局/分割线/逐栏编辑/撑高/resize 90% 重复                             |
| D2   | 扩展 SHAPE 还是新控件  | 新控件 `COMPARTMENT`（走铁律 7 三件套 + 注册表）                                                                                                                          | 扩展 `ShapeSchema` 加 `sections`：会污染 20 型普通形状的渲染/文字/撑高分支，且 `shapeVm.ts` 已 356 行 |
| D3   | ER 字段数据结构与编辑  | 与类框统一用 `sections: string[]`（每行一条纯文本）；`entity` 渲染层解析行首 `PK` / `FK` 徽标与 `字段名 类型` 两列对齐                                                    | 结构化行数组 + 单元格级编辑器：编辑光标/键盘导航/增删行复杂度高 5 倍，且不利于批量粘贴字段            |
| D4   | 分栏编辑内核           | 复用 `EditingService` 的 `plain` 内核（`PlainTextKernel` textarea），按 `nodeKey: 'header' \| 'section:i'` 定位对应栏，支持多行换行、`Cmd/Ctrl+Enter` 或点外提交          | 走 `html`（TipTap）内核：单栏多实例无富文本需求，还会引入加载窗口复杂度                               |
| D5   | 箭头族范围             | 在既有 4 态（`none / arrow / solid / diamond`）上新增 6 态：`hollow-triangle`、`hollow-diamond`、`er-one`、`er-zero-one`、`er-many`、`er-zero-many`（共 10 态，首尾独立） | 拆独立字段区分 UML 与 ER 箭头：首尾独立枚举最统一，ActionBar/预设/旧文档零迁移                        |
| D6   | 空心箭头透底处理       | 渲染路径在空心箭头一端按箭头长度退让（`insetArrowTail`），空心内部真正透明                                                                                                | 用白色填充盖线：暗色主题与彩色 `FRAME` 包内会露白块                                                   |
| D7   | 两端标签数据与内核     | `LineSchema` 增 optional `startLabel` / `endLabel`（纯文本），走 `plain` 内核，固定端距 + 法向偏移不切线                                                                  | 复用 HTML 富文本 + 镂空切线：短端线段会被镂空切碎，多重性（`1` / `0..*`）无需富文本                   |
| D8   | 包 / 命名空间          | 复用 4.4 `FRAME` 预设（`FrameService.createPreset`），`COMPARTMENT` 带 `ParentIdField` 自动参与归属                                                                       | 新建 `PACKAGE` 控件：重复实现容器归属/级联/剪贴板重映射                                               |
| D9   | 工具入口与快捷键       | 工具坞单入口「类图 / ER (U)」，单一 `CursorMode: 'uml'`，三组二级菜单（图元 / UML 关系 / ER 关系）；快捷键 `u`（当前空闲）                                                | 拆「类图」「ER」两个工具坞入口：工具坞已有 12 钮，移动端 390px 菜单压力大                             |
| D10  | 模板 / 自动布局 / 校验 | 不做；真实样本（3 类类图 + 3 表 ER）进 E2E 夹具与双平台视觉基线                                                                                                           | —                                                                                                     |

### 0.3 不做什么（明确边界）

- 不做 UML 语义校验（循环继承、可见性语法检查、类型引用解析）与代码 / SQL DDL 导入导出。
- 不做自动布局引擎与插入模板功能。
- 不做表格单元格级光标编辑（ER 走纯文本行解析约定）。
- 不做 SVG 导出（仍列 backlog，本阶段只做 PNG 导出）。
- 不新增 `BoardPublicApi` 成员（`CursorMode` 增 `'uml'` 属类型面 additive，同 4.5 `'sequence'` 先例）。
- 不改 `dataEngine` / `vmEngine` / `culling` / 空间索引 / 导出 / 项目文件管线。

---

## 1. 现状审计（函数级核对）

### 1.1 能力地图与缺口表

| #   | 能力                 | 现状基线（已核实）                                                                                                                        | 4.6 需要                                                | 缺口         |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------ |
| A   | 分栏类框 / 实体表    | `SHAPE` 单文本框（`text: string`）；`shapeVm.ts` 356 行                                                                                   | 头部（可选构造型）+ 多栏 + 水平分割线 + 逐栏编辑 + 撑高 | G-01         |
| B   | ER 字段徽标与列对齐  | 无                                                                                                                                        | 行首 `PK` / `FK` 徽标 + 字段名/类型分列渲染             | G-02         |
| C   | 关系箭头族           | `LineSchema` 仅 `none / arrow / solid / diamond` 四态；绘制逻辑内联在 `lineVm.ts`（396 行，贴近上限）                                     | 增空心三角/空心菱形 + 4 种 ER 鸦爪；空心不穿线          | G-03         |
| D   | 两端标签 / 多重性    | `LineSchema` 仅中部单标签 `text` + `textRatio` + `textSide`                                                                               | 起点 / 终点独立标签 `startLabel` / `endLabel`，不切线   | G-04         |
| E   | 包 / 命名空间        | `FRAME` 已落地（标题带 + 边框 + `createPreset` + 自动归属/级联移动删除）                                                                  | 复用 `FRAME` 预设；`COMPARTMENT` 接入 `ParentIdField`   | G-05（极小） |
| F   | 连线路由与端口       | `ELBOWED` 全局避障、沿边端口 `startPort/endPort`、网格吸附均已落地                                                                        | 直接复用，零新开发                                      | —            |
| G   | 文本编辑内核         | `EditingService` 支持 `html` 与 `plain`（`PlainTextKernel`）双内核；`PlainTextKernel` 基于 `textarea`，`onPlainKeyDown` 可定制 Enter 行为 | `COMPARTMENT` 逐栏 + 连线两端标签均走 `plain` 内核      | G-06（极小） |
| H   | 工具坞与快捷键       | 工具坞 12 钮；`shortcuts.ts` 已占 `v/h/r/n/t/l/p/e/s/m/o/c/q/f`，**`u` 空闲**                                                             | 新增单入口 `uml`（快捷键 `u`）+ 三组二级菜单            | G-07         |
| I   | 图标注册表           | `packages/react/src/components/icons/iconNames.ts` 仅有 4 个箭头图标（`arrow-none / open / solid / diamond`）                             | 补 6 个箭头图标 + 1 个工具坞入口图标                    | G-08         |
| J   | 持久化 / 只读 / 导出 | Yjs + IndexedDB + `.spinth.zip` + 只读态 + 剪贴板 + 撤销均走通用注册表与 `IBaseModel`                                                     | 新控件接入三件套即可继承，须补全链路单测与 E2E          | —            |

### 1.2 关键代码事实与风险点

1. **`lineVm.ts` 已 396 行**：处于 400 行硬上限边缘。扩展 6 种新箭头绝不能继续往 `lineVm.ts` 塞代码——必须先把箭头几何与绘制抽成独立模块 `widgets/line/route/lineArrowGeom.ts`（预计将 `lineVm.ts` 降至 ~310 行，一并消除 350 行 ESLint 预警）。
2. **`frameOps.isAutoAdoptableType` 为黑名单制**：排除 `FRAME / PEN / LINE / LIFELINE / ACTIVATION / tree`，因此新增 `COMPARTMENT`（带 `ParentIdField`）自动具备入包资格，无需修改 `frameOps.ts` 判定逻辑（仅需确认文档与单测覆盖）。
3. **`PlainTextKernel` 行高约定**：`PlainTextKernel` 使用 `IPlainEditorStyle.lineHeightPx`（像素行高，与 Pixi `Text` 逐像素对齐防重影）。多行编辑时须保证 Pixi 渲染与 textarea 使用同一 `fontSize`、`lineHeightPx`、`padding`，且 `onPlainKeyDown` 不吞普通 `Enter`（允许换行），由 `Cmd/Ctrl+Enter` 或 blur 提交、`Esc` 丢弃退出。
4. **`LineData` 局部校验与旧文档兼容**：新增 `startLabel?` / `endLabel?` 必须为 `.optional()` 且**不设 `.default()`**，确保旧文档零迁移、无幻影字段写入。

---

## 2. 底座设计 A：箭头族扩展（4.6 首发，4.5 / 4.7 复用）

### 2.1 类型契约（`packages/core/src/types/widgets/line.ts`）

```ts
export const LineArrowSchema = z.enum([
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
]);
export type LineArrow = z.infer<typeof LineArrowSchema>;
```

`LineSchema.startArrow` 默认 `'none'`，`endArrow` 默认 `'arrow'`（与现有一致，旧文档零迁移）。

### 2.2 箭头语义矩阵

| 枚举值            | 图形              | UML 语义                   | ER 语义        | 线尾退让距离                         |
| ----------------- | ----------------- | -------------------------- | -------------- | ------------------------------------ |
| `none`            | 无                | 无向端                     | —              | 0                                    |
| `arrow`           | 开箭头 `>`        | 关联（实线）/ 依赖（虚线） | —              | 0                                    |
| `solid`           | 实心三角          | 同步消息（4.5）/ 导航      | —              | 0                                    |
| `diamond`         | 实心菱形          | 组合 Composition           | —              | 0                                    |
| `hollow-triangle` | 空心三角 `▷`      | 继承（实线）/ 实现（虚线） | —              | `ARROW_LEN`（12px）                  |
| `hollow-diamond`  | 空心菱形 `◇`      | 聚合 Aggregation           | —              | `ARROW_LEN * 1.4`（16.8px）          |
| `er-one`          | 双竖杠 `\|\|`     | —                          | 唯一（1）      | 0                                    |
| `er-zero-one`     | 圆圈 + 竖杠 `o\|` | —                          | 零或一（0..1） | 圆心处不穿圆（圆内退让或尾退至圆后） |
| `er-many`         | 竖杠 + 鸦爪 `\|<` | —                          | 一或多（1..N） | 0                                    |
| `er-zero-many`    | 圆圈 + 鸦爪 `o<`  | —                          | 零或多（0..N） | 圆内不穿线                           |

### 2.3 渲染与模块拆分

- 新增 `packages/core/src/widgets/line/route/lineArrowGeom.ts`（纯几何 + Pixi 绘制）：
  - `arrowTailInset(arrow: LineArrow): number`：返回该端渲染线段需额外退让的长度（空心三角/空心菱形退让到尾顶点，ER 带圆符号退让到圆外缘，使空心图形真正透明，不依赖背景色）。
  - `drawLineArrow(g: Graphics, from: IPt, to: IPt, arrow: LineArrow, strokeWidth: number, color: number): void`：统一绘制全部 9 种非 `none` 箭头，单源可单测（几何顶点纯函数可抽 `computeArrowShapes` 供 vitest 直测）。
- `lineVm.ts` 在 `insetEnds` 之后、镂空与虚线切分之前，对两端分别应用 `arrowTailInset`（注意：仅作用于**线身渲染路径**，不影响 `points` 数据、命中检测、端点圆柄与箭头 tip 坐标）。
- `actionBarOptions.ts` 的 `ARROW_BAR_OPTIONS` 同步扩展至 10 项；`@spinth/react` `icons/` 增 6 个语义图标：`arrow-hollow-triangle`、`arrow-hollow-diamond`、`arrow-er-one`、`arrow-er-zero-one`、`arrow-er-many`、`arrow-er-zero-many`。

---

## 3. 底座设计 B：连线两端标签 / 多重性（4.6 首发）

### 3.1 类型契约（`packages/core/src/types/widgets/line.ts`）

```ts
/** 起点/终点标签（如多重性 1 / 0..* / 角色名，纯文本；optional 无 default，旧文档零迁移） */
startLabel: z.string().max(64).optional(),
endLabel: z.string().max(64).optional(),
```

### 3.2 锚点单源（`packages/core/src/widgets/line/text/lineEndLabel.ts`）

- 纯函数 `endLabelAnchorOf(pts: IPt[], end: 'start' | 'end', boxSize: { width: number; height: number }): IPt`：
  - 沿有效路径从起点（或终点反向）走 `d = Math.min(24, totalLen * 0.22)` 取参考点与切向 `dir`；
  - 沿该段左侧法向（屏幕系 y 向下，与 `textAnchorOf` 的 `above` 视觉上方规则一致）偏移 `boxSize.height / 2 + 6`；
  - **不切线、不镂空**（避免将端点附近短线段切碎）。
- 渲染：`LineVm` 持两个惰性常驻 Pixi `Text` 节点（`startLabelSprite` / `endLabelSprite`），有值才创建/显示，字号固定比线上正文小一档（`11px`，默认走 `defaultLineTextColor()`，颜色可跟随 `textColor` override）。
- 命中与编辑：
  - `lineVmHit` 增 `hitTestEndLabel(p): 'start' | 'end' | null`；
  - 双击命中端点标签 → 进 `plain` 内核编辑对应端；
  - 选中连线时，ActionBar 新增「起点标签 / 终点标签」轻量入口（点击直接触发该端 `plain` 编辑会话，方便首次为无标签连线添加多重性；提交空串写 `undefined` 清理字段，不留空字符串）。
  - `EditingService` `nodeKey` 约定：`'startLabel'` / `'endLabel'`，与中部 HTML 标签互斥。

---

## 4. 控件设计：`COMPARTMENT`（UML 类框 + ER 实体表）

### 4.1 类型契约（`packages/core/src/types/widgets/compartment.ts`）

```ts
export const CompartmentVariantSchema = z.enum(['class', 'entity']);
export type CompartmentVariant = z.infer<typeof CompartmentVariantSchema>;

export const CompartmentSchema = z.object({
  id: z.string(),
  type: z.literal('COMPARTMENT'),
  zOrder: z.string(),
  variant: CompartmentVariantSchema.default('class'),
  /** 可选构造型（仅 class 常用，如 interface / abstract / enum；渲染为 «...»） */
  stereotype: z.string().max(64).optional(),
  /** 标题（类名 / 实体表名） */
  header: z.string().default('Class'),
  /** 分栏正文列表（每项为多行纯文本；class 默认 2 栏 [属性, 方法]，entity 默认 1 栏 [字段列表]） */
  sections: z.array(z.string()).default(['', '']),
  /** 样式（与 SHAPE 白底黑框风格协调） */
  color: z.string().default('#ffffff'),
  headerBg: z.string().optional(),
  borderColor: z.string().default('#1f2937'),
  borderWidth: z.number().default(1.5),
  /** 内容撑高（缺省 true；手动拉伸高度后置 false，同 SHAPE autoHeight 口径） */
  autoHeight: z.boolean().optional(),
  ...GroupIdField,
  ...ParentIdField,
});
export type CompartmentData = z.infer<typeof CompartmentSchema>;
```

能力位（`WIDGET_REGISTRY.COMPARTMENT`）：

- `family: 'widget'`
- `selectable: true`、`movable: true`、`resizable: true`、`groupable: true`、`referenceable: true`
- `editable: false`（逐栏编辑走自身 `CompartmentService` → `EditingService` `plain` 内核，同 `FRAME` / `LIFELINE` / `SYMBOL` 先例）
- `rotatable: false`、`keepRatio: false`、`erasable: false`

### 4.2 几何布局与渲染（`packages/core/src/widgets/compartment/compartmentLayout.ts` + `compartmentVm.ts`）

- 最小尺寸：`MIN_W = 140`、`MIN_H = 72`（类图默认创建 `200 × 132`，ER 实体默认 `220 × 120`）。
- 纯函数 `layoutCompartment(data, width, height)` 计算精确的纵向分块矩形（`headerRect` + `headerTextRect` + `stereotypeRect` + `sectionRects[]` + `dividerYs[]` + `contentHeight`；渲染、编辑框、命中同源）：
  - **头区**：`stereotype` 存在时上方画 `«${stereotype}»`（11px 灰色居中），下方画 `header`（13px 粗体居中）；`entity` 变体默认带浅色表头底（如 `#eef2ff` 浅色 / 暗色主题适配色，或由 `headerBg` 指定）；
  - **正文分栏**：栏间画 1px 水平分割线；
    - `variant === 'class'`：左对齐多行等距文本（12px，行高 18px），支持标准 UML 前缀 `+ / - / # / ~`；
    - `variant === 'entity'`：每行由纯函数 `parseEntityRow(line)` 解析：
      - 匹配行首 `PK,FK` / `PK` / `FK`（大小写不敏感，后跟空白）→ 左侧画小圆角徽标（`PK` 琥珀色、`FK` 蓝灰色）；
      - 剩余部分按 `:` 或连续空白拆为「字段名（深色左对齐）」与「类型（浅灰右对齐）」；无类型则单列左对齐；
      - 文本测量与渲染同源，编辑态切换到 `plain` textarea 即可直接编辑原始文本行。
- **撑高（`autoHeight`）**：编辑提交或增删分栏时，若 `autoHeight !== false` 且 `contentHeight > rect.height`（或内容变短回缩到 `Math.max(MIN_H, contentHeight)`），同步回写 `rect.height` 并触发锚定线重路由；用户拖拽缩放改高时置 `autoHeight: false`（与 `SHAPE` 一致）。
- **锚点与避障**：复用 `BaseWidgetVm.getAnchorPoint`（矩形四边 + `startPort/endPort`）与默认避障障碍资格，**零额外代码**。

### 4.3 逐栏编辑（`packages/core/src/widgets/compartment/compartmentEditor.ts`）

- 命中定位：`hitCompartmentPart(localPoint, layout)` 返回 `'header' | { section: number }`。
- 双击控件某栏 → `EditingService.begin({ kernel: 'plain', widgetId, nodeKey, ... })`：
  - `header` 栏：单行模式（`Enter` 提交退出、`Esc` 丢弃）；
  - `section:i` 栏：多行模式（`Enter` 正常换行、`Cmd/Ctrl+Enter` 提交退出、`Esc` 丢弃、点外 blur 提交）；
  - 编辑期隐藏该栏 Pixi 文本节点（防重影），退出恢复。
- `PlainTextKernel` 只需检查是否已有单行/多行控制（`onPlainKeyDown` 已存在，直接由 descriptor 裁决 Enter 即可，**无需改动 `PlainTextKernel` 核心逻辑**）。

### 4.4 ActionBar（`packages/core/src/widgets/compartment/compartmentActionBar.ts`）

选中单个 `COMPARTMENT` 时显示：

- 变体切换（`class` 类 / `entity` 实体）
- 构造型（仅 `class` 显示：无 / `interface` / `abstract` / `enum`）
- 分栏数操作（`class` 可开关方法栏 / 增删分栏）
- 背景色 / 边框色（复用 `SHAPE_PALETTE` / `SHAPE_BORDER_PALETTE`）

---

## 5. 工具集成：`UmlService` 与包预设

### 5.1 单一工具模式 `'uml'`

参照 `SequenceService`（4.5 先例）：

- `CursorMode` 新增 `'uml'`；快捷键 `U`（`shortcuts.ts` 新增 `tool.uml`，`keys: 'u'`）。
- 工具坞新增按钮「类图 / ER (U)」，二级菜单三组（`UML_ELEMENT_OPTIONS` / `UML_RELATION_OPTIONS` / `ER_RELATION_OPTIONS`）：
  1. **图元**：`class`（类）、`interface`（接口，`stereotype: 'interface'`）、`entity`（ER 实体）、`package`（包 → 转发 `FrameService.createPreset`：`{ title: 'package', fill: 'none', borderColor: '#64748b' }`）
  2. **UML 关系**（均转发 `LineDrawSession`，默认 `ELBOWED`）：
     - `inherit`（继承：`dashed: false, endArrow: 'hollow-triangle'`）
     - `implement`（实现：`dashed: true, endArrow: 'hollow-triangle'`）
     - `associate`（关联：`dashed: false, endArrow: 'arrow'`）
     - `aggregate`（聚合：`dashed: false, startArrow: 'hollow-diamond', endArrow: 'none'`）
     - `compose`（组合：`dashed: false, startArrow: 'diamond', endArrow: 'none'`）
     - `depend`（依赖：`dashed: true, endArrow: 'arrow'`）
  3. **ER 关系**（均转发 `LineDrawSession`，默认 `ELBOWED`）：
     - `er-1-1`（`startArrow: 'er-one', endArrow: 'er-one'`）
     - `er-1-n`（`startArrow: 'er-one', endArrow: 'er-many'`）
     - `er-01-n`（`startArrow: 'er-zero-one', endArrow: 'er-zero-many'`）
     - `er-n-m`（`startArrow: 'er-many', endArrow: 'er-many'`）
- 离开 `'uml'` 模式时清除 `FrameService.createPreset`（与 4.5 组合片段同款，防污染普通容器工具）。

---

## 6. 公共面、存储、只读与跨系统集成检查

| 子系统                 | 影响与要求                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BoardPublicApi`       | 零新增成员；`CursorMode` 增 `'uml'`（类型面 additive）；工具菜单选项常量由 `@spinth/core` 导出（同 `SEQUENCE_*_OPTIONS`）                        |
| 只读态（docs/21 §4）   | `uml` 工具在只读下禁用/钳制回 `cursor`；双击分栏或两端标签不进编辑；ActionBar 隐藏                                                               |
| 剪贴板 & 撤销          | `COMPARTMENT`、`startLabel`/`endLabel`、新箭头枚举全走 `IBaseModel.toJSON()` 序列化与 `engine.transact`，单步撤销/复制粘贴自动闭环               |
| 项目文件 `.spinth.zip` | 零新资产类型；往返测试须验证 `COMPARTMENT`（含 `sections`/`stereotype`/`variant`）、新箭头枚举、`startLabel`/`endLabel` 与包 `parentId` 逐值保真 |
| 导出 PNG               | 全量走 Pixi 场景图导出，空心箭头透明底、ER 徽标、两端标签均应正确出图                                                                            |
| 文件规模               | 新增文件全部 < 350 行；`lineVm.ts` 借批次 1 抽出 `lineArrowGeom.ts` 降到 < 350 行                                                                |

---

## 7. 真实样本与视觉基线

按 `docs/13-roadmap.md` §4.6 完成标志，准备两组真实样本（进 E2E 夹具 + darwin/linux 双平台视觉基线）：

1. **`uml-class-sample`（3 类 + 1 接口 + 1 包）**：
   - 包 `auth`（`FRAME` 预设）包含 `User`、`AuthService`、`«interface» TokenStore`；包外 `AuditLog`；
   - 关系覆盖：实现（虚线 + 空心三角）、组合（实心菱形 + `1` / `1..*`）、聚合（空心菱形 + `0..1` / `*`）、依赖（虚线 + 开箭头）。
2. **`er-sample`（3 实体表 + 1:N / N:M 关系）**：
   - 实体 `users`（`PK id uuid`、`email varchar`）、`orders`（`PK id uuid`、`FK user_id uuid`、`total decimal`）、`products`（`PK id uuid`、`name varchar`）；
   - 关系覆盖：`users` → `orders`（1:N：`er-one` → `er-many` + 标签 `places`）、`orders` ↔ `products`（N:M：`er-many` → `er-zero-many` + 两端 `1..*` / `0..*`）。

---

## 8. 分批实施路线

每批独立提交、独立跑 `pnpm verify:log` + 相关 E2E，可单独回退：

| 批次       | 主题                                | 主要交付                                                                                                                                                                         | 验收重点                                                     |
| ---------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **批次 1** | 箭头族底座 + `lineArrowGeom` 抽出   | `LineArrowSchema`（10 态）、`lineArrowGeom.ts`（含空心尾退让）、`lineVm.ts` 瘦身至 < 350 行、6 个箭头图标、`ARROW_BAR_OPTIONS`                                                   | 箭头几何单测 + 旧文档兼容 + `lineStyle.spec` 扩展            |
| **批次 2** | 连线两端标签 / 多重性               | `startLabel` / `endLabel` schema、`lineEndLabel.ts` 锚点单源、Pixi 渲染与命中、`plain` 编辑与 ActionBar 入口                                                                     | 锚点单测 + 拖拽/重路由跟随 + 撤销/粘贴/只读 E2E              |
| **批次 3** | `COMPARTMENT` 分栏控件              | 三件套 + 注册表、`compartmentLayout.ts`、`parseEntityRow`、逐栏 `plain` 编辑、`autoHeight`、ActionBar                                                                            | 布局与解析单测 + 逐栏编辑/撑高/入包/编组/撤销/只读 E2E       |
| **批次 4** | 工具集成 + 双样本 + 视觉基线 + docs | `UmlService`（`'uml'` 模式 + `U` 快捷键 + 三组菜单 + 包预设）、`umlEr.spec.ts`、项目文件往返 & PNG 导出、`uml-class-sample` / `er-sample` 双平台基线、同步 `docs/04/08/12/13/17` | 全量 `pnpm verify:log` + 全量 E2E + 双平台视觉 `--stability` |

---

## 9. 验收清单

- [x] **U-1 箭头族全覆盖**：10 种箭头首尾独立切换、空心三角/空心菱形在浅色/暗色/彩色包内均无穿线无白块、ER 4 种鸦爪方向随连线法向正确旋转。
- [x] **U-2 两端标签**：添加/编辑/清空 `startLabel` 与 `endLabel`；节点拖动/连线重路由时标签紧跟对应端；短线不重叠；提交空串清理字段。
- [x] **U-3 UML 类框**：创建类与接口（含 `«interface»` 构造型），双击标题/属性/方法分别进入对应栏编辑，多行换行与 `autoHeight` 撑高生效，手动拉伸后不再自动回缩。
- [x] **U-4 ER 实体表**：输入 `PK id uuid` / `FK user_id uuid` / `email varchar` 正确渲染 PK/FK 徽标与字段/类型两列对齐；再次双击回显原始纯文本。
- [x] **U-5 包与归属**：`uml` 工具创建包（`FRAME` 预设），类框拖入自动归属、移动包带类与连线同步走、删除包连子删且一步撤销全恢复。
- [x] **U-6 工具坞与快捷键**：`U` 激活 `uml` 模式，三组二级菜单切换图元/UML 关系/ER 关系正常，离开工具自动清理 `FRAME` 预设。
- [x] **U-7 平台闭环**：撤销/重做、复制粘贴、只读态禁用、刷新恢复、`.spinth.zip` 项目文件往返逐值保真、PNG 导出。
- [x] **U-8 视觉基线**：`uml-class-sample` 与 `er-sample` 双平台基线入库，`--stability` 双跑全等。

---

## 10. 手工验证步骤（不写入 docs）

1. 按 `U` 选「类」在画布点出 2 个类，分别双击标题、属性栏、方法栏输入多行内容，确认撑高与分割线对齐；
2. 切「接口」点出 1 个接口，确认 `«interface»` 构造型与居中标题；
3. 依次用继承（实线空心三角）、实现（虚线空心三角）、组合（实心菱形）、聚合（空心菱形）连线，拖拽类框确认端口与箭头方向跟随，切换暗色主题确认空心箭头无白底穿帮；
4. 为组合连线添加起点 `1` 与终点 `1..*` 多重性标签，拖动节点确认两端标签跟随；
5. 用「包」框住上述类，拖动包确认整体移动，按 `Cmd/Ctrl+Z` 一步撤销；
6. 切「实体」创建 2 张表，输入 `PK id uuid`、`FK user_id uuid`、`name varchar`，用 `1:N` 鸦爪连线连接，导出 PNG 核对清晰度，再导出 `.spinth.zip` 并重新导入验证无损。

---

## 11. 实施记录（实施阶段回写）

> 本节在批次 1–4 实施时逐批补充提交哈希、偏差说明与实测门禁结果。

### 批次 1 — 箭头族底座

- 提交：`728ddc0`（spec 入库）、`e664a20`（docs/08 语义矩阵）、`f703432`
  （抽出箭头/描边模块）、`d6e9c55`（十态箭头 + 图标 + ActionBar + 测试）。
- 交付：`LineArrowSchema` 10 态（旧默认 none/arrow 零迁移）；`lineArrowGeom.ts`
  几何/绘制/尾退；`linePath.insetPathEndsAsym`；`lineStroke.ts`（线身描边原样
  搬出）；`lineVm.ts` 396 → 311 行；`ARROW_BAR_OPTIONS` 10 项；6 个自绘箭头
  图标；`lineStyle.spec` UML/ER 切换 + undo/redo + 刷新持久化用例。
- 几何参数：空心三角长 12、底宽 12；空心菱形 16.8 × 8.4；ER 短杠半长 5、
  `er-one` 双杠距 tip 4/10、`er-many` 鸦爪爪尖贴实体端（法向 ±5）/向后
  汇聚到距 tip 10 的轴线点、鸦爪后短杠距 tip 14；`er-zero-one` R4 圆心距
  tip 16 + `tip → 圆前缘` 轴线（退让 20），`er-zero-many` R4 圆心距 tip 14、
  鸦爪汇聚点贴圆前缘（退让 18）。旧开/实心箭长 10、实心菱形 14 × 7 逐值
  冻结（visual.spec 11/11 通过）。
- 偏差：只抽 `drawArrow` 后 `lineVm.ts` 仍约 365 行，故把 `strokePath` /
  `strokeRounded` 原样搬到 `lineStroke.ts`（纯搬运、零行为变化）；
  `insetPathEndsAsym` 增加可选 `crossCorners` 供 CURVE flatten 采样路径逐段
  退让（默认仍按首/末段钳制）；路由 `MIN_ANCHOR_APPROACH=20` 保持不变。
- 验证：`pnpm verify:log` 全绿；core 全量 1820 tests；新增单测 28 例
  （`lineArrowGeom` 26 + schema 2）；`lineStyle.spec` 10/10（含新增 UML/ER
  用例）、`visual.spec` 11/11、line*/flowchart 相关 32/32；390px 实测箭头
  面板 `scrollWidth=332 / clientWidth=332 / right=342`，无溢出。
- 体积：首屏 gzip 463818 → 465086（+1268 B，预算 465920）。
- 复审修正（`7d6f355`）：ER 鸦爪方向翻转为爪尖贴实体端、向后汇聚；
  `er-zero-one` 补 `tip → 圆前缘` 轴线，`er-zero-many` 圆心 16 → 14、
  鸦爪汇聚点贴圆前缘（退让 20 → 18）；画布与 SVG 图标同步。单测锁定鸦爪
  三条腿的汇聚点/爪尖位置与圆前/后缘距离。修正后首屏 gzip 465115
  （较初版 +29 B，余量 805 B），仍低于 465920；本次无功能增量，预算数值
  不变；批次 2/3 功能增量按 `docs/16 §7` 新口径按需上调并记录。

### 批次 2 — 两端标签 / 多重性

- 提交：`c1bb53a`（docs/08/17/12/13 规格）、`9e62195`（schema + 锚点/渲染/
  命中 + 单测）、`6fb71ce`（plain 编辑 + ActionBar 入口 + E2E + 预算）。
- 交付：`LineSchema.startLabel/endLabel`（optional 无 default，≤64，旧文档
  零迁移）；`lineEndLabel.ts`（锚点单源/惰性 Text/命中）；`lineEndLabelEditor.ts`
  （plain 内核）；双击标签优先于中部文字、ActionBar「起点/终点标签」入口；
  模型字段空串写 `undefined`。
- 锚点：`d = min(24, totalLen * 0.22)`，视觉上方法向偏移 `盒高/2 + 6`；
  水平双向均在视觉上方，竖直线退化为沿线一侧；不切线/不镂空。渲染/命中/编辑框
  共用 `endLabelAnchorOf`，11px / 行高 11 与 plain 编辑器同源。
- ActionBar：整合进现有 `textSide` popover（label「文字与标签」，位置三项 +
  标签两项），一级项仍 9 个、宽度 451px < 480 护栏；新增 `IActionBarOption.action`
  让选后关面板但不回焦触发钮（回焦会 blur 刚建立的 plain 编辑器）。
- 选择框：有标签时 `LineVm.getBounds` 上沿抬 17px（11 行高 + 6 间隙），
  ActionBar 落在标签上方，双击标签不被浮动栏挡住；无标签旧文档零变化。
- 验证：core 全量 1842 tests（新增 22 例：锚点/命中 11 + 编辑会话 6 +
  schema 3 + styleCommands 2）；react 新增 1 例（action 选项不回焦）；
  `lineEndLabel.spec` 2/2、`lineStyle.spec` 10/10、`lineText.spec` 3/3、
  `sequenceMessage` Q-4 2/2、`visual.spec` 11/11；`pnpm verify:log` 全绿
  （115.68s），最终 pre-push 全量 verify 108.79s。
- 体积：首屏 gzip 465115 → 466662（+1547 B）；预算 465920 → 471040
  （460 KiB，实测向上取整到 5 KiB，+5120 B）。
- 行数：`lineVm.ts` 349、`lineService.ts` 399、`lineEndLabel.ts` 160、
  `lineEndLabelEditor.ts` 145。

### 批次 3 — COMPARTMENT 分栏控件

- 提交：`4dff73c`（docs/04、docs/17、本 spec §4.2 规格）、`c20793f`（类型/
  注册表/布局/渲染 + 单测）、`224ce54`（逐栏编辑/Service/ActionBar/装配/E2E）。
- 交付：`CompartmentSchema`（variant/stereotype/header/sections/color/headerBg/
  borderColor/borderWidth/autoHeight + groupId/parentId）；`compartmentLayout`
  （头区、栏矩形、ER 行解析、命中、最小缩放）；`compartmentPaint`（深浅底
  对比度、PK/FK 徽标、class/entity 双渲染）；`CompartmentVm`（无旋转 rect
  VM，autoHeight 手动缩放解除）；`compartmentEditor`（header/section plain
  会话）；`compartmentService`（创建/逐栏入口/reflow/变体与分栏分流）；
  `compartmentActionBar`（变体/构造型/分栏/背景/边框）；board 装配、
  `BoardSDK.compartment` 内部字段与 dev `compartmentLayout` 探针。
- 偏差：布局签名落为 `layoutCompartment(data, width, height)`，并额外输出
  `headerTextRect / stereotypeRect`（渲染、plain 编辑框、E2E 定位同源）；题注
  用 `variant` 切换时把被合并栏非空文本用换行并入保留栏（class→entity 合为
  一栏，entity→class 补第二栏），减栏同口径，**不丢文本**；ER 行首
  `FK,PK` 归一为 `['PK','FK']`。class 默认两栏由 Service/创建预设负责，
  schema 保持 `['', '']` 以满足旧数据零迁移。
- 验证：`pnpm verify:log` 全绿（审查修正后复跑 94.30s）；core 1842 → 1871
  tests（新增 25：布局 8 + 模型 3 + VM 3 + 编辑 5 + Service 6；审查修正 +2
  paint 绘制顺序；boardActionBar/styleCommands 各增 1，共 +29）；react 95
  tests 不变；`compartment.spec` 5/5；`container.spec` 18 +
  `lineStyle.spec` 10 + `lineText.spec` 3 + `visual.spec` 11 = 42/42
  零回归（审查修正只触 COMPARTMENT，未再产生既有样本改动）。
- 体积：首屏 gzip 466662 → 470395（含审查修正；+3733 B），预算 471040 B
  不变（余量 645 B）；未触发功能增量上调，docs/16 数字无需改。
- 行数：`compartmentLayout` 152、`compartmentPaint` 235、
  `compartmentVm` 119、`compartmentEditor` 156、`compartmentService` 164、
  `compartmentActionBar` 70、类型 30；均 < 350。`as unknown as` 85/85 不增。

### 批次 4 — 工具集成 / 双样本 / 收官

- 提交：`26f6914`（项 0.1 配色分流）、`81ffa28`（项 0.2 文本裁剪）、
  `f7333b7`（项 0.3 ActionBar 文字标识）、`8f6caaa`（UmlService / 三组选项 /
  presetOnly 拉线）、`236e027`（Toolbar 拆分 / UML 入口 / 图标）、
  `22e0e5f`（首屏预算 465 KiB）、`625c331`（双样本 E2E + 双平台视觉基线）。
- 交付：`CursorMode: 'uml'` 与 U 快捷键；`UmlService` 唯一注册并按 kind 转发；
  class/interface/entity 走 `UmlCompartmentCreateService`（复用 DragCreateServiceBase），
  package 走 FrameService.createPreset，10 种关系走 LineService.drawHandlers +
  `ILineDrawPolicy.presetOnly`（普通件一步撤销落定，不进消息轴结算）；
  `UML_ELEMENT_OPTIONS / UML_RELATION_OPTIONS / ER_RELATION_OPTIONS` 由 core 导出；
  Toolbar 复合定义拆至 `toolbarCompositeTools.ts`（Toolbar 237 行），ToolFlyout 多组
  在窄屏可换行；新增 uml 图标（图标 golden 120 项）；`umlEr.spec` U-6/U-7/390px；
  `uml-class-sample` / `er-sample` darwin + linux 基线。
- 项 0：applyStyle 仅命中专用键才截流（颜色/边框色交还通用 update）；class 栏文字用
  `sectionClipRect` Graphics mask 裁剪；构造型/分栏选项改 `text` 短标识。
- 偏差：UML 关系必须新增 `presetOnly`，否则 LineMessageDraft.settle 会把普通件取消；
  视觉样本依赖线用自由线（不写 startNodeId）避免 LineService 初始化重路由改道，
  其余关系保留锚点；visual.spec ready 等 `__spinthDebug` 稳定后再读探针。
- 验证：`pnpm verify:log` 全绿 113.57s；core 1871 → **1883 tests**（+12：
  项 0 两例 + UML options 3 + UmlService 6 + paint 1）；react 95 → **99 tests**
  （toolbarComposite 2 + toolbarUml 2）；`umlEr.spec` 4/4、`compartment.spec` 5/5；
  本地 `visual` 新样本 2/2，双平台 15 stem × 2 = 30 张基线齐全。
- 视觉稳定性：`visual:linux --stability` 连续三轮均在容器内被既有 delay / 时序样本
  的时序失败拦截（12/13；delay 形状尺寸/分割线探针），本轮新增 UML/ER 两张在每轮
  均通过；已从生成轮 actual 回写 linux 基线，待 CI `visual_update` 复核。
- 体积：首屏 gzip 470395 → 471783（+1388 B）；预算 471040 → **476160 B（465 KiB）**，
  按 docs/16 §7 功能增量向上取整。
- 行数：`umlOptions` 138、`umlService` 117、`umlCompartmentCreateService` 55、
  `toolbarCompositeTools` 169、`Toolbar` 237、`lineDrawSession` 387；均 < 400。
  `as unknown as` 85/85 不增。

- 复审修正：`4e89ad7`（编辑框 getRect 补 `d.x/d.y`，单测非原点坐标 +
  E2E `textarea.boundingBox()` 落在类框内）、`944bcd5`（createCompartment
  透传 `stereotype`，单测覆盖）、`adb7898`（头区先填底再画圆角 + 底部直角，
  外框 stroke 与分割线最后画；paint 绘制顺序单测）。

### 4.6 终审收尾修正

- 提交：`de3d055`（项 1 整栏裁剪顺序）、`b8e08bc`（项 2 FRAME 预设归属）、
  `4b9ba99`（项 3 关系图标/ER 文本）、`d666821`（项 5 最小尺寸）、
  `4bef010`（项 4 竖直标签偏移）、`3c721c8`（双平台视觉基线）。
- 项 1：class 分支先算 `sectionClipRect` 并 height<=0 早退，再 addText/mask；
  paint 单测覆盖第 2 栏在外框下方时不进 textLayer，第 1 栏仍有 mask。
- 项 2：UmlService 只清 `=== UML_PACKAGE_PRESET`；SequenceService 记录
  `ownedFramePreset` 只清自身片段预设。两侧单测覆盖外部预设不被切种类、
  离开模式、dispose 误清，UML 与 sequence 互不误杀。
- 项 3：新增 `arrow-dashed-hollow-triangle` / `arrow-dashed-open`，图标 golden
  122；implement/depend 换虚线图标，ER 四项改 1:1 / 1:N / 0..1:N（text 0:N）/
  N:M。UML 关系图标唯一性与 ER text 由 umlOptions 单测锁定。
- 项 4：`endLabelAnchorOf` 支持 boxWidth，法向 halfSpan 投影 + 6；水平线
  逐像素不变，竖直线为 width/2 + 6。渲染/命中取 sprite 实测宽、编辑框用
  `estimateEndLabelWidth` 同源；docs/08 §6.1 已同步。
- 项 5：createCompartment 落库钳到 140×72；0 尺寸仍取 class 200×132 /
  entity 220×120。
- 视觉：darwin 2/2；linux `--update` 首轮 12/13（Vite 首次 optimize 触发整页
  reload 打断 delay），visual ready 增加一次主动 reload、delay 拖拽增步后，
  `--stability` 两轮均 **13/13**，15 张 SHA-256 逐字节全等；30 张基线齐全。
- 验证：`pnpm verify:log` 全绿 **94.73s**；core **1883 → 1890 tests**（+7）；
  react **99 tests**；定向 E2E 12/12（umlEr + toolbarMenu）与 26/26
  （compartment + lineEndLabel + mobile + a11yLayout）；本地 visual 13/13。
- 体积：首屏 gzip 471783 → **472007**（+224 B），预算 476160 B 不变。
  `as unknown as` 85/85；最大改动文件 `sequenceService` 293 行，均 < 400。
