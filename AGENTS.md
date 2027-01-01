# AGENTS.md — spinth 开发约定

> 本文件是 AI 助手与人类开发者在 spinth 仓库工作的最高优先级约定。
> 与代码冲突时，以本文件与 `docs/` 为准；修改本文件需人类确认。

## 项目是什么

spinth 是一个**本地优先的白板、思维导图与常见图编辑器**。当前阶段只做单机版：文档、
撤销历史和图片资产保存在浏览器，不依赖服务端、账号或网络。

核心架构一句话：**所有写操作只写 Yjs；所有渲染只订阅 Yjs。**

## 仓库结构

```text
packages/core    @spinth/core    框架无关 SDK（PIXI 8 + Yjs）
packages/app     @spinth/app     Vite + React 19 应用（zustand 只读镜像 + DOM UI + 应用壳）
docs/            分域工程设计文档（功能设计 / 交互设计 / 架构设计）
specs/           仅放进行中的大型需求提案（交付后沉淀入 docs/ 并清理）
```

当前没有 `packages/server`。协同是后置能力，不属于本阶段。

## 常用命令

```bash
pnpm install
pnpm dev
pnpm build
pnpm test
pnpm test:coverage
pnpm test:e2e
pnpm lint
pnpm typecheck
pnpm hygiene
pnpm verify
pnpm verify:fast
pnpm verify:log
```

代码提交前必须全绿：`pnpm verify`（全量：静态快检 + lint + prettier + typecheck + `pnpm test`（根 vitest 全部 projects）+ build），日常快速自检可用 `pnpm verify:fast`（相对上游分支的增量门禁）。
跑门禁用 `pnpm verify:log`（或 `set -o pipefail`）——裸 `pnpm verify | tail` 会用 tail 的
退出码掩盖红测试；`pre-push` 钩子按改动范围分发：纯 `.md` 推送走文档快检（`hygiene + doc-refs + prettier`），常规代码改动走增量门禁（`vitest related` 相关单测 + 缓存化 lint/typecheck + 按需构建），依赖/配置/门禁改动或新分支回退全量；全量乱序单测与覆盖率阈值由 CI 兜底。
Node >= 24，pnpm 11.28.5。

## 八条铁律

