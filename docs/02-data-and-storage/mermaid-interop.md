# Mermaid 双向导入与导出设计

## 1. 功能定位与边界

Spinth 提供**100% 本地离线**的 Mermaid 双向导入与导出能力，覆盖五类图种：

| Mermaid 图种                              | Spinth 目标控件                                               | 布局引擎                                                    |
| :---------------------------------------- | :------------------------------------------------------------ | :---------------------------------------------------------- |
| `flowchart` / `graph`（`TD/TB/LR/RL/BT`） | `SHAPE`（12 型映射）+ `FRAME`（`subgraph`）+ `LINE`           | `@dagrejs/dagre` 分层布局 + 文本尺寸前置估算                |
| `sequenceDiagram`                         | `LIFELINE`（`box`/`actor`）+ `ACTIVATION` + `LINE`            | 确定性列距/行距网格排布（复用 `lifelineGeometry` 头高单源） |
| `mindmap`                                 | `MIND_MAP`                                                    | 复用既有树布局与分支配色策略                                |
| `classDiagram`                            | `COMPARTMENT`（`variant: 'class'`）+ `LINE`（UML 箭头族）     | `@dagrejs/dagre` 分层布局 + 分栏尺寸估算                    |
| `erDiagram`                               | `COMPARTMENT`（`variant: 'entity'`）+ `LINE`（ER 基数箭头族） | `@dagrejs/dagre` 分层布局 + 分栏尺寸估算                    |

设计约束：

- **零网络、零首屏体积侵入**：`mermaid/` 子域与 `@dagrejs/dagre`、导入/导出弹窗均经动态 `import()` 按需懒加载，入口包仅导出 TypeScript 类型与 `MermaidError`。
- **单事务写 Yjs**：导入经 `DataProcessor` 单事务写入（`origin = null`），支持一步 `Cmd+Z` 撤销与 `Cmd+Shift+Z` 重做；只读模式禁止导入（抛 `MERMAID_READONLY`），允许导出。
- **安全上限与防注入**：限制源码 `256 KB`、单次导入 `500` 节点 / `1000` 连线；所有写入富文本字段的标签均经严格 HTML 实体转义。

## 2. 架构与模块分层

```text
Mermaid 文本
  │  packages/core/src/mermaid/parsers/（detect + flowchart / sequence / mindmap / class / er）
  ▼
统一中间表示 IR（packages/core/src/mermaid/ir.ts）
  │  packages/core/src/mermaid/layout/（measureNode + flowchartLayout / sequenceLayout / compartmentLayout）
  │  packages/core/src/mermaid/styleOptimizer.ts（Spinth 柔和语义 / 极简工程 / 保留原样）
  │  packages/core/src/mermaid/mapper.ts + compartmentMapper.ts
  ▼
IWidgetData[] → packages/core/src/board/api/boardMermaid.ts（单事务写 Yjs + 落点防覆盖 + 渲染帧后自动居中）
```

反向导出走对称纯函数路径：`IWidgetData[] → detectExportDiagramType → exporter/（flowchart / sequence / mindmap / compartment）→ Mermaid 源码`。

## 3. Spinth 样式优化器（Style Optimizer）

导入提供三套内置样式预设，所有浅色 hex 均命中 `shapeStyle.ts` 的 `LIGHT_SEMANTIC_BORDERS` 与 `darkSurfaceOf`，天然兼容浅色与深色双主题：

- **`semantic`（默认）**：
  - 流程图按节点语义角色着色：起止（薄荷绿 `#d1fae5` / 柔杏橙 `#ffedd5`）、判断（奶油黄 `#fef3c7`）、存储（薰衣草紫 `#ede9fe`）、IO/子流程（晴青蓝 `#cffafe` / 柔和靛蓝 `#eef2ff`）、独立步骤（云蓝 `#e8f0fb`）、子图内步骤（纯白卡片 `#ffffff`）；`subgraph` 容器采用低饱和底色轮换 + 虚线边框。
  - 类图按构造型着色表头（`interface` 薰衣草紫、`abstract` 奶油黄、`enum` 晴青蓝、`service` 薄荷绿、常规类云蓝）；ER 实体表头按柔和四色轮换。
- **`minimal`**：节点与分栏统一纯白/浅灰极简工程风格，适合打印与正式文档。
- **`preserve`**：优先保留源码中的 `style` / `classDef` 颜色与线型，缺失项以 Spinth 默认样式兜底。
- 在 `semantic` / `minimal` 下支持 `respectExplicitStyles` 开关控制是否保留源码显式颜色。

## 4. 关键契约与交互约定

- **公开 API（`BoardPublicApi` / `spinthCommands`）**：
  - `previewMermaid(source)`：只读实时解析摘要（图种、节点/关系数、warning 列表）；
  - `importMermaid(source, options)`：单事务落库；空画布在渲染帧后自动 `zoomToFit`，非空画布落于已有内容右侧留白区并平移聚焦；
  - `exportMermaid(options)`：支持 `auto` / `selection` / `all` 范围与 `includeStyles` 开关；不支持图元非破坏性跳过并回报 `WIDGET_OMITTED_ON_EXPORT`。
- **子图归属规则**：`FRAME` 遵守单层 `parentId` 归属；多层嵌套 `subgraph` 自动展平并回报 `NESTED_SUBGRAPH_FLATTENED`；子图外已声明的节点在子图内仅作为边端点引用时保持外部归属。
- **UI 入口与弹窗**：左上悬浮岛主菜单 `ProjectMenuPanel` 提供「导入 Mermaid…」「导出 Mermaid…」，弹窗经 `createPortal` 挂载至 `document.body` 并采用不透明语义背景令牌（`bg-backdrop` / `bg-surface` / `bg-canvas`）；首次打开、切换内置示例与读取 `.mmd/.md` 文件走 0ms 即时预览，仅手动编辑走 150ms 防抖。
