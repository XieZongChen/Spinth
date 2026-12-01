# 富文本内核懒加载（lazy-rich-editor）

## 0. 结论摘要

生产构建的 `index.html` 对 `tiptap-*.js`（约 372 KB）做 modulepreload，首屏必下。
根因是 `editingService.ts` 对 `richTextEditor` 的静态值导入——它是内核模块唯一的
值导入方，也是 `@tiptap/*` 进入启动图的唯一入口。现将内核模块改为运行时动态
加载：独立加载器（单例 Promise、失败可重试）+ 三处幂等预取（启动 idle、选区
非空、工具切换）。`EditingService.begin()` 的同步签名与 `IEditingService` 不变：
内核已就绪时逐帧行为与原先一致；未就绪时先登记会话，attach 延后并按会话代次
校验。首屏 JS 少了 tiptap chunk（量化见 §5），构建断言守住分包形态（§3.5）。

## 1. 根因与审计结论

### 1.1 静态链唯一

```
index.ts → createBoard.ts → app.ts → editingService.ts:11 → richTextEditor.ts → @tiptap/*
```

- `richTextEditor` 的值导入只有 `editingService.ts:11` 一处；`types/services.ts:9`
  是 `import type`（构建期擦除），`richTextEditor.test.ts` 是测试。
- `@tiptap/*` 与 `prosemirror-*` 只被 `richTextEditor.ts` 引用；app / react 包零引用。
- `vite.config.ts` 的 `manualChunks` 把 `@tiptap` / `prosemirror` 归入 `tiptap`
  chunk——保留不动；动态导入后 `richTextEditor.ts` 自身另成一个小 chunk，静态
  依赖 `tiptap` chunk。

### 1.2 已就绪路径必须逐帧不变的同步时序依赖

- `onEnter` 先于 attach（TEXT/STICKY/SHAPE 的 `setTextEditing(true)` 清出画布文字）。
- attach → 量框（`onFrameChange`）→ 重取 `getRect` → `move`：LINE 空文字首帧
  即断线、侧别文字的编辑框定位都依赖这次同步完成。
- `attach` 同步置 `opacity:1` 并 `focus()`——紧接着的键击才落得住。
- `kernelUndo` 同步重灌 model 现值；同目标重入（样式跟随）同步 attach。

因此「已就绪」分支的代码逐行保留，只把 attach 序列抽成一个私有方法供三处共用。

### 1.3 待装载窗口的非空断言审计

原实现对 `this.richEditor` 有两处 `!` 断言，成立前提是「html 会话存在 ⇒ 编辑器
已建」。`begin` 可处于待装载后该前提不成立：

| 位置                    | 原状                          | 处置                                             |
| ----------------------- | ----------------------------- | ------------------------------------------------ |
| `exitActive` 空文本判定 | `this.richEditor!.getHTML()`  | 有编辑器读现值，否则读 `descriptor.getContent()` |
| `exitActive` 退出       | `this.richEditor!.detach()`   | `editor?.detach()`                               |
| `kernelUndo`            | `if (s && this.richEditor)`   | 已有守卫，不动（回调只来自编辑器自身）           |
| `ensureRichEditor`      | 直接 `new RichTextEditor`     | 改为接收已加载的类                               |
| `onUpdate` 闭包         | `this.richEditor?.layoutSize` | 已是可选链，不动                                 |

### 1.4 会话生产方不读编辑器

`textService.ts`（TEXT/STICKY/SHAPE/SYMBOL）与 `lineTextEditor.ts`（LINE 文字）
在 `editing.begin(...)` 返回后不再触碰编辑器，只经 `onEnter` / `onExit` /
`onFrameChange` 钩子交互——`begin` 的 attach 变成延后不会让它们读到未 attach
的状态。

### 1.5 为什么不复用资产维护链的调度

`boardMaintenanceSchedule` 受 `config.assetMaintenance` 与 `editable` 双重闸门
控制，E2E 与 dev 默认关掉维护链（GC 全库扫描是并行页面下的 IO 压力源）。预取
挂在那条链上等于在 E2E 里永远不触发。因此另起一个只看 `editable` 的调度入口，
判定里没有 `assetMaintenance`。

### 1.6 为什么预取不按控件类型定向

注册表没有「编辑内核」声明：kernel 写死在各 descriptor 工厂的 `kernel:` 字面量
里；能力位 `editable` 只决定「是否走 TextService 的富文本通道」，LINE 的
`editable=false` 却走 html 内核。服务内再维护一份类型 / 工具清单只会成为第二
事实源，漏登记时只剩 idle 预取兜底。而触发本身在内核就绪后是 O(1) 早退，未就绪
时说明用户正在交互——精确判定换不来收益。故选区非空、工具切换一律触发。

### 1.7 测试现状

- `editingService.test.ts` 用真 TipTap，在 `begin` 之后同步断言 DOM——依赖
  「已就绪」快路径。
