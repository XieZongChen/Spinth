# Mermaid 导入与导出（含 Spinth 样式优化）需求规格

> 状态：草案（进行中提案，交付后沉淀入 `docs/` 并删除本文件）

## 1. 背景与目标

Mermaid 是工程文档、架构评审与 LLM 输出中最常见的文本图表格式，但原生 Mermaid 源码通常不包含视觉样式（或仅含零散 `style`/`classDef`），直接转成画布图元往往节点单一、排版松散、观感粗糙。

本需求为 spinth 增加**本地离线、双向的 Mermaid 导入与导出能力**，核心目标：

1. **导入即美观**：将无样式的 Mermaid 源码解析为 spinth 原生专业控件（而非退化为普通矩形），通过确定性自动布局与 **Spinth 样式优化器** 自动套用当前项目的柔和语义色板与图设计规范，导入即可获得高质量视觉呈现。
2. **原生可编辑**：导入产物完全是标准 Yjs 控件数据，支持全部原生交互（拖拽、缩放、连线避障重路由、ActionBar 改样式、一步 `Cmd+Z` 撤销、深浅双主题自动适配）。
3. **可逆导出**：支持将当前选区或整张画布反向导出为标准 Mermaid 文本，便于粘贴回 Markdown / 文档系统。
4. **守住单机与性能边界**：100% 浏览器本地离线运行，不依赖服务端或网络；模块按需动态 `import()` 懒加载，不影响首屏 JS 体积预算。

### 明确非目标（当前阶段）

- **不引入 AI 推理作为主路径**：不接入云端大模型，不在前端打包端侧 AI 权重（详见 §2）。
- **不引入 `mermaid` 运行时 SVG 渲染器**：不通过解析 Mermaid 渲染出的 SVG 来反推图形，避免重型依赖与样式耦合。
- **不覆盖全部冷门图种**：暂不支持 Gantt、Pie、GitGraph、XYChart、Quadrant、Timeline 等与当前七类图控件无直接映射的图种。

---

## 2. 技术路线拍板：为什么用确定性管线而非 AI 算子

| 维度               | 确定性编译管线（推荐）                              | 本地端侧 AI 算子（WASM/WebGPU）       | 云端大模型                   |
| :----------------- | :-------------------------------------------------- | :------------------------------------ | :--------------------------- |
| 离线可用与单机铁律 | 100% 离线，零网络依赖                               | 需首次下载数 MB~数十 MB 权重          | 破坏单机离线边界，需账号/Key |
| 样式一致性         | 严格命中 Spinth 10 色语义色板与 `resolveShapeStyle` | 输出具概率性，难严格遵守 Design Token | 同左，且受 Prompt 漂移影响   |
| 几何布局质量       | 成熟分层/网格/树布局，无重叠、可精确控距            | 不擅长精确像素坐标布局                | 坐标幻觉严重                 |
| 响应速度与体积     | 1~15ms，懒加载体积可控                              | 首次加载重，移动端受内存/显存限制     | 秒级延迟                     |
| 可测性与回归       | 纯函数可 100% 单测覆盖                              | 难做确定性断言                        | 难做确定性断言               |

**架构决策**：

- **主路径**：采用纯确定性的 **5 阶段转换管线**（`Parser → Mapper → Auto Layout → Style Optimizer → Yjs Commit`）。
- **未来扩展口**：在 `Style Optimizer` 前预留可选的 `roleResolver?: (ir) => Record<string, SemanticRole>` 接口；若未来需要“对无形状提示的纯方框流程图做语义打标”，可通过该扩展口接入可选的外部异步能力，最终渲染依然交回同一套确定性样式规则。

---

## 3. 支持范围与分期规划

| 阶段            | 支持图种                                  | Spinth 目标控件                    | 核心能力                                                                    |
| :-------------- | :---------------------------------------- | :--------------------------------- | :-------------------------------------------------------------------------- |
| **一期（MVP）** | `flowchart` / `graph`（`TD/TB/LR/RL/BT`） | `SHAPE` + `FRAME` + `LINE`         | 双向导入导出、分层自动布局、3 套样式预设、导入/导出弹窗                     |
| **一期（MVP）** | `sequenceDiagram`                         | `LIFELINE` + `ACTIVATION` + `LINE` | 双向导入导出、确定性时序网格排布、激活条自动绑定                            |
| **一期（MVP）** | `mindmap`                                 | `MIND_MAP`                         | 双向导入导出、复用现有树模型与树布局                                        |
| **二期**        | `classDiagram`、`erDiagram`               | `COMPARTMENT` + `LINE`             | 双向导入导出、复用 UML/ER 箭头族与分栏控件                                  |
| **二期**        | 体验增强                                  | 全局                               | 剪贴板粘贴自动识别 Mermaid 代码块、嵌套 `subgraph` 优化、自定义样式精细保留 |

