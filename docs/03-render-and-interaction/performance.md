# 性能架构、懒加载与包体预算

## 1. 性能架构总览

核心目标：在千级控件画布上保持交互帧平滑（本地基准：1000 控件 + 3 屏外滚动，拖拽 rAF 帧间隔增量 `< 8ms`），首屏关键路径轻量化，启动孤儿资产 GC 不阻塞用户交互。

已落地的核心热路径优化矩阵：

| 优化项                        | 所在层    | 核心机制                                                                                                                                                                                             |
| ----------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 空间索引 + 视口 culling       | 渲染/查询 | 512 格宽均匀网格 + 256px 防抖边距增量翻转 `renderable`；树形图与拖拽预览豁免                                                                                                                         |
| `PEN` 笔迹增量写入            | 数据      | `points` 使用 `Y.Array<[number, number]>`，采样逐点 push 避免整组重写                                                                                                                                |
| `Model.update` 局部校验与缓存 | 数据      | 仅校验变更键子集；`schemaPickCache`（WeakMap 按 schema 隔离，签名 = 排序键集）复用 zod 4 pick 实例，输出按 patch 原键序回排                                                                          |
| `observe → toJSON` 增量投影   | VM        | `BaseWidgetVm.onModelUpdate` 按 `Y.YEvent[]` 变更字段集增量 `pick`，跳过全量 `toJSON()`（深嵌套树除外）                                                                                              |
| 文本测量 LRU 与平移复用       | 文本      | `TextMeasure` LRU（上限 2000，键含 font/size/bold/italic）；`TextVm` / `StickyVm` 纯平移快速路径 + 快照纹理 LOD + 编辑期节能早退                                                                     |
| 图片纹理共享与保活池          | 资产      | 同 `assetId` 单份解码与 GPU 纹理共享 + 5s / 8 条 / 32 MiB 空闲保活池；孤儿资产 GC 空库短路 + 64 行批删 + 1500ms 软预算 + 协作让出                                                                    |
| 富文本内核与 ZIP 懒加载       | 首屏分包  | TipTap 富文本编辑器与 `fflate` ZIP 归档采用按需动态 `import`，移出首屏预加载                                                                                                                         |
| Mermaid 与自动布局懒加载      | 首屏分包  | `boardMermaid`、`mermaid/` 子域（含 `@dagrejs/dagre`）及导入/导出弹窗按需动态 `import`，零首屏体积侵入                                                                                               |
| React 大面板与 Vendor 分包    | 首屏分包  | `DiagramLibraryPanel`、`Minimap`、`BoardsDrawer`、`ProjectMenuPanel`、`ShortcutHelpModal`、`ActionBarRichControls` 等按需懒加载；Vite `manualChunks` 将 `pixi` / `yjs` / `tiptap` / `react` 独立分包 |
| 画布快捷浮层按需加载          | 首屏分包  | 时序图并行生命线浮层（`lifelineQuickOverlay`）在进入时序图工具或首次选中生命线时动态 `import`，不进首屏入口/modulepreload                                                                            |

## 2. 富文本内核懒加载架构（TipTap）

### 2.1 动态分包与预取策略

`@tiptap/*` 与 `prosemirror-*` 仅被 `richTextKernel.ts` 引用，通过 `richTextKernelLoader.ts` 运行时动态加载：

- **单例加载器（`RichTextKernelLoader`）**：提供同步 `loaded` 检查、`load()` 单例 Promise（并发调用共享同一次 import；失败自动清缓存允许重试）以及静默吞错的 `prefetch()`。
- **独立预取调度**：
  1. 启动完成后通过 `requestIdleCallback`（3s 超时兜底）预取一次（只读标签页不预取；独立于可被关闭的资产维护链）；
  2. 用户首次产生非空选区或切换工具时幂等触发 `prefetch()`（不维护控件类型白名单，已就绪即 O(1) 早退）。
- **构建产物护栏**：`scripts/check-debug-bundle.mjs` 断言生产构建的 `dist/index.html` `modulepreload` 列表不得包含 `tiptap-*.js`，同时该 chunk 仍独立存在于 `dist` 中按需加载。

### 2.2 同步签名与待装载窗口语义

`EditingService.begin(descriptor)` 保持同步签名，按内核就绪状态分两条路径：

- **已就绪快路径**：同步 attach、量框、重取 `getRect` 并聚焦，保障 IME 合成、同目标重入与 `LINE` 首帧断线零延迟。
- **待装载窗口（冷路径）**：内核尚未加载完时，立即登记会话、调用 `onEnter()` 并广播 `session$`；待 `load()` 返回后校验「descriptor 身份 + 会话代次」，仍为当前会话且目标 model 存在、DOM 焦点未被其他输入控件/铬件抢占时才执行 attach。加载失败记错并干净退出会话，不留僵尸态。
- **加载窗口输入闸门（`richAttachPending`）**：窗口内焦点仍在画布，为防止键击误触发删除或切工具：
  - 快捷键除 `Esc`（退出会话并执行空文本策略）外全部静默；
  - 剪贴板 `copy / cut / paste` 全部 no-op；
  - 挂载 capture 阶段 `pointerdown`，点画布外部、工具栏或菜单立即退出待装载会话。

## 3. 首屏 JS 预算与产物门禁

- **预算上限**：`scripts/bundle-budget.json`（单源，当前 `500,000 B` / `488.3 KiB`）守护 `dist/index.html` 入口脚本与全部 `modulepreload` chunk 的 `gzip` 体积之和，由 `scripts/check-bundle-budget.mjs` 在构建门禁中执行。
- **演进纪律**：默认只允许下调预算；仅明确的功能增量允许人工上调并同步说明，禁止因依赖膨胀或无意义静态耦合放宽预算。

## 4. 有意保留的取舍与关注项

- **场景树遍历**：`renderable = false` 省去 WebGL 提交，但仍执行轻量遍历；在万级控件规模之前不引入额外 PIXI cull 分区。
- **树形图 culling 豁免**：整棵树作为一个渲染单元，折叠子树通过 `visible = false` 跳过渲染。
- **Compaction Worker 自包含**：Vite 独立打包 Worker 中的 Yjs，不与主图共享 chunk，避免跨图耦合与 CSP/SW 预缓存复杂度。
- **待装载冷路径取舍**：极冷路径（预取未完成即双击进编辑）窗口期内键入不缓冲、画布文字已由 `onEnter` 隐藏至 attach 才显框。
- **性能审查原则**：先保证正确性与可观测性，再做缓存；所有优化必须保留可回退路径与可复跑基准证据（bench 或探针）。
