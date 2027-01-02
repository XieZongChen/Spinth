# 架构总览与公共面边界

## 1. 产品定位与单机边界

spinth 是一个**本地优先的白板、思维导图与常见图编辑器**。当前版本以单机本地体验为产品本体：

- 打开即用，不依赖账号、服务端或网络；
- 文档、撤销历史与图片资产全部保存在浏览器本地（IndexedDB），支持刷新恢复与离线编辑；
- 能力覆盖无限画布基础图元（形状、文本、便签、连线、画笔、图片、橡皮）与七类常见图（标准流程图、树形图/组织架构图、网络拓扑图、容器/泳道图、UML 时序图、UML 类图/ER 图、BPMN 2.0 核心子集）。

**明确非目标（当前阶段）**：账号体系、云端同步、多人协同服务端、远端资产端点。协同仅保留 Yjs 文档结构、origin 纪律与可选 provider 扩展位，不进入默认启动路径。

单机运行不变量：

- 默认启动不传 `wsUrl`，不加载 `y-websocket`，不展示远端连接状态；
- 本地文档是唯一副本，项目级 `.spinth.zip` 导出/导入与多标签单写者保护是核心数据安全能力。

## 2. 核心架构铁律

> **所有写操作只写 Yjs；所有渲染只订阅 Yjs；本地操作与未来协同走同一条数据路径。**

```text
用户交互 (Service)
   │  Model / DataProcessor
   ▼
Y.Doc ──────────────→ IndexedDB（本地持久化）
   │ observeDeep / onModelCreated$ / onModelRemoved$
   ▼
VmEngine ── WIDGET_RUNTIME 类型化工厂 ──→ WidgetVm.setModel()
   │                                  │ yData.observeDeep → setState
   ▼                                  ▼
PIXI 舞台                         diff → render() → markRender()
```

架构推论：

1. **职责单向**：VM 不写 Yjs；Service 不直接画业务 PIXI 对象（仅可操作交互层视觉代理）。
2. **数据即实体**：创建控件等价于向 Yjs 写入一条数据；VM 是数据驱动的实时投影。
3. **交互期零写库**：拖拽与缩放期间只做视觉预览（root 位置/缩放 + 选区框），松手时经 Model 事务写回（见 [selection-and-transform.md](../03-render-and-interaction/selection-and-transform.md)）。
4. **Origin 纪律**：非用户写入（恢复、迁移、修复、replay）必须携带非 null origin，不进入本地 undo 栈。

## 3. 两层分包与依赖边界

| 包             | 职责                                                                                                 | 禁止依赖（ESLint `no-restricted-imports` 强制）                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `@spinth/core` | 框架无关 SDK：Yjs 数据引擎、PIXI 8 渲染、控件三件套、平台服务                                        | `react` / `react-dom` / `zustand` / `jotai`                                                                  |
| `@spinth/app`  | Vite + React 19 应用：zustand 只读镜像、画布 DOM UI 与应用壳（主题、项目菜单、存储面板、Mermaid 等） | `pixi.js` / `yjs` / `y-*`；壳层业务域（`boards/project/storage/notices`）禁止 `@spinth/core` 主入口与 `/dev` |

依赖方向严格单向：`app → core`。

## 4. 组合根与模块分层（`@spinth/core`）

`BoardSDK` 内部按组合根与职责模块拆分为单职责文件（分布于 `packages/core/src/board/{api,assembly,commands,dev,templates}/` 及 `board/boardSdk.ts`）：

- **宿主窄契约（`board/api/boardHost.ts`）**：`IBoardServices` 汇聚 48 个强类型服务字段，单机服务的 46 个字段恒非空，仅协同懒加载字段 `awareness` / `awarenessVm` 可为 null。宿主契约分两类：容器级宿主（`IBoardCommandHost`、`IBoardStreamHost`、`IBoardProjectHost`、`IBoardTeardownHost`）持有 `services` 容器，后两者按 `Pick` 收窄到所需服务；切片级宿主（`IBoardQueryHost`、`IActionBarHost`、`IBoardStyleHost`、`IBoardAlignHost`、`IBoardMermaidHost`）是由服务容器投影出的非空 `Pick`。导出命令另声明本地 `IBoardExportHost` 窄面，消除 `any` 传递并避免循环依赖。
- **装配与销毁（`board/assembly/boardComposition.ts`、`boardAssemblyCore.ts`、`boardAssemblyInteraction.ts`、`boardAssemblyTools.ts`、`boardTeardown.ts`）**：四阶段（core → project → interaction → tools）各自返回强类型非空服务包 `ICoreServices` / `IProjectServices` / `IInteractionServices` / `IToolServices`，经 `mergeBoardServices` 原子汇聚到 `sdk.services`；`LifetimeScope` 托管全部服务与横切订阅，销毁按创建逆序（LIFO）释放。`boardTeardown.ts` 收敛为前置编辑会话收口（flush 尾字并取消富文本预取）与 `scope.dispose()`，随后清空服务包并复位生命周期标志。
- **单源运行时注册表（`board/assembly/widgetRuntime.ts`）**：单源承载 `WIDGET_RUNTIME`；`createModelFactory()` 与 `createVmFactory(ctx: IWidgetVmContext)` 类型化创建 Model/Vm（上下文注入 `textRender / imageTextures / vpScale / sequence` 窄端口），单选 `buildActionBar(data, ctx)` 随纵向注册项分派；类型层 `types/` 不反向 import `widgets/`。
- **横向与工具层职责**：`traits/` 收敛跨控件的 Vm 契约与集中守卫、静态特征查询及复用骨架（17 个 `*Trait.ts`）；`platform/` 承载与具体控件无关的引擎和常驻服务——`platform/asset` 负责资产库、图片纹理缓存/空闲保活与孤儿 GC，`platform/interaction` 负责编辑路由、手势优先级仲裁与交互忙态聚合，`platform/collab` 承载后置协同的网络守卫、awareness 与远端光标渲染；`tools/` 承载无持久化模型的纯工具与复合图编排（`eraser / uml / bpmn`）。
- **输出流、查询与门面（`board/api/boardStreams.ts`、`boardQueries.ts`、`boardActionBar.ts`、`boardProject.ts`、`boardMermaid.ts`、`boardPublicApi.ts`）**：`BoardOutputs` 统一管理对外 rxjs 输出流及组装前兜底；`buildActionBarSchema` 产出纯数据 schema（单选经 `WIDGET_RUNTIME[type].buildActionBar` 分派，多选聚合对齐分布与公共样式）；查询方法全部纯函数化；`boardMermaid.ts` 按需动态加载 `mermaid/` 子域。
- **命令拆分（`board/api/boardCommands.ts` 与 `board/commands/{alignCommands,exportCommand,styleCommands}.ts`）**：几何对齐/微移、PNG 导出、选中样式分发各自独立。

