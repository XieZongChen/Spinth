# 仓库约定、技术栈与架构决策

## 1. 包边界与依赖纪律

包边界由 `eslint.config.js` 的 `no-restricted-imports` 强制执行：

| 包             | 允许核心依赖                                                  | 禁止导入                                                                                           |
| -------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `@spinth/core` | `pixi.js`、`yjs`、`rxjs`、`zod`、纯工具库                     | `react` / `react-dom` / `zustand` / `jotai`                                                        |
| `@spinth/app`  | `react`、`react-dom`、`zustand`、`@spinth/core`（含 `/host`） | `pixi.js` / `yjs` / `y-*` / 直接导入 `lucide-react`；壳层业务域禁止 `@spinth/core` 主入口与 `/dev` |

补充约束：

- `@spinth/app` 内所有图标统一经 `components/Icon.tsx` 的语义名注册表消费，仅 `components/icons/lucideIcons.tsx` 豁免直接导入 `lucide-react`。
- `@spinth/app` 内部分层由 ESLint 守卫：仅 `store/`、`a11y/`、`components/` 可消费 `@spinth/core` 公开 API；应用壳业务域（`boards/`、`project/`、`storage/`、`notices/`、`App.tsx`、`main.tsx`、`tabSession.ts`）禁止直引 `@spinth/core` 主入口与 `/dev`，仅放行非 UI 子路径 `@spinth/core/host`。
- `@spinth/core` 内部分层由 `eslint.config.js` 的 `no-restricted-imports` 强制七层严格单向：`types / common` ← `base`（含 `LifetimeScope`、`DataProcessor`、`yRect` 数据写入原语）← `traits` ← `platform` ← `widgets` ← `tools` ← `board`（组合根与门面，及懒加载 `mermaid`）。下层禁止反向导入上层（含 `import type`）。
- 横向层（`traits/`、`platform/`、`board/`）禁止具体控件类型字面量分支，组合根（`board/assembly/`）禁止构造后补线赋值，两处均由 `eslint.config.js` 的 `no-restricted-syntax`（`error`）守卫（测试、模板、开发入口与按类型纵向分派的 `widgetRuntime.ts` 等豁免项见该规则块）；控件差异统一经 `WIDGET_REGISTRY` 静态特征、`traits/*Trait.ts` 守卫或 `WIDGET_RUNTIME` 纵向分派表达。
- 新增依赖前必须明确归属层级；越层导入视为架构错误。

## 2. 目录结构与文件规模

```text
packages/core/src/
├── index.ts / host.ts / dev.ts / createBoard.ts / version.ts   包入口与唯一构造入口
├── types/        契约层：I*Service / I*Vm / I*Model + zod schema（接口先行）
├── common/       白板域共享纯工具（render / geometry / interaction / grid / color / theme / darkSurface / selectionStyle / id / deepDiff）
├── base/         Disposable、LifetimeScope、BaseVm、BaseWidgetVm、BaseModel、DataProcessor、yRect、projection、schemaPickCache
├── traits/       横向能力层（17 个 *Trait.ts：Vm 契约与集中守卫、数据/静态特征查询、横向复用骨架）
├── platform/     横向平台服务（asset / clipboard / collab / contextMenu / dataEngine / history / hover /
│                 interaction / keyboard / layer / minimap / projectFile / rectEditor / refLine / selector /
│                 spatial / storage / tabSession / textEngine / viewport / vmEngine）
├── widgets/      11 个持久化控件切片（shape / sticky / text / line / pen / image / symbol / frame /
│                 sequence / compartment / tree），每片含 *Model.ts / *Vm.ts / *Service.ts 三件套
├── tools/        无持久化模型的纯工具与复合图编排（eraser / uml / bpmn）
├── board/        boardSdk.ts · api/（门面、宿主契约、公共投影）· assembly/（组合根、装配阶段、widgetRuntime 与销毁）· commands/ · dev/ · templates/
└── mermaid/      离线 Mermaid 解析、布局（@dagrejs/dagre）、样式优化与导出（按需懒加载）

packages/app/src/
├── App.tsx / main.tsx / index.css / theme.ts / tabSession.ts / siteBase.ts / treeAddLayout.ts
├── store/        spinthStore（只读镜像）+ bridge（流订阅）+ commands（命令转发）
├── a11y/         rovingFocus / announcement / uiModal / focusTrap
├── components/   Board / DotGrid / HistoryControl / Icon / TreeAddButtons / lazyComponents ·
│                 actionBar/ · toolbar/ · menus/ · library/ · minimap/ · feedback/ · icons/
├── boards/       BoardsDrawer / CanvasTitle / EmptyCanvasTemplates / boardRegistry
├── project/      ProjectMenu / ProjectMenuPanel / MermaidImportModal / MermaidExportModal / projectMenuFile
├── storage/      StorageStatusButton / StoragePanel
├── notices/      ReadOnlyNotice / UpdateNotice / versionCheck
└── styles/       tokens.css（语义令牌唯一色源）
```