---

## 4. 模块分层与架构边界

严格遵循 `app → react → core` 单向依赖与“所有写操作只写 Yjs”铁律：

```text
packages/core/src/
├── types/
│   └── mermaid.ts                  # TS 接口 + zod schema（接口先行）
├── mermaid/                        # 独立子域（按需 dynamic import 懒加载）
│   ├── ir.ts                       # 统一中间图模型（IR）
│   ├── parsers/
│   │   ├── detect.ts               # 图种识别与 Markdown 代码块剥离
│   │   ├── flowchartParser.ts      # flowchart / graph 解析
│   │   ├── sequenceParser.ts       # sequenceDiagram 解析
│   │   ├── mindmapParser.ts        # mindmap 解析
│   │   ├── classParser.ts          # （二期）classDiagram 解析
│   │   └── erParser.ts             # （二期）erDiagram 解析
│   ├── layout/
│   │   ├── measureNode.ts          # 文本宽高估算（对齐 Spinth 排版）
│   │   ├── flowchartLayout.ts      # 分层 DAG 布局 + Frame 包围盒 + 锚点选边
│   │   └── sequenceLayout.ts       # 生命线列距 / 消息行距 / 激活条纵轴排布
│   ├── styleOptimizer.ts           # Spinth 样式规则引擎（语义/极简/保留原样）
│   ├── mapper.ts                   # IR + Layout + Style → IWidgetData[]
│   ├── exporter/
│   │   ├── detectDiagram.ts        # 从选中/整图控件反推导出图种
│   │   ├── flowchartExporter.ts
│   │   ├── sequenceExporter.ts
│   │   ├── mindmapExporter.ts
│   │   └── index.ts
│   └── index.ts                    # parse / import / export 编排入口
└── board/api/
    ├── boardMermaid.ts             # BoardSDK 门面：校验只读、单事务落库、选区聚焦
    └── boardPublicApi.ts           # allowlist 注册 importMermaid / exportMermaid

packages/react/src/
└── commands / bridge               # 透传 spinthCommands.importMermaid / exportMermaid

packages/app/src/
├── MermaidImportModal.tsx          # 导入弹窗（懒加载）
├── MermaidExportModal.tsx          # 导出弹窗（懒加载）
└── ProjectMenuPanel.tsx            # 顶栏项目菜单入口
```

### 依赖选型与懒加载约束

- **解析器**：采用轻量手写递归下降/行级状态机解析器（无重型运行时依赖、对中文节点名与常见宽松语法友好、报错可精确到行号）。
- **流程图布局引擎**：引入轻量 DAG 分层布局库（如 `@dagrejs/dagre`），且**仅在 `packages/core/src/mermaid/layout/flowchartLayout.ts` 内引用**，随 `mermaid/` 子域整体经动态 `import()` 懒加载，保证首屏主包零增量。

---

## 5. 公共接口与类型契约

在 `packages/core/src/types/mermaid.ts` 先行定义：

