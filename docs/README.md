# docs — spinth 工程设计文档总索引

本目录是 spinth 的**唯一长期工程设计规格**，聚焦**功能设计、交互设计与架构设计**。所有文档均只描述当前系统事实与契约，不包含已完成的实施步骤、过程批次或历史流水账。

## 1. 首次接手阅读路径

1. [AGENTS.md](../AGENTS.md) — 仓库最高优先级开发约定、八条铁律与常用命令。
2. [01-architecture/overview.md](01-architecture/overview.md) — 产品定位、数据流铁律、两层分包与公共面边界。
3. [01-architecture/roadmap.md](01-architecture/roadmap.md) — 当前能力基线、七类常见图底座与远期边界。
4. [01-architecture/conventions.md](01-architecture/conventions.md) — 依赖方向、命名规范、技术栈、ADR 与门禁。

## 2. 按任务快速导航

| 开发/设计任务                                     | 优先阅读                                                                                                                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 数据模型、Yjs 事务、IndexedDB、Undo、存储面板     | [data-engine.md](02-data-and-storage/data-engine.md)、[collaboration-boundary.md](01-architecture/collaboration-boundary.md)                                                                                                             |
| 图片资产、纹理共享/保活、GC                       | [assets.md](02-data-and-storage/assets.md)                                                                                                                                                                                               |
| `.spinth.zip` 项目导出与导入                      | [project-file.md](02-data-and-storage/project-file.md)                                                                                                                                                                                   |
| Mermaid 双向导入导出与样式优化                    | [mermaid-interop.md](02-data-and-storage/mermaid-interop.md)                                                                                                                                                                             |
| 多标签单写者、只读门禁与接管                      | [multi-tab-and-readonly.md](02-data-and-storage/multi-tab-and-readonly.md)                                                                                                                                                               |
| PIXI 渲染、视口、点阵、PNG 导出                   | [render-engine.md](03-render-and-interaction/render-engine.md)                                                                                                                                                                           |
| 空间索引、Culling、TipTap 懒加载、包体预算        | [performance.md](03-render-and-interaction/performance.md)                                                                                                                                                                               |
| 选中、拖拽、缩放、编组、自动滚屏、渲染同步六原则  | [selection-and-transform.md](03-render-and-interaction/selection-and-transform.md)                                                                                                                                                       |
| 参考线粘滞、等间距链、网格吸附                    | [snapping-and-refline.md](03-render-and-interaction/snapping-and-refline.md)                                                                                                                                                             |
| 富文本渲染、测量引擎、统一编辑会话                | [text-and-editing.md](03-render-and-interaction/text-and-editing.md)                                                                                                                                                                     |
| 连线、锚定、正交避障、自环、箭头族、线上/两端标签 | [connectors-and-routing.md](03-render-and-interaction/connectors-and-routing.md)                                                                                                                                                         |
| 剪贴板与快捷键输入闸门                            | [clipboard-and-shortcuts.md](03-render-and-interaction/clipboard-and-shortcuts.md)                                                                                                                                                       |
| 新增控件、三件套、能力位、基础图形/橡皮           | [widget-system.md](04-widgets-and-diagrams/widget-system.md)                                                                                                                                                                             |
| 脑图与组织架构图（树形图族）                      | [tree-diagrams.md](04-widgets-and-diagrams/tree-diagrams.md)                                                                                                                                                                             |
| 容器（`FRAME`）、子元素归属与多泳道               | [containers-and-frames.md](04-widgets-and-diagrams/containers-and-frames.md)                                                                                                                                                             |
| 符号控件（`SYMBOL`）与网络拓扑图                  | [symbols-and-network.md](04-widgets-and-diagrams/symbols-and-network.md)                                                                                                                                                                 |
| 标准流程图 / UML 时序 / UML 类图与 ER / BPMN      | [flowchart.md](04-widgets-and-diagrams/flowchart.md)、[sequence-diagram.md](04-widgets-and-diagrams/sequence-diagram.md)、[uml-class-and-er.md](04-widgets-and-diagrams/uml-class-and-er.md)、[bpmn.md](04-widgets-and-diagrams/bpmn.md) |
| zustand 桥、DOM 组件、ActionBar 与主题令牌        | [ui-layer.md](05-ui-and-platform/ui-layer.md)                                                                                                                                                                                            |
| rem 字号体系、对比度与可访问性键盘协议            | [typography-and-a11y.md](05-ui-and-platform/typography-and-a11y.md)                                                                                                                                                                      |
| 测试分层、CI 门禁与双平台视觉基线                 | [testing-and-visual.md](06-engineering/testing-and-visual.md)                                                                                                                                                                            |

## 3. 完整分域目录

### `01-architecture/` — 架构、规范与路线

| 文档                                                                   | 核心主题                                                   |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| [overview.md](01-architecture/overview.md)                             | 产品定位、数据流铁律、两层分包、运行时公共面投影与调试边界 |
| [conventions.md](01-architecture/conventions.md)                       | 仓库约定、目录边界、命名规范、技术栈、ADR 与门禁           |
| [roadmap.md](01-architecture/roadmap.md)                               | 当前能力基线、七类图共享底座、挂账项与长期产品决策         |
| [collaboration-boundary.md](01-architecture/collaboration-boundary.md) | 未来协同扩展边界、Awareness 与单机断网不变量               |

### `02-data-and-storage/` — 数据引擎、资产、文件互操作与多标签