文件规模原则：

- 非测试源码（含 `types/` 契约）单文件目标 `< 600` 行，超过即拆分为协作者 Service / Vm / 纯函数工具模块；`500` 行由 ESLint `max-lines` 提示预警。
- 测试文件按功能域拆分，不套用 600 行上限。

## 3. 命名与编码规范

- 文件角色后缀（由 `scripts/check-core-structure.mjs` 静态守卫）：
  - 横向能力统一 `traits/*Trait.ts`（仅 `traits/` 允许，文件名小驼峰且以 `Trait.ts` 结尾）；
  - 持久化控件三件套：`xxxModel.ts`（Yjs 数据）、`xxxVm.ts`（PIXI 视图）、`xxxService.ts`（交互编排），每个 `widgets/<slice>/` 根目录齐备；
  - 纵向与平台常驻协调类统一 `xxxService.ts`；文件名禁用 `Controller / Manager / Coordinator / Router / Arbiter` 后缀，导出 class 禁用 `Controller / Manager / Coordinator` 结尾；
  - 其余角色后缀：`*ActionBar.ts`（属性栏选项构建）、`*Session.ts`（交互会话状态）、`*Editor.ts / *Kernel.ts`（编辑协作者与编辑内核）、`*Overlay.ts / *Handles.ts`（画布浮层与手柄）、`*Ops.ts`（无状态纯函数与常量，禁止 `class` 声明）。