```ts
export type MermaidDiagramType = 'flowchart' | 'sequence' | 'mindmap' | 'class' | 'er';

export type MermaidStylePreset = 'semantic' | 'minimal' | 'preserve';

export type MermaidDirection = 'TD' | 'TB' | 'LR' | 'RL' | 'BT';

export type MermaidWarningCode =
  | 'UNSUPPORTED_SYNTAX_SKIPPED' // 跳过不支持的指令（如 click/linkStyle/note 复杂语法）
  | 'NESTED_SUBGRAPH_FLATTENED' // 多层 subgraph 按 Spinth 单层 Frame 约束展平
  | 'EXPLICIT_STYLE_IGNORED' // 用户选择强制覆盖时忽略了源码 style/classDef
  | 'WIDGET_OMITTED_ON_EXPORT' // 导出时跳过 Mermaid 无法表达的控件（如 PEN/IMAGE/STICKY）
  | 'MIXED_DIAGRAM_FALLBACK'; // 混排画布降级按 flowchart 导出

export interface IMermaidWarning {
  code: MermaidWarningCode;
  line?: number;
  detail?: string;
}

export interface IMermaidImportOptions {
  /** 样式优化预设，默认 'semantic' */
  stylePreset?: MermaidStylePreset;
  /** 当 stylePreset !== 'preserve' 时，是否保留源码中显式书写的 style/classDef 颜色，默认 true */
  respectExplicitStyles?: boolean;
  /** 覆写 flowchart 布局方向；缺省使用源码声明方向（源码未声明默认 TD） */
  directionOverride?: MermaidDirection;
  /** 导入后是否自动选中并聚焦视口，默认 true */
  focusAfterImport?: boolean;
}

export interface IMermaidImportResult {
  diagramType: MermaidDiagramType;
  createdIds: string[];
  nodeCount: number;
  edgeCount: number;
  warnings: IMermaidWarning[];
}

export interface IMermaidExportOptions {
  /** 导出范围：当前选区或整个画布，默认 'auto'（有选区导选区，无选区导整图） */
  scope?: 'auto' | 'selection' | 'all';
  /** 是否在导出结果中附带 style/classDef 样式声明，默认 false（输出干净标准 Mermaid） */
  includeStyles?: boolean;
}

export interface IMermaidExportResult {
  diagramType: MermaidDiagramType;
  code: string;
  exportedCount: number;
  omittedCount: number;
  warnings: IMermaidWarning[];
}
```

### 错误码与安全上限

- 错误码（`MermaidError.code`，UI 侧按 code 映射中文提示，同 `projectFile.ts` 约定）：
  - `MERMAID_EMPTY_INPUT`：输入为空或未提取到有效代码
  - `MERMAID_UNSUPPORTED_DIAGRAM`：不支持的图种声明
  - `MERMAID_SYNTAX_ERROR`：语法无法解析（附 `line`）
  - `MERMAID_LIMIT_EXCEEDED`：超过安全阈值
  - `MERMAID_READONLY`：当前处于只读模式，禁止导入写入
- 安全上限（防恶意/异常大文本卡死主线程）：
  - 源码最大字节：`256 KB`
  - 单次导入最大节点数：`500`
  - 单次导入最大边/消息数：`1000`

### 公共面挂载

在 `BoardCommands` 与 `BOARD_PUBLIC_MEMBERS` 中新增：

- `importMermaid(source: string, options?: IMermaidImportOptions): Promise<IMermaidImportResult>`
- `exportMermaid(options?: IMermaidExportOptions): Promise<IMermaidExportResult>`

---

## 6. Mermaid ↔ Spinth 控件映射规范

### 6.1 Flowchart（一期）

#### 节点形状映射（对齐 `ShapeTypeSchema` 20 型单源清单）

| Mermaid 语法                | 语义角色        | Spinth `shapeType`    | 默认角色分类（供样式优化器） |
| :-------------------------- | :-------------- | :-------------------- | :--------------------------- |
| `A[文本]`                   | 常规步骤        | `rect`                | `process`                    |
| `A(文本)`                   | 圆角步骤        | `round-rect`          | `process`                    |
| `A([文本])`                 | 起止胶囊        | `stadium`             | `terminal`                   |
| `A((文本))` / `A(((文本)))` | 圆形起止/连接点 | `ellipse`             | `terminal`                   |
| `A{文本}`                   | 条件判断        | `diamond`             | `decision`                   |
| `A{{文本}}`                 | 预处理/准备     | `hexagon`             | `decision`                   |
| `A[(文本)]`                 | 数据库/存储     | `eng-database`        | `storage`                    |
| `A[[文本]]`                 | 子流程          | `predefined-process`  | `subprocess`                 |
| `A[/文本/]`                 | 输入/输出       | `parallelogram-right` | `io`                         |
| `A[\文本\]`                 | 反向输入/输出   | `parallelogram-left`  | `io`                         |
| `A[/文本\]`                 | 手动操作        | `trapezoid-up`        | `process`                    |
| `A[\文本/]`                 | 手动输入        | `trapezoid-down`      | `process`                    |