| 文档                                                                       | 核心主题                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [data-engine.md](02-data-and-storage/data-engine.md)                       | Yjs 文档结构、DataProcessor、IndexedDB 双 store、Undo、存储面板与 Replay |
| [assets.md](02-data-and-storage/assets.md)                                 | 本地内容寻址资产、纹理共享与保活池、失败重试与安全 GC                    |
| [project-file.md](02-data-and-storage/project-file.md)                     | `.spinth.zip` 格式规格 v1、导出/导入协议、安全限额与错误模型             |
| [mermaid-interop.md](02-data-and-storage/mermaid-interop.md)               | 五类 Mermaid 图种离线双向导入导出、自动布局与 Spinth 样式优化器          |
| [multi-tab-and-readonly.md](02-data-and-storage/multi-tab-and-readonly.md) | Web Locks 单写者、只读可交互面矩阵、运行时降级序列与自动接管             |

### `03-render-and-interaction/` — 渲染、性能与核心交互

| 文档                                                                               | 核心主题                                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [render-engine.md](03-render-and-interaction/render-engine.md)                     | PIXI 8 渲染管线、视口、点阵、工具状态机、空间索引与 PNG 导出              |
| [performance.md](03-render-and-interaction/performance.md)                         | 热路径优化矩阵、TipTap 富文本懒加载架构、首屏 JS 预算                     |
| [selection-and-transform.md](03-render-and-interaction/selection-and-transform.md) | 渲染同步六原则、选中/拖拽/缩放/比例锁、边缘自动滚屏、对齐分布、编组与旋转 |
| [snapping-and-refline.md](03-render-and-interaction/snapping-and-refline.md)       | 参考线粘滞手感、等间距与端部链式解析解、网格吸附优先级                    |
| [text-and-editing.md](03-render-and-interaction/text-and-editing.md)               | 三态文本、测量引擎、两级渲染、统一编辑会话与双内核 descriptor 协议        |
| [connectors-and-routing.md](03-render-and-interaction/connectors-and-routing.md)   | 连线锚定、轮廓交点、全局避障、自环、十一态箭头族、线上/两端标签、近形禁拖 |
| [clipboard-and-shortcuts.md](03-render-and-interaction/clipboard-and-shortcuts.md) | 双格式剪贴板、引用重映射、声明式快捷键与统一输入闸门                      |

### `04-widgets-and-diagrams/` — 控件体系与七类常见图专题

| 文档                                                                         | 核心主题                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [widget-system.md](04-widgets-and-diagrams/widget-system.md)                 | 控件三件套、注册表与能力位/静态特征、Trait 体系、VmEngine、基础图元与分段橡皮 |
| [tree-diagrams.md](04-widgets-and-diagrams/tree-diagrams.md)                 | 树形图族共享骨架、`TREE_KINDS` 策略、脑图与组织架构图设计及扩展指南           |
| [containers-and-frames.md](04-widgets-and-diagrams/containers-and-frames.md) | 容器 `FRAME`、单层 `parentId` 归属、级联操作、多泳道与跨图种预设              |
| [symbols-and-network.md](04-widgets-and-diagrams/symbols-and-network.md)     | 符号控件 `SYMBOL` 两段几何与内置 SVG 资产管线、网络拓扑图设计                 |
| [flowchart.md](04-widgets-and-diagrams/flowchart.md)                         | 标准流程图 ISO 5807 映射、白底黑框样式、避障/网格与断头线清理                 |
| [sequence-diagram.md](04-widgets-and-diagrams/sequence-diagram.md)           | UML 时序图：生命线、轴锚定消息、激活条随行与让位、组合片段与分隔线            |
| [uml-class-and-er.md](04-widgets-and-diagrams/uml-class-and-er.md)           | UML 类图与 ER 图：`COMPARTMENT` 分栏控件、ER 徽标解析、关系箭头与包           |
| [bpmn.md](04-widgets-and-diagrams/bpmn.md)                                   | BPMN 2.0 核心子集：事件/网关/任务角标/多泳道池/三类流型与可选校验             |

### `05-ui-and-platform/` — UI 层与设计系统

| 文档                                                                | 核心主题                                                          |
| ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| [ui-layer.md](05-ui-and-platform/ui-layer.md)                       | zustand 只读桥、DOM 组件体系、ActionBar 互斥定位、宿主令牌与契约  |
| [typography-and-a11y.md](05-ui-and-platform/typography-and-a11y.md) | rem 字号体系与护栏、语义色角色拆分、roving 键盘协议与可访问性挂账 |

### `06-engineering/` — 测试、CI 与视觉基线

| 文档                                                          | 核心主题                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| [testing-and-visual.md](06-engineering/testing-and-visual.md) | 四层测试策略、CI 分层门禁、Linux 容器化视觉基线与防假绿护栏 |

## 4. 文档维护纪律

- **只写当前设计事实**：聚焦功能设计、交互设计、架构设计与契约边界；严禁写入日期、提交哈希、PR 编号、分批实施步骤、审查/返工记录或「此前/现在/已修复」叙事。
- **原地同步**：能力变更时直接更新对应域文档；类型/zod 契约变动须与 `packages/core/src/types/` 同步。
- **进行中提案放 `specs/`**：大型需求实施前可在 [specs/](../specs/README.md) 起草过程方案；功能完成后将持久设计沉淀入本目录对应文档并删除过程提案。
- **引用锚点受门禁守护**：代码注释中引用 `docs/<domain>/<topic>.md`（及可选 `§M` 标题）由 `node scripts/check-doc-refs.mjs` 自动校验。