## 5. 运行时公共面与调试边界

### 5.1 公共面投影（`createBoard`）

```text
宿主 UI（react bridge / commands / app 壳）
        │  仅可见 BoardPublicApi
        ▼
   createBoard() ── Object.freeze 投影（仅含 BOARD_PUBLIC_MEMBERS）
        │
        │  WeakMap<BoardPublicApi, BoardSDK>（仅 core 内部可查）
        ▼
   BoardSDK（内部类，不从包入口导出）── sdk.services 服务容器 / 组合根 / Yjs / PIXI
```

- `@spinth/core` 包入口只导出 `createBoard(): BoardPublicApi`，不导出内部 `BoardSDK` 类。
- `BoardPublicApi` 由 `BOARD_PUBLIC_MEMBERS` allowlist（当前 83 项：2 生命周期 + 22 流 + 7 查询 + 52 命令）经 `Readonly<Pick<BoardPublicSource, BoardPublicMember>>` 生成，并带编译期分类锁：在 `BoardSDK` 上新增任意成员但未归类到 public 或 internal 时 `typecheck` 立即报错，防止静默扩大公共面。
- 运行时 `projectBoardPublicApi` 使用 `Object.defineProperty` + `Object.freeze` 构造普通对象投影（不使用 `Proxy`）：方法首次读取时 `bind` 并缓存函数身份，流与查询 getter 每次实时委托内部实例。内部服务字段在投影上不可枚举、不可读、不可调用。
- 内部实例通过 `WeakMap` 注册表（`boardRuntime.ts`）维护，不在投影对象上挂载隐藏属性，实例回收后自动释放。

### 5.2 DEV / 生产调试面隔离

| 构建形态          | `window.__spinth`         | `window.__spinthDebug`                                                                                   | 产物约束                                                                    |
| ----------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 开发环境（`DEV`） | `BoardPublicApi` 公开投影 | `__debug` 状态快照 + 四个不可枚举逃生口（`engine` / `viewport` / `assetStore` / `lastAssetMaintenance`） | 通过 `@spinth/core/dev` 动态入口挂载                                        |
| 生产构建          | 不存在                    | 不存在                                                                                                   | 调试入口标记与调试模块字节级零残留（`scripts/check-debug-bundle.mjs` 守卫） |

## 6. 核心概念索引

| 概念                    | 职责与含义                                                     | 规格文档                                                                                                                   |
| ----------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Y.Doc / DataProcessor   | 单一数据源、统一写入口、事务即撤销单位                         | [data-engine.md](../02-data-and-storage/data-engine.md)                                                                    |
| 资产引用                | `spinth-asset:<sha256>` 内容寻址存储与纹理保活                 | [assets.md](../02-data-and-storage/assets.md)                                                                              |
| 项目文件与 Mermaid      | `.spinth.zip` 离线归档与五类 Mermaid 图种双向导入导出          | [project-file.md](../02-data-and-storage/project-file.md)、[mermaid-interop.md](../02-data-and-storage/mermaid-interop.md) |
| 多标签与只读            | Web Locks 单写者、只读跟随与呈现/语义双门禁                    | [multi-tab-and-readonly.md](../02-data-and-storage/multi-tab-and-readonly.md)                                              |
| 按需渲染与视口          | `renderId` 脏计数、PIXI 8 分层、空间索引与 culling             | [render-engine.md](../03-render-and-interaction/render-engine.md)                                                          |
| 交互几何与渲染同步      | 拖拽/缩放预览落库 per-type 契约与六条同步原则                  | [selection-and-transform.md](../03-render-and-interaction/selection-and-transform.md)                                      |
| 三态文本与编辑会话      | PIXI 纹理 / DOM 双内核（TipTap + plain）与 descriptor 协议     | [text-and-editing.md](../03-render-and-interaction/text-and-editing.md)                                                    |
| 控件三件套与 Trait 体系 | Model / Vm / Service、能力位与静态特征、Trait 与七类图专题设计 | [widget-system.md](../04-widgets-and-diagrams/widget-system.md)                                                            |