- 未声明形状的裸节点（如仅在边中出现的 `A --> B`）默认映射为 `round-rect`（对齐 Spinth 流程图默认卡片风格）。
- 节点内文本转为标准单段/多段安全 HTML（转义 `<`/`>`/`&`，将 `<br/>` / `\n` 转为换行），并开启 `autoHeight: true`。

#### 连线映射（对齐 `LineSchema`）

| Mermaid 边语法 | `lineType` | `dashed` | `strokeWidth` | `startArrow`             | `endArrow`      |
| :------------- | :--------- | :------- | :------------ | :----------------------- | :-------------- |
| `-->`          | `ELBOWED`  | `false`  | `1.5`         | `none`                   | `arrow`         |
| `---`          | `ELBOWED`  | `false`  | `1.5`         | `none`                   | `none`          |
| `-.->`         | `ELBOWED`  | `true`   | `1.5`         | `none`                   | `arrow`         |
| `-.-`          | `ELBOWED`  | `true`   | `1.5`         | `none`                   | `none`          |
| `==>`          | `ELBOWED`  | `false`  | `2.5`         | `none`                   | `solid`         |
| `<-->`         | `ELBOWED`  | `false`  | `1.5`         | `arrow`                  | `arrow`         |
| `--o` / `o--o` | `ELBOWED`  | `false`  | `1.5`         | `none` / `hollow-circle` | `hollow-circle` |

- 边标签（`|标签|` 或 `-- 标签 -->`）写入 `LINE.text`，`textRatio: 0.5`。
- 每条连线写入 `startNodeId` / `endNodeId` 与推导出的 `startJoin` / `endJoin`，落库后由 `LINE` 路由引擎自动计算正交避障路径。

#### 子图映射（`subgraph` → `FRAME`）

- 顶层 `subgraph id [标题]` 映射为 `FRAME`（`title` 为标题、`headerSide: 'top'`），内部节点的 `parentId` 指向该 `FRAME.id`，`FRAME` 的 `zOrder` 位于所有子节点之前。
- 依据 Spinth 容器单层归属约束（`FRAME` 不支持嵌套），若 Mermaid 存在多层嵌套 `subgraph`，子层展平为同级节点归属到最内层或顶层容器，并发出 `NESTED_SUBGRAPH_FLATTENED` warning。

### 6.2 Sequence Diagram（一期）

| Mermaid 语法            | Spinth 控件与字段                                                                           |
| :---------------------- | :------------------------------------------------------------------------------------------ |
| `participant A as 网关` | `LIFELINE`（`label: '网关'`, `head: 'box'`）                                                |
| `actor U as 用户`       | `LIFELINE`（`label: '用户'`, `head: 'actor'`）                                              |
| `activate A` / `->>+A`  | `ACTIVATION`（`lifelineId: A.id`，纵坐标起止按消息行号推算）                                |
| `A->>B: 请求`           | `LINE`（`lineType: 'STRAIGHT'`, `dashed: false`, `endArrow: 'solid'`, `textSide: 'above'`） |
| `B-->>A: 响应`          | `LINE`（`lineType: 'STRAIGHT'`, `dashed: true`, `endArrow: 'arrow'`, `textSide: 'above'`）  |
| `A->B: 异步` / `A-->B`  | `LINE`（`lineType: 'STRAIGHT'`, `dashed: false/true`, `endArrow: 'none'` 或 `'arrow'`）     |
| `A->>A: 自调用`         | `LINE`（`lineType: 'ELBOWED'` 右侧回折 4 点折线 + `textSide: 'above'`）                     |

- 不在 `participant` 中显式声明但在消息中出现的参与者，按首次出现顺序自动补建 `LIFELINE`。
- `LIFELINE` 与 `ACTIVATION` 严格不写 `parentId`（遵守时序图不进容器的域约束）。

### 6.3 Mindmap（一期）

- 解析缩进层级为 `MIND_MAP.root` 递归树 JSON（节点文本、子节点数组）。
- 根节点下的一级子节点自动均匀分配 `direction: 'right' | 'left'`（或少于等于 4 个分支时统一向右，超过 4 个左右均衡分布），完全复用 `MIND_MAP` 既有树布局与分支配色策略。

### 6.4 Class / ER Diagram（二期）