- 目录与文件名白名单：顶层子目录仅允许 `types / common / base / traits / platform / widgets / tools / board / mermaid / __tests__`；`widgets/` 根目录不放散落 `.ts`；禁止裸 `mind.ts` / `org.ts` 文件名。
- 类型与标识：接口 `I` 前缀；rxjs 流 `$` 后缀；常量 `UPPER_SNAKE_CASE`。
- 魔法数字必须提炼为具名常量，并用注释说明物理/交互约束来源。
- TypeScript 严格模式开启 `noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`isolatedModules`；纯类型导入必须使用 `import type`。
- 注释只陈述**当前事实**与「为什么」（不变量、边界条件、时序契约、算法出处），不复述代码字面含义；禁止写迁移/重构叙事（「自 xx 迁出/迁入」「随迁」「迁移前」「此前……」「末尾追加」）、过程编号（`Step N`、`Batch N`、批次/轮次）或日期，历史由 git 提交承载并由 `pnpm hygiene` 自动拦截。
- 结构门禁 `scripts/check-core-structure.mjs` 在 `verify` 阶段 1 执行，先跑内置正负夹具自检；规则覆盖顶层目录白名单、Traits 命名、角色后缀与导出 class 命名、`*Ops.ts` 无 class、widgets 切片三件套与根目录洁净、裸图种文件名。

## 4. 技术栈选型

| 领域         | 选型                                                                                         | 说明                                           |
| ------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 渲染         | `pixi.js` ^8 / `pixi-viewport` ^6                                                            | 无限画布、按需渲染、Graphics 原生 AA           |
| UI 与状态    | `react` ^19 / `zustand` ^5 / Tailwind CSS 4 / `@floating-ui/react` ^0.27 / `lucide-react` ^1 | 只读状态镜像 + 语义令牌换肤 + 浮层定位与图标库 |
| 富文本       | `@tiptap/core` + `starter-kit` + `text-style` + `color` ^3                                   | 按需动态加载 chunk，不进首屏预加载             |
| 数据与持久化 | `yjs` ^13.6 + `fractional-indexing` ^3 + 自研 IndexedDB `DbProviderService`                  | 双 store（增量 + 审计），不使用 `y-indexeddb`  |
| 归档与互操作 | `fflate`（按需动态 import） / `@dagrejs/dagre` ^3（按需动态 import）                         | `.spinth.zip` 项目归档与 Mermaid 分层自动布局  |
| 校验         | `zod` ^4                                                                                     | schema 与 TS 类型同源 + 局部校验缓存           |
| 快捷键       | `hotkeys-js` ^3                                                                              | 声明式注册表 + 统一输入闸门                    |
| 协同（可选） | `y-websocket`（optional peer）                                                               | 仅显式传入 `wsUrl` 时动态加载，不进单机主路径  |
| 工具链       | Node >= 24、pnpm 11.28.5、Vite 7、TS 5.9、vitest 5、Playwright、ESLint 9、Prettier 3         | 完整自动化门禁                                 |

## 5. 核心架构决策记录（ADR）

### ADR-1：zustand 单 Store 只读镜像（而非 jotai）

UI 状态本质是 SDK rxjs 流的只读投影，更新入口为命令式 push；zustand 单 store + selector 直接对应这一数据流，命令模块与 store 彻底解耦且不产生本地状态。

### ADR-2：zod 作为 Schema 唯一来源

控件与项目文件 schema 只声明一次，通过 `z.infer` 推导 TS 类型；恢复、剪贴板、导入和远端数据统一经运行时校验，避免类型定义与校验逻辑漂移。

### ADR-3：组合根显式构造注入、类型化工厂与 `LifetimeScope`

不使用装饰器 DI、`reflect-metadata` 或运行时 token 服务定位器；依赖全部经构造函数显式注入，并在组合根按阶段手工装配：

- **控件工厂**：`WIDGET_RUNTIME` 提供类型化 `createModel` / `createVm` 工厂；`createModelFactory()` 向 Model 注入 `DataProcessor`，`createVmFactory(ctx: IWidgetVmContext)` 以 `textRender / imageTextures / vpScale / sequence` 窄端口上下文构造 Vm。
- **服务装配**：组合根按 core → project → interaction → tools 四阶段返回强类型非空服务包，经 `mergeBoardServices` 原子汇聚为 `sdk.services: IBoardServices`（仅协同懒加载的 `awareness` / `awarenessVm` 可为 null）。
- **生命周期**：全部服务与横切订阅由 `LifetimeScope` 托管，销毁时按创建逆序（LIFO）释放；`boardTeardown.ts` 先退出编辑会话并取消富文本预取，再 `scope.dispose()`，最后清空服务包并复位生命周期标志。

依赖图直观、可测且 tree-shaking 友好。

### ADR-4：横纵正交分层与服务通信四形态

横向复用与纵向控件正交分层，按能力归属选择表达形态，避免过度继承与类型分支：

```text
横向复用骨架与契约守卫 → traits/*Trait.ts（DragCreateTrait / MultiKindToolTrait / RectWidgetTrait / I*Trait + is* 守卫）
可替换策略与图种差异     → WIDGET_REGISTRY / WIDGET_RUNTIME / TREE_KINDS 注册表
跨服务询问与通知         → (core, deps) 窄接口构造注入 + 只读 $ 流
跨服务交互协调           → InteractionStateService（忙态）/ GestureArbiterService（手势优先级）/ EditRouterService（编辑入口）
```

- 横向层（`traits/`、`platform/`、`board/`）不识别具体控件类型：静态特征查 `WIDGET_REGISTRY[type]`，实例能力查 `traits/*Trait.ts` 守卫，Model/Vm 工厂与单选 ActionBar 构建走 `WIDGET_RUNTIME`。
- 跨服务询问经 `(core, deps)` 构造注入窄接口，通知经只读 `$` 流，服务不反查组合根容器。
- 交互协调服务由组合根构造并注入：忙态经 `InteractionStateService.bind(sources)` 绑定只读源，手势优先级由各控件服务向 `GestureArbiterService.register(priority, handler)` 自注册，编辑入口由各控件服务向 `EditRouterService.register(type, triggers, handler)` 自注册。

### ADR-5：Workspace 源码直引

`@spinth/core` 在 monorepo 内由 Vite alias 直指 `src/index.ts`（含 `/dev` 与 `/host` 子路径），省去包级预构建；应用侧通过构建期产物扫描守卫打包边界与分包形态。

### ADR-6：渲染同步契约

拖拽与缩放过程遵守「视觉代理绝对定位、先渲染后广播、交互数学无隐式跨帧状态、几何读取缩放感知、松手采用最后一帧输出、交互几何 per-type 分派」六条铁律（详见 [selection-and-transform.md](../03-render-and-interaction/selection-and-transform.md)）。

### ADR-7：单机优先架构

协同是可选 provider 而非 DataEngine 硬依赖；启动主路径不得因未来协同引入网络探测、账号检查或远端状态提示。

## 6. 门禁与开发工作流

常用命令：

```bash
pnpm dev            # 启动开发服务（:5173）
pnpm test           # core / app 单元测试
pnpm test:coverage  # 覆盖率门禁
pnpm test:e2e       # Playwright 端到端测试
pnpm hygiene        # 仓库卫生检查（隐私、本地路径、日期痕迹、文档规范）
pnpm verify         # 完整门禁（静态快检 + lint + typecheck + 全量单测 + 构建）
pnpm verify:fast    # 相对上游分支的增量门禁（日常快速自检）
pnpm verify:log     # 带退出码保护与完整日志落盘的全量门禁
```

Git 钩子与提交流程：

- `pre-commit`：对暂存文件运行 `check-hygiene --staged`。
- `pre-push`：由 `scripts/pre-push-gate.mjs` 按改动范围自动分发——纯 `.md` 推送走文档快检（`hygiene` + `doc-refs` + `prettier`）；常规代码改动走增量门禁（`vitest related` 相关单测 + 缓存化 lint/typecheck + 按需构建）；依赖/配置/门禁改动或新分支回退全量 `pnpm verify`。
- 提交信息格式：`feat|fix|docs|refactor|test|chore: 中文描述`，附带 DCO 签名（`git commit -s`）。

## 7. 文档治理纪律

- **`docs/` 只描述当前事实**：聚焦功能设计、交互设计、架构设计与明确边界；不写日期、提交哈希、PR 编号、实施步骤、审批/返工流水账，也不写「此前/现在/已修复」叙事。
- **能力变化原地更新**：修改行为或契约时同步改写对应域文档，保持单一真相来源。
- **`specs/` 仅放进行中提案**：复杂需求开工前可在 `specs/<feature>.md` 编写临时设计草案；功能落地后，将持久的功能/交互/架构设计合并入 `docs/` 对应文档并移除过程文件。
- **锚点引用校验**：代码注释引用 `docs/<domain>/<topic>.md`（及可选 `§M` 章节）时，由 `scripts/check-doc-refs.mjs` 在 `verify` 与 CI 中自动验证路径与标题存在。
