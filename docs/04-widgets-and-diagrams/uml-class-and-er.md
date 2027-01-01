# UML 类图与 ER 图设计

## 1. 功能定位与架构选型

UML 类图与 ER 图建立在两项跨图种连线底座与一个分栏控件之上，兼顾建模表达力与架构简洁性：

1. **统一分栏控件 `COMPARTMENT`**（`variant: 'class' | 'entity'`）：一套三件套同时承载 UML 类/接口框与 ER 实体表，不污染 20 型普通 `SHAPE`。
2. **十态 UML/ER 箭头族 + 空心透底退让**与**连线两端多重性标签（`startLabel` / `endLabel`）**：收口在连线子系统（详见 [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md)），同时服务于时序图与 BPMN。
3. **包 / 命名空间**：直接复用 `FRAME` 预设，`COMPARTMENT` 携带 `ParentIdField` 天然支持入包、级联移动/删除与剪贴板重映射。

**明确非目标**：不做 UML 语义校验（循环继承、语法检查）、不做代码或 SQL DDL 导入导出、不做自动布局引擎、不做表格单元格级光标编辑。

## 2. 分栏控件设计（`COMPARTMENT`）

### 2.1 数据模型与能力位

- **Schema**（`packages/core/src/types/widgets/compartment.ts`）：
  - `variant: 'class' | 'entity'`（默认 `'class'`）；
  - `stereotype?: string`（可选构造型，如 `interface` / `abstract` / `enum`，渲染为 `«interface»`）；
  - `header: string`（类名 / 实体表名）；
  - `sections: string[]`（每栏为多行纯文本；`class` 默认 2 栏 `[属性, 方法]`，`entity` 默认 1 栏 `[字段列表]`）；
  - 样式与撑高：`color`（默认 `#ffffff`）、`headerBg?`、`borderColor`（默认 `#1f2937`）、`borderWidth`（默认 `1.5`）、`autoHeight?`（缺省 true）；深色模式把默认填充映射为 `#26262f`、默认边框映射为 `#45454f`，内置浅语义填充 / `headerBg` 与柔和浅边框经 `darkSurface.ts` 投影为同色相暗面与通透边框，非内置自定义彩色原样保留，正文/表头文字色始终按有效底色派生；
  - 集成标记：`groupId?`、`parentId?`。
- **能力位**：可选中、移动、缩放（`constrainResize` 守下限 `140 × 72`）、编组、参考线；`editable: false`（逐栏走自有 `plain` 会话，不经富文本通道）；不旋转、不锁比例、不可擦除。
- **Quick-Add 续建**：从类框连接点生长出同宽双空栏类框（连线开放箭头），从实体表生长出同宽 ER 表（`table_name` + `PK id : bigint`，连线 ER `1:N` 鸦爪），尺寸与样式继承源（详见 [connectors-and-routing.md](../03-render-and-interaction/connectors-and-routing.md) §6.2）。

### 2.2 布局单源与 ER 字段解析（`compartmentLayout.ts`）

`layoutCompartment(data, width, height)` 统一计算头区、构造型区、各分栏矩形、水平分割线 y 坐标及自然总高 `contentHeight`，渲染、命中与编辑框三处同源：

- **头区**：有 `stereotype` 时上方居中渲染 `«stereotype»`（11px 灰色），下方居中渲染粗体 `header`（13px）；`entity` 变体默认带浅色表头底（支持自定义 `headerBg`）。
- **`class` 正文分栏**：12px 左对齐多行文本（行高 18px），支持标准 UML 可见性前缀（`+ / - / # / ~`），外框高度大于内容高时余量分配给最后一栏。
- **`entity` 行解析约定（`parseEntityRow`）**：
  - 保持纯文本多行编辑体验（方便批量粘贴字段），渲染期逐行解析；
  - 行首匹配 `PK`、`FK`、`PK,FK` / `FK,PK`（大小写不敏感）→ 左侧绘制琥珀（PK）/ 蓝灰（FK）圆角小徽标；
  - 剩余文本按首个冒号或连续空白拆分为「字段名（左对齐）」与「类型（右对齐）」，无类型时单列左对齐。