- `classDiagram`：`class Foo { ... }` → `COMPARTMENT`（`variant: 'class'`、`stereotype` 提取自 `<<interface>>` 等、`sections: [fieldsText, methodsText]`）；继承/实现/组合/聚合/依赖关系分别映射 `LINE` 的 `hollow-triangle`、`diamond`、`hollow-diamond`、`arrow` + `dashed`。
- `erDiagram`：`ENTITY { type name PK }` → `COMPARTMENT`（`variant: 'entity'`、`sections: [attributesText]`）；基数符号（`||`, `o|`, `}|`, `}o`）精确映射 `LineArrowSchema` 中已有的 `er-one`、`er-zero-one`、`er-many`、`er-zero-many`。

---

## 7. Spinth 样式优化器（Style Optimizer）

样式优化器是“无样式 Mermaid 导入后依然好看”的核心模块，作为独立纯函数 Pass 运行在 `Mapper` 之前。所有色值严格复用 `shapeStyle.ts` 中的柔和语义色板（`LIGHT_SEMANTIC_BORDERS` 与 `darkSurfaceOf` 已有映射），从而**天然兼容浅色与深色双主题**，无需额外维护两套色表。

### 7.1 三套内置样式预设

#### 1. `semantic`（默认：Spinth 柔和语义风）

- **Flowchart 角色配色表**：
  - `terminal`（起止节点，或无形状声明时入度为 0 的起点 / 出度为 0 的终点）：
    - 起点：薄荷绿 `color: '#d1fae5'`（自动派生柔和边框 `#6ee7b7`）
    - 终点：柔杏橙 `color: '#ffedd5'`（自动派生柔和边框 `#fdba74`）
  - `decision`（菱形 / 六边形判断节点）：奶油黄 `color: '#fef3c7'`（边框 `#fcd34d`）
  - `storage`（数据库 / 文件 / 文档）：薰衣草紫 `color: '#ede9fe'`（边框 `#c4b5fd`）
  - `io` / `subprocess`：晴青蓝 `color: '#cffafe'`（边框 `#67e8f9`）
  - `process`（常规步骤）：
    - 独立节点：云蓝 `color: '#e8f0fb'`（边框 `#93c5fd`）
    - 位于 `subgraph` 内的常规节点：纯白卡片 `color: '#ffffff'`（边框 `#cbd5e1`），与容器底色形成清晰层次
- **Flowchart 容器（`FRAME`）**：
  - 多个 `subgraph` 在柔和低饱和底色组中轮换：`#f8fafc`（暖云灰）、`#eff6ff`（极浅云蓝）、`#ecfdf5`（极浅薄荷）、`#f5f3ff`（极浅薰衣草），配 `borderStyle: 'dashed'`、`borderWidth: 1.5`。
- **统一细节**：
  - `SHAPE` 不强写 `borderColor`（除非 `respectExplicitStyles` 保留源码自定义色），让 `resolveShapeStyle` 按填充色自动派生柔和语义边框与深色主题配对色；
  - 默认 `borderWidth: 1.5`、`fontSize: 14`，文字色不强写，走 `defaultTextColorForFill` 自动满足 WCAG AA 对比度；
  - `LINE` 统一 `color: '#64748b'`、`strokeWidth: 1.5`（加粗线 `2.5`）。

#### 2. `minimal`（极简工程风）

- 所有 `SHAPE` 统一纯白底 `#ffffff` + `#cbd5e1` 边框，仅保留 `terminal`（`#f1f5f9`）与 `decision`（`#fffbeb`）极轻视觉区分；
- `FRAME` 使用 `fill: 'none'` + 虚线边框 `#94a3b8`；
- 适合正式架构文档、黑白打印或高密度复杂流程图。

#### 3. `preserve`（保留原样）

- 优先应用 Mermaid 源码中的 `style` / `classDef`（`fill`、`stroke`、`stroke-width`、`stroke-dasharray`、`color`）；
- 未指定样式的节点回落到 Spinth 默认 `round-rect` 样式（`#e8f0fb`），保证不出现丑陋黑框或不可读对比度。

### 7.2 显式样式与预设的优先级规则

- 当 `stylePreset` 为 `'semantic'` 或 `'minimal'` 且 `respectExplicitStyles === true`（默认）时：源码中显式书写的 `style A fill:#xxx` 会覆写对应节点的颜色字段，其余未声明样式的节点走预设美化。
- 当 `respectExplicitStyles === false` 时：忽略源码内联颜色，全部强制统一为所选 Spinth 预设，并发出 `EXPLICIT_STYLE_IGNORED` warning。