- 仓库内没有任何 `vi.mock` 用法，协作方一律手写桩 + 构造注入——加载器走同一条
  路子：可选构造参数注入可控加载函数。
- 单测里没有跑真实 `composeBoard` 的夹具（`boardSdk*.test.ts` 给 `BoardSDK`
  打桩字段），装配级门控无法直接测——把「只读不预取」收成一个纯函数单测。

## 2. 拍板记录（2026-11-29，计划审批确认）

- **预取触发放宽**：任意非空选中、任意工具切换都调用幂等 `prefetch`（§1.6）。
  备选「服务内维护 html 内核类型集合」「组合根注入类型谓词」均被否决。
- **待装载期照常调用 `onEnter`**（按任务书）：状态机保持「会话存在 ⇒ onEnter
  已调」，`session$` 订阅方与 `onExit` 配对不变。代价是窗口内画布文字已清出
  而编辑框未出现（§6）。
- **待装载期退出语义**：无编辑器内容可 flush；空文本判定读
  `descriptor.getContent()` 现值；`emptyTextPolicy` 照常执行。
- **加载失败**：记 `console.error('[spinth:editor] …')` 并退出会话，不留「有
  会话无编辑器」的僵尸态；加载器清缓存，下一次 `begin` 重新发起。
- **构建断言挂 `check-debug-bundle.mjs`**：它接在 `pnpm --filter @spinth/app
build` 末尾，每次构建（`pnpm verify`、CI gate）都跑，性质就是「产物不得残留
  X」。`check-pages-build.mjs` 只在 CI 的子路径构建里跑且拒绝根 base，回归在
  本地拦不住。
- **E2E 若有「进编辑后立即打字」用例在窗口内丢字，不靠 sleep 修**：列出用例
  与现象，由人决定在 helper 里等编辑器就绪还是改预取策略。

## 3. 实施

### 3.1 加载器 `platform/textEngine/richTextEditorLoader.ts`

- `RichTextEditorLoader`（可注入导入函数）：`loaded` 同步读、`load()` 单例
  Promise（并发 / 重复调用共用一次 import；失败清缓存，下次重新发起）、
  `prefetch()` 吞错并记错。
- 默认实例 `richTextEditorLoader`（模块级——内核类随模块缓存，跨 board 实例
  复用）与模块函数 `loadRichTextEditor` / `getLoadedRichTextEditor` /
  `prefetchRichTextEditor`。
- `scheduleRichEditorPrefetch`：`requestIdleCallback`（带 3s 超时兜底），无则
  `setTimeout`；返回取消函数。
- `scheduleRichEditorPrefetchFor(config)`：`editable === false` 返回 null，否则
  调度。判定里没有 `assetMaintenance`（§1.5）。

### 3.2 `EditingService`

- 静态导入改 `import type`；构造函数追加可选第 5 参 `loader`（默认实例），既有
  调用点与 `IEditingService` 零改动。
- `initialize()`：订阅 `selector.selected$`（非空）与 `viewport.cursorMode$`
  （`skip(1)` 跳过 BehaviorSubject 的首发射）→ `prefetch`。
- `begin()`：`loader.loaded` 非空走原同步路径；否则登记会话后走
  `attachWhenLoaded`——`await load` 后校验「descriptor 身份 + 会话代次」，仍是
  当前会话才 attach。失败分支记错并 `exitActive()`。
- `exitActive()`：按 §1.3 去掉两处非空断言；退出时会话代次自增。
- 文件 215 → 271 行。

### 3.3 装配

- `boardAssemblyInteraction.ts`：构造 `EditingService` 后调用 `initialize()`。
- `boardComposition.ts`：新增步骤 13 `scheduleRichEditorPrefetchFor(config)`。

### 3.4 构建断言 `scripts/check-debug-bundle.mjs`

- `index.html` 的 modulepreload 不得含 `tiptap-*.js`；产物里该 chunk 必须仍存在。
- 负向验证：把 `editingService.ts` 的导入临时改回静态值导入 → `vite build` →
  `index.html` 重新出现 tiptap 预加载，断言以退出码 1 报红；还原后通过。

### 3.5 docs

- `docs/17` §3.1「html 内核按需加载」（加载器契约、预取时机、两种 begin 语义、
  待装载期退出与失败语义）。
- `docs/07` §7、`docs/12` §6、`docs/16` §6 各补一条指向。

## 4. 测试

### 4.1 单测（vitest）

- `richTextEditorLoader.test.ts`（7 例）：单例 Promise / 失败清缓存可重试 /
  prefetch 吞错不产生未处理拒绝 / idle 调度与取消 / setTimeout 兜底与取消 /
  只读不调度 / `assetMaintenance` 不参与判定。
- `editingServiceLazy.test.ts`（12 例，注入可控加载器 + 记录式编辑器替身）：
  未加载时会话立即可见、加载完成后才 attach；已加载时同步 attach（回归锁）；
  待装载期 `exitActive` / 抢占 / `dispose` 不 attach 不抛错；空文本策略读
  `getContent()`；同目标重入与「同一描述符对象退出后重进」只 attach 一次；
  加载失败退出会话且下次重新加载；会话已退出后加载失败不重复退出；预取订阅
  的触发面与 dispose 后释放。