- **自适应高度（`autoHeight`）**：编辑提交或增删分栏时按 `contentHeight` 自动更新高度并重路由锚定线；用户手动缩放后置 `autoHeight: false` 不再回缩。

### 2.3 逐栏编辑与 ActionBar

- **逐栏编辑（`compartmentEditor.ts`）**：再点已选中控件（双击第二拍）按 `hitCompartmentPart` 命中栏进入 `EditingService` `plain` 内核（`nodeKey: 'header'` 或 `'section:i'`）——`header` 单行 `Enter` 提交；`section:i` 多行 `Enter` 换行、`Cmd/Ctrl+Enter` 或点外提交、`Esc` 丢弃；编辑期隐藏对应栏画布文字防重影，编辑框透明底直接透出卡片背景与 ER 标题底纹；`section` 编辑框左右各内缩 2px、`paddingX` 为 6（`2 + 6 = 8`，保持文字水平起点并避开 1.5px 边框）；空栏保留。
- **ActionBar（`compartmentActionBar.ts`）**：提供变体切换（类 / 实体）、构造型（仅 `class`：无 / `interface` / `abstract` / `enum`）、分栏数（`class` 1~3 栏）、背景色与边框色。切换变体或减少分栏时将合并栏内容以换行并入保留栏，**绝不丢用户文本**。

## 3. 关系箭头语义与两端多重性

| 关系语义                    | 线型 | 起点箭头                             | 终点箭头                              |
| --------------------------- | ---- | ------------------------------------ | ------------------------------------- |
| UML 继承（`inherit`）       | 实线 | `none`                               | `hollow-triangle`                     |
| UML 实现（`implement`）     | 虚线 | `none`                               | `hollow-triangle`                     |
| UML 关联（`associate`）     | 实线 | `none`                               | `arrow`                               |
| UML 聚合（`aggregate`）     | 实线 | `hollow-diamond`                     | `none`                                |
| UML 组合（`compose`）       | 实线 | `diamond`                            | `none`                                |
| UML 依赖（`depend`）        | 虚线 | `none`                               | `arrow`                               |
| ER 1:1 / 1:N / 0..1:N / N:M | 实线 | `er-one` / `er-zero-one` / `er-many` | `er-one` / `er-many` / `er-zero-many` |

- 空心三角、空心菱形及 ER 带圆鸦爪均应用线尾退让，内部真正透明（暗色主题与彩色包内无白块）。
- 两端多重性（如 `1`、`0..1`、`1..*`、`0..*`）通过 `startLabel / endLabel` 表达，双击标签或由 ActionBar「文字与标签」进入 `plain` 编辑。

## 4. 工具坞入口与交互编排

- 按快捷键 `U` 或从图表库「UML 类图与 ER」组进入（`CursorMode: 'uml'`），`UmlService` 为唯一指针注册者，图表库按钮上方展开二级菜单并分三组：
  1. **图元**：类（`class`）、接口（`interface`）、ER 实体（`entity`）、包（`package`，经 `FrameService.claimCreatePreset` 租约注入无填充容器预设）；
  2. **UML 关系**：继承、实现、关联、聚合、组合、依赖（`presetOnly` 转发 `LineService`，默认 `ELBOWED`）；
  3. **ER 关系**：`1:1`、`1:N`、`0..1:N`、`N:M`。
- 离开 `'uml'` 模式或切走 `package` 时释放自身持有的 `FrameService.claimCreatePreset` 租约（`IDisposable`），不误清外部预设。
- 真实样本 `uml-class-sample`（3 类 + 1 接口 + 1 包）与 `er-sample`（3 实体表 + 1:N / N:M）纳入双平台视觉基线。