---

## 8. 自动布局与画布落点规范

### 8.1 文本尺寸预估（`measureNode.ts`）

布局前先按内容计算节点真实尺寸，避免导入后文字溢出或框体过空：

- 按字素宽度估算（CJK 字符按 `1em`、ASCII 字符按 `0.58em`），结合默认字号 `14px` 与内边距（`paddingX = 24`, `paddingY = 16`）自动折行（单行宽度上限 `240px`）；
- 菱形 `diamond` 按内接矩形系数放大（`width *= 1.35`, `height *= 1.35`），保证文字位于菱形安全区；
- 钳制最小尺寸：常规形状 `>= 120×56`，起止胶囊 `>= 112×48`，菱形 `>= 136×76`。

### 8.2 分图种布局参数

- **Flowchart（分层 DAG）**：
  - 间距默认值：`nodesep = 48`、`ranksep = 72`、`edgesep = 24`；
  - 按 `direction`（`TD/TB`、`BT`、`LR`、`RL`）推导默认锚点面：
    - `TD/TB`：正向边 `bottom → top`，回边（目标层级 ≤ 源层级）优先 `right → right` 或 `left → left`；
    - `LR`：正向边 `right → left`，回边优先 `bottom → bottom`；
  - `FRAME` 包围盒 = 归属子节点联合 bbox 外扩 `padding = { top: 48, right: 28, bottom: 28, left: 28 }`（顶部预留标题带高度）。
- **Sequence Diagram**：
  - 生命线头宽 `132px`（文字超长时按需加宽），水平中心距 `240px`（若存在长消息标签则动态拉宽相邻列距）；
  - 首条消息起于生命线头下方 `44px`，相邻消息纵间距 `56px`；
  - 生命线总高 = 末条消息 `y + 64px`；激活条宽按 `ACTIVATION` 常量，纵坐标贴合触发与结束消息。
- **Mindmap**：
  - 仅落盘 `MIND_MAP` 树根位置，节点相对坐标完全交由现有树布局引擎计算。

### 8.3 画布落点策略

- **空画布**：将导入图整体居中放置在世界坐标 `(0, 0)` 附近，并调用 `zoomToFit`。
- **非空画布**：计算当前画布所有已有元素的联合 bbox，将新导入图放置于其右侧 `x = existingMaxX + 120`、顶部对齐 `y = existingMinY`（若导入结果较小且视口中心为空白区，也可落于视口中心），绝不覆盖已有内容；落库后选中所有新创建元素并平移/缩放视口使其完整可见。

---

## 9. 反向导出规范（Spinth → Mermaid）

1. **图种自动识别（`detectDiagram.ts`）**：
   - 目标集合仅含 `MIND_MAP`（单棵树）→ 导出 `mindmap`；
   - 目标集合含 `LIFELINE` → 导出 `sequenceDiagram`（按生命线 `x` 排序生成 `participant`，按消息 `LINE` 的 `y` 升序生成消息语句与 `activate`/`deactivate`）；
   - （二期）目标集合以 `COMPARTMENT` 为主 → 按 `variant` 导出 `classDiagram` 或 `erDiagram`；
   - 其余情况（`SHAPE` + `LINE` + `FRAME`）→ 导出 `flowchart`（依据连线主方向自动判断 `TD` 或 `LR`）。
2. **ID 规范化与确定性输出**：
   - 将内部随机 `id` 映射为可读短 ID（`N1`, `N2`, ... 或安全化后的节点前缀），按空间位置（`y` 优先或拓扑序）稳定排序，保证同一张图多次导出文本一致。
3. **非破坏性降级提示**：
   - 画布中存在 Mermaid 无法表达的元素（`PEN`、`IMAGE`、`STICKY`、独立 `TEXT`、`SYMBOL` 等）时，不报错中断，而是跳过并在 `IMermaidExportResult.warnings` 中返回 `WIDGET_OMITTED_ON_EXPORT` 与跳过数量，UI 侧清晰提示用户。

---

## 10. 交互与 UI 集成

- **入口位置**：
  - 顶栏 `ProjectMenuPanel`（左上项目菜单）增加分隔区与「导入 Mermaid…」「导出 Mermaid…」两项；
  - 画布右键菜单（有选中图元时）增加「导出选中为 Mermaid」。