- `editingService.test.ts`：`beforeAll` 预加载内核，既有 12 例同步断言全部
  保留；新增 1 例「内核已就绪：begin 同步 attach」。

### 4.2 变异验证

| 变异                                | 转红用例                      |
| ----------------------------------- | ----------------------------- |
| `isCurrentSession` 去掉会话代次校验 | 1（同一描述符对象退出后重进） |
| `exitActive` 恢复非空断言           | 7                             |
| 加载失败不退出会话                  | 1                             |

### 4.3 E2E

全量 `pnpm test:e2e`（主配置 + pwa 配置，`--list` 收集 385 例 = 主配置 378 +
pwa 7）：

| 配置     | 通过 | 跳过 | 失败 | 重试 | 耗时   |
| -------- | ---- | ---- | ---- | ---- | ------ |
| 主配置   | 376  | 2    | 0    | 0    | 26.1 m |
| pwa 配置 | 7    | 0    | 0    | 0    | 5.3 m  |

跳过的 2 例是旋转手柄用例（specs/rotate-hide）。结果与改动前基线逐数一致；
`retries=1` 下没有任何用例触发重试。

「进编辑后立即打字、且不等编辑器就绪」的用例（`projectFileE2e.placeText` 的
`projectFile.spec` / `pwa.spec`，以及 `textEditStyle.spec` / `flowchart.spec` /
`visual.spec` / `symbol.spec` / `sequenceMessage.spec` / `lineText.spec` 里的
直接键入）全部通过：dev 与生产构建下，启动 idle 预取都先于用例手势完成，待
装载窗口没有被任何既有用例命中。因此本批没有改动任何 E2E helper，也没有
需要人决策的丢字用例。

单测总数：core 1755 → 1775（+20），react 94、app 38 不变；`pnpm verify:log`
通过。

## 5. 量化

`dist/index.html` 的 modulepreload：

- 改前：`react` / `pixi` / `yjs` / `tiptap`（4 个）+ 入口 `index`。
- 改后：`react` / `pixi` / `yjs`（3 个）+ 入口 `index`。`tiptap` 与新增的
  `richTextEditor` 小 chunk 仍在产物里并进 SW 预缓存清单，只是不在首屏。

首屏 JS（入口 + modulepreload，`gzip -9`）：

|      | raw                | gzip               |
| ---- | ------------------ | ------------------ |
| 改前 | 1,939,565          | 574,958            |
| 改后 | 1,566,305          | 461,961            |
| 变化 | −373,260（−19.2%） | −112,997（−19.7%） |

## 6. 风险与边界

- **待装载窗口只在冷路径出现**：预取尚未完成就进入 html 编辑。窗口内键入不
  缓冲、焦点在 attach 时才落到编辑器；`onEnter` 已清出画布文字而编辑框未出现，
  文本在窗口内不可见。
- **焦点后到**：attach 前校验 `document.activeElement`；焦点已移到输入控件或
  宿主铬件时正常退出，不再把焦点拉回编辑器。
- SW 预缓存仍在安装期后台拉取该 chunk（离线可用，属预期）；收益是它离开了首屏
  关键路径。
- 浏览器可能缓存失败的动态 import，加载器的重试不保证成功；失败路径以退出
  会话收尾，不会卡住。
- 测试标题里的日期等非注释痕迹不在本批范围。

## 7. 手工验证（不写入 docs）

1. 生产构建（`pnpm preview`）打开 DevTools Network：首屏不请求 `tiptap-*.js`；
   空闲后出现该请求（idle 预取）。
2. 双击一个 TEXT 进入编辑并立即输入：文字落进编辑器，画布文字无残影。
3. 弱网（Network 节流）下刷新并立刻双击 TEXT 输入：确认窗口期表现与 §6 一致。
4. 只读标签打开同一文档：Network 里不出现 `tiptap-*.js`。

## 8. 输入闸门（R1）

窗口内焦点仍在画布，单靠 `isEditableTarget` 看不到“正在进入编辑”。本批将
`richAttachPending` 作为一等状态接入闸门：

- 快捷键：pending 时除 Esc 外全静默；Esc = `exitActive`（空文本策略照常）。
- 剪贴板：copy/cut/paste、`pasteAt`、`copySelected` 全部 no-op。
- 指针：pending 期 capture pointerdown 点外即退出；工具/撤销按钮/右键同款。
- attach：目标 model 不存在 → `exitActive({ discard: true })`；焦点已移到输入
  控件/铬件 → 正常退出；否则 attach，已就绪同步路径不变。
- E2E：`page.route` 扣住 `richTextEditor`/tiptap 模块，主动放行；覆盖
  Backspace/Delete、字母工具键、粘贴、Esc、点空白、API 删除六例。负向验证：
  去掉 pending 闸门后 Backspace 例删件转红。