1. **文档即规格**：实现前先读对应 `docs/` 域文档；实现与文档不一致时先改文档或说明理由。
2. **接口先行**：先在 `packages/core/src/types/` 写 TS interface + zod schema。
3. **数据流铁律**：禁止绕过 Yjs 直接改 VM/PIXI；拖拽/缩放只允许视觉预览，松手必须经 Model 写回。
4. **显式依赖**：构造函数注入，在组合根按顺序手工装配，生命周期由 LifetimeScope 按创建逆序释放；控件 Model/Vm 经类型化工厂（createModelFactory / createVmFactory）创建；服务间通知走 rx 流、询问走构造注入的窄接口；禁止装饰器 DI、服务定位器（运行时按 token 取依赖）、构造后补线与全局单例。
5. **单文件单职责**：非测试代码目标 < 600 行，超过就拆 Service/Vm/工具；测试文件按文件/功能域拆分，不套用 600 行上限。
6. **测试护栏**：纯逻辑有 vitest；编排有桩测试；整机链路有 Playwright。代码提交前 `pnpm verify`，改交互补跑 `pnpm test:e2e`。
7. **新增控件 = 三件套**：widgets/<name>/ 下 xxxModel.ts + xxxVm.ts + xxxService.ts (+ xxxActionBar.ts) + WIDGET_REGISTRY / WIDGET_RUNTIME 注册；无持久化模型的纯工具/复合工具放 tools/<name>/；跨控件横向能力抽入 traits/*Trait.ts；不改 dataEngine/vmEngine。
8. **单机优先**：启动主路径不启用服务端、账号或远端同步；协同相关代码不得进入默认启动路径。本地文档必须能离线编辑、刷新恢复。

## 渲染同步铁律

拖拽/缩放系列 bug 的六条规则：跟随框绝对定位禁止增量累加 / setState 先渲染后广播 /
交互数学无隐式跨帧状态（会话状态由 Service 显式传参）/ 几何读取缩放感知 /
松手落库用最后一帧输出 / 交互几何 per-type 契约（详见 [selection-and-transform.md](docs/03-render-and-interaction/selection-and-transform.md)）。
回归测试：`renderSync.test.ts`、`adsorber.test.ts`、`refLineService.test.ts`。
违反任何一条 = 重做。

## 代码风格

- TS strict（含 `noUncheckedIndexedAccess`）。
- 文件：横向能力统一 traits/*Trait.ts（仅限 traits/）；纵向与平台常驻协调类统一 xxxService.ts（禁用 Controller / Manager / Coordinator），视图 xxxVm.ts，模型 xxxModel.ts，无状态操作纯函数 xxxOps.ts；接口 I 前缀；rx 流 $ 后缀；常量 UPPER_SNAKE。
- 注释只陈述**当前事实**与“为什么”（不变量、边界条件、时序契约、算法出处），不复述“是什么”；禁止写迁移/重构叙事（“自 xx 迁出/迁入”“随迁”“迁移前”“此前……”“末尾追加”）、过程编号（`Step N` / `Batch N` / 批次轮次）与日期，历史由 git 提交信息承载并由 `pnpm hygiene` 拦截。
- 提交信息：`feat|fix|docs|refactor|test|chore: 中文描述`（带 `-s` DCO 签名）。

## 文档迭代与仓库卫生

- `docs/` 只写**当前事实**（功能设计、交互设计、架构设计与边界）；不写日期、提交哈希、PR 编号、实施步骤、审查/返工流水账，也不追加“此前/现在/已修复”叙事。历史由 git 提交信息承载。
- 修改能力时**直接改写对应段落**，不新增变更记录；文档与代码不一致时先改文档。
- `specs/` 仅存放**进行中**的大型需求提案（`specs/<功能名>.md`）；功能完成后将持久设计沉淀入 `docs/` 并删除该临时提案，不长期留存过程废话。
- `specs/` **不豁免隐私与来源要求**：本机路径、用户名、邮箱、密钥由通用规则拦截；其他项目名称等来源信息由本机 `.hygiene.local.json` 的拒绝词拦截（名称不入库）。
- 代理计划、评审草稿与 `HANDOFF*` / `*handoff*` 不入库：只保留在本机，写本机 `.git/info/exclude`，由 `pnpm hygiene` 拦截。
- `pnpm install` 会安装 `pre-commit`（staged 卫生）与 `pre-push`（纯文档快检 / 常规改动增量门禁 / 配置改动或新分支全量）钩子；已有自定义钩子不会被覆盖。

## docs 索引

完整阅读路径与任务导航见 [docs/README.md](docs/README.md)；代码注释引用的 `docs/<domain>/<topic>.md`（及可选 `§M`）必须存在并由 `scripts/check-doc-refs.mjs` 守护。

| 领域目录                     | 包含文档                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `01-architecture/`           | [overview](docs/01-architecture/overview.md)、[conventions](docs/01-architecture/conventions.md)、[roadmap](docs/01-architecture/roadmap.md)、[collaboration-boundary](docs/01-architecture/collaboration-boundary.md)                                                                                                                                                                                                                                                                                                                                 |
| `02-data-and-storage/`       | [data-engine](docs/02-data-and-storage/data-engine.md)、[assets](docs/02-data-and-storage/assets.md)、[project-file](docs/02-data-and-storage/project-file.md)、[mermaid-interop](docs/02-data-and-storage/mermaid-interop.md)、[multi-tab-and-readonly](docs/02-data-and-storage/multi-tab-and-readonly.md)                                                                                                                                                                                                                                           |
| `03-render-and-interaction/` | [render-engine](docs/03-render-and-interaction/render-engine.md)、[performance](docs/03-render-and-interaction/performance.md)、[selection-and-transform](docs/03-render-and-interaction/selection-and-transform.md)、[snapping-and-refline](docs/03-render-and-interaction/snapping-and-refline.md)、[text-and-editing](docs/03-render-and-interaction/text-and-editing.md)、[connectors-and-routing](docs/03-render-and-interaction/connectors-and-routing.md)、[clipboard-and-shortcuts](docs/03-render-and-interaction/clipboard-and-shortcuts.md) |
| `04-widgets-and-diagrams/`   | [widget-system](docs/04-widgets-and-diagrams/widget-system.md)、[tree-diagrams](docs/04-widgets-and-diagrams/tree-diagrams.md)、[containers-and-frames](docs/04-widgets-and-diagrams/containers-and-frames.md)、[symbols-and-network](docs/04-widgets-and-diagrams/symbols-and-network.md)、[flowchart](docs/04-widgets-and-diagrams/flowchart.md)、[sequence-diagram](docs/04-widgets-and-diagrams/sequence-diagram.md)、[uml-class-and-er](docs/04-widgets-and-diagrams/uml-class-and-er.md)、[bpmn](docs/04-widgets-and-diagrams/bpmn.md)           |
| `05-ui-and-platform/`        | [ui-layer](docs/05-ui-and-platform/ui-layer.md)、[typography-and-a11y](docs/05-ui-and-platform/typography-and-a11y.md)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `06-engineering/`            | [testing-and-visual](docs/06-engineering/testing-and-visual.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## AI 工作流

1. 读 [roadmap.md](docs/01-architecture/roadmap.md) 确认当前基线与边界。
2. 读相关域文档 + `packages/core/src/types/` 现有契约。
3. 不确定的设计点先提问，不猜。
4. 顺序：types → 纯逻辑（带单测）→ PIXI 视图 → Service 接线 → 手动验证 → 同步 `docs/`。
5. 每完成一个可验证单元就自检 lint/test/typecheck。
6. 小步提交，每步可回退。

## 当前状态

单机基线与七类常见图能力已全部交付完成（版本 `1.0.x`，线上 `https://xiezongchen.github.io/Spinth/`）：

- **画布与渲染**：PIXI 8 无限画布、视口、空间索引、culling、分层、按需渲染、PNG 导出、浅/深双主题柔和语义色板、可折叠 2D 小地图（[render-engine.md](docs/03-render-and-interaction/render-engine.md)、[performance.md](docs/03-render-and-interaction/performance.md)）。
- **基础控件与交互**：`SHAPE / TEXT / STICKY / LINE / PEN / IMAGE / ERASER`；四角悬浮岛壳层、精简底坞与可搜索专业图表库抽屉；中键/空格平移、未选中悬停轮廓、`Alt+拖拽` 克隆、`Cmd+D` 智能复写、缩放实时尺寸胶囊、多选/编组/对齐分布/联合等比缩放、四角外侧旋转热区与实时角度胶囊、参考线粘滞与等间距链、边缘/框选自动滚屏、元素锁定、跨类型格式刷、1:1 工具轮廓幽灵预览、双击/`Enter` 双内核统一编辑会话、ActionBar 富文本格式条与多选批量改样式（[selection-and-transform.md](docs/03-render-and-interaction/selection-and-transform.md)、[text-and-editing.md](docs/03-render-and-interaction/text-and-editing.md)、[ui-layer.md](docs/05-ui-and-platform/ui-layer.md)）。
- **七类常见图**：标准流程图、树形图族（`MIND_MAP` / `ORG_CHART`）、网络拓扑（`SYMBOL`）、容器/多泳道（`FRAME`）、UML 时序图（`LIFELINE` / `ACTIVATION`）、UML 类图与 ER 图（`COMPARTMENT`）、BPMN 2.0 核心子集（[widget-system.md](docs/04-widgets-and-diagrams/widget-system.md) 及同目录专篇）。
- **数据与平台**：Yjs + IndexedDB 持久化 / undo / compaction、内容寻址本地资产与纹理保活、`.spinth.zip` 项目导出/导入、离线 Mermaid 双向导入导出（五类图种 + 自动布局与柔和语义样式优化，按需懒加载）、本地画布管理抽屉（`BoardsDrawer`）与空画布 6 类一键专业图模板、多标签单写者与只读跟随、存储状态面板、运行时公共面冻结投影（`createBoard()`）。
- **可访问性、性能与质量**：rem 字号护栏、WCAG AA 语义色对比度与 roving 键盘协议、桌面 200% 缩放布局、darwin/linux 双平台视觉基线、TipTap/图表库/小地图/模板数据按需懒加载与首屏 JS 预算。

协同按 [collaboration-boundary.md](docs/01-architecture/collaboration-boundary.md) 后置，不进入默认启动路径；遗留挂账项见 [roadmap.md](docs/01-architecture/roadmap.md) §4 与 [typography-and-a11y.md](docs/05-ui-and-platform/typography-and-a11y.md) §5。