- **导入弹窗（`MermaidImportModal`，按需懒加载）**：
  - 支持直接粘贴源码，或点击/拖入 `.mmd` / `.md` 文件（`.md` 自动提取首个 ` ```mermaid ` 代码块）；
  - 内置 3 个一键示例（流程图 / 时序图 / 思维导图）方便体验；
  - 提供「样式风格」分段选择（柔和语义 / 极简工程 / 保留原样）与「保留源码自定义色」开关；
  - 输入防抖（200ms）后实时本地校验并显示解析摘要（图种、节点数、边数、warning 列表或精确到行的语法错误提示）；
  - 遵循现有无障碍规范（`UI_MODAL_ATTR`、`Esc` 关闭、焦点回归）。
- **导出弹窗（`MermaidExportModal`，按需懒加载）**：
  - 范围切换（当前选区 / 整个画布）、开关「附带样式定义」；
  - 只读等宽代码预览区 + 「复制代码」「下载 `.mmd`」按钮 + 降级 warning 提示栏。

---

## 11. 事务、撤销、只读与安全不变量

- **单事务落库**：`importMermaid` 将所有生成的控件（`FRAME`、`SHAPE`/`LIFELINE`/`ACTIVATION`/`MIND_MAP`、`LINE`）在单次 `DataProcessor` 事务中写入 Yjs（`origin = null`），用户按一次 `Cmd+Z` 即可完整撤销整次导入。
- **只读门禁**：`editable === false` 时拒绝导入并抛 `MERMAID_READONLY`（同时通知 `editBlocked$`）；导出为纯读操作，在只读模式下保持可用。
- **零 DOM/XSS 风险**：所有从 Mermaid 文本解析出的节点标签在写入 `SHAPE.text` / `LINE.text`（HTML 字段）前必须经过严格的 HTML 实体转义，禁止原样透传任意 HTML 标签或事件属性。

---

## 12. 实施拆分与验收清单

### 实施顺序（严格遵循接口先行 → 纯逻辑 → 接线 → UI → 验证）

1. **契约层**：新增 `packages/core/src/types/mermaid.ts`（TS + zod）并从 `types/index.ts` 导出。
2. **解析与 IR**：实现 `ir.ts`、`detect.ts` 及一期三类 Parser（`flowchart` / `sequence` / `mindmap`）+ 完整单测。
3. **布局与样式优化**：实现 `measureNode.ts`、`flowchartLayout.ts`、`sequenceLayout.ts`、`styleOptimizer.ts`、`mapper.ts` + 单测（覆盖三套预设、防重叠断言、XSS 转义）。
4. **导出引擎**：实现 `exporter/` 三类图导出 + 导入导出 Round-trip 单测。
5. **Core 门面与公开面**：新增 `boardMermaid.ts`，注册 `BOARD_PUBLIC_MEMBERS`，接入动态 `import()` 懒加载与单事务落库 + 桩测试（含撤销与只读门禁）。
6. **React & App UI**：透传 `spinthCommands`，实现懒加载的 `MermaidImportModal` / `MermaidExportModal` 并接入 `ProjectMenuPanel` 与右键菜单。
7. **验证与文档沉淀**：补齐 Playwright E2E，跑通 `pnpm verify` 与首屏体积预算校验；功能交付后沉淀至 `docs/` 并清理本提案文件。

### 验收标准

- [ ] 导入标准 `flowchart`（含多种形状、`subgraph`、带标签连线）后，节点无重叠、自动套用 Spinth 柔和语义色板、连线正交避障、深浅双主题均清晰可读。
- [ ] 导入 `sequenceDiagram`（含 `actor`/`participant`、`activate`、虚实消息）后，生命线、激活条与消息连线绑定正确，拖拽生命线时激活条与消息正常跟随。
- [ ] 导入 `mindmap` 后，生成原生 `MIND_MAP` 控件，支持 `Tab`/`Enter` 原生编辑与折叠。
- [ ] 导入后按一次 `Cmd+Z` 可完整撤回，按 `Cmd+Shift+Z` 可重做。
- [ ] 导出上述三类图生成的 Mermaid 文本语法合法，且重新导入后拓扑结构等价；存在不支持控件时给出明确 warning 而不崩溃。
- [ ] 多标签只读态下禁止导入、允许导出；首屏 JS 体积无回归；`pnpm verify` 全绿。
