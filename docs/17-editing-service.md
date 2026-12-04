# 17 — 统一编辑会话：EditingService 设计规格

## 0. 控件与内核映射

文字编辑能力统一到 `platform/textEngine/editingService.ts`：

| 编排层                                     | 服务控件         | 内核                 | 行为                                                                                                                    |
| ------------------------------------------ | ---------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `widgets/text/textService.ts`              | TEXT + STICKY    | TipTap（html）       | enterEdit/34ms 节流/autoHeight/空删控件                                                                                 |
| `widgets/line/lineTextEditor.ts`           | LINE 文字        | TipTap（html）       | ratio 锚定/镂空喂框/空保线                                                                                              |
| `widgets/line/lineEndLabelEditor.ts`       | LINE 两端标签    | 裸 textarea（plain） | 固定端距法向偏移/Enter 恒提交/空清理字段/只读早退                                                                       |
| `widgets/tree/edit/treeNodeEditor.ts`      | 树节点           | 裸 textarea（plain） | 树重排落库/Tab 建子/像素级对齐                                                                                          |
| SHAPE 图形内文字                           | SHAPE            | TipTap（html）       | 内接矩形/autoHeight                                                                                                     |
| 符号外置标签                               | SYMBOL           | TipTap（html）       | 标签带中心/纯文本落库（specs/symbol-widget §5）                                                                         |
| `widgets/frame/frameTitleEditor.ts`        | FRAME 标题       | 裸 textarea（plain） | 标题带内定位（实时求值）/Enter 恒提交/空标题保留                                                                        |
| `widgets/sequence/lifelineLabelEditor.ts`  | LIFELINE 标签    | 裸 textarea（plain） | 头框标签区居中（`textAlign: 'center'`）/Enter 恒提交/空标签保留/落库清洗 ≤64 字素（specs/sequence-diagram §3.7）        |
| `widgets/compartment/compartmentEditor.ts` | COMPARTMENT 逐栏 | 裸 textarea（plain） | nodeKey `header` / `section:i`；header 单行 Enter 提交；section 多行 Enter 换行、Cmd/Ctrl+Enter 提交；空栏保留/只读早退 |

## 1. 设计目标与落点

- **高可用**：显式全局互斥（单会话状态机）；退出路径统一 `exitActive`；
  空文本策略声明化。
- **高性能**：内核实例收敛；节流器一份；`onFrameChange` 即时量框；
  视口变化重放保留。
- **高扩展**：descriptor 是唯一接入面；新控件 = descriptor 工厂 + profile，
  零改引擎；内核注册制可扩。
- **高稳定**：四个消费方 public 面与流签名不变；全量验证；可独立回退。

## 2. descriptor 协议

```ts
export type EditKernelKind = 'html' | 'plain';

export interface IEditSessionDescriptor {
  widgetId: string;
  kernel: EditKernelKind;
  nodeKey?: string; // plain 内核重入判据（mind = nodeId）

  getRect(): { x: number; y: number; width: number; height: number };
  getContent(): string;
  style: IEditorAttachStyle | IPlainEditorStyle;

  onCommit(content: string): void;
  emptyTextPolicy: 'delete-widget' | 'keep';

  onEnter?(): void;
  onExit?(isEmptyText: boolean, meta: { discarded: boolean }): void;
  onFrameChange?(frame: { width: number; height: number } | null): void;

  onPlainKeyDown?(e: KeyboardEvent): boolean;
  plainCursor?: 'end' | 'selectAll' | { replaceWith: string };
}

export interface IEditingService {
  begin(descriptor: IEditSessionDescriptor): void;
  exitActive(opts?: { discard?: boolean }): void;
  readonly editingWidgetId: string | null;
  readonly activeKernel: EditKernelKind | null;
  readonly richAttachPending: boolean;
  readonly session$: Subject<void>;
}
```

约束：

- **互斥**：全局单活动会话。`begin` 抢占旧会话时走完整退出序列
  （flush → 空文本策略 → onExit → detach）。
- **退出序列**：`clearTimeout → flushWrite（尾字）→ 空文本策略 →
onExit → 内核 detach`。
- 内核 `onExit`（Esc/点外）改为“请求退出会话”，转发 `exitActive`；
  flush 顺序归服务。

## 3. 双内核

| 维度   | html 内核（TipTap）                                                                                                                                             | plain 内核（textarea）                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 控件   | TEXT / STICKY / LINE / SHAPE                                                                                                                                    | mind 节点 / FRAME 标题 / LIFELINE 标签 / LINE 两端标签                                                 |
| 数据   | TipTap HTML 字符串                                                                                                                                              | 纯字符串                                                                                               |
| 落库   | `model.update({ text })`                                                                                                                                        | `MindNodeModel.setText` → observeSelf → 树重排                                                         |
| 定位   | attachAndRemember + 视口重放；量到首帧框高后重取一次 `getRect`，矩形变了才重定位（`getRect` 依赖框尺寸的描述符用——LINE 侧别文字的编辑框离线 = 框高 / 2 + 留隙） | commit 后重取 getRect 重定位                                                                           |
| 键位   | Esc 退出 / Cmd+Z 转发 Yjs / Enter 换行                                                                                                                          | Enter 提交退出 / Shift+Enter 换行 / Tab 建子 / Esc 丢弃（FRAME、LIFELINE 单行：Enter 含 Shift 恒提交） |
| IME    | TipTap 承载；同内容重入不重建                                                                                                                                   | 同节点重入不重建；首键竞态走“进编辑 + 全选”                                                            |
| 空文本 | emptyTextPolicy 声明                                                                                                                                            | keep（删节点走 Delete；FRAME / LIFELINE 空文本保留控件）                                               |

### 3.1 html 内核按需加载

`richTextEditor` 模块不在启动图里：`editingService` 只以类型引用它，运行时经
`richTextEditorLoader`（单例 Promise，失败清缓存可重试；`loaded` 同步读）动态
`import`。产物里 TipTap 及其依赖是独立 chunk，`index.html` 不预加载它。

预取（幂等，已就绪即零开销）：

- 启动收尾按 idle 调度一次（`requestIdleCallback`，无则 `setTimeout` 兜底）——
  独立于资产维护链的闸门（维护链可被配置 / E2E 关闭，预取不受影响）；只读标签
  不预取。
- 选区变为非空、工具切换时各触发一次。不按控件类型判定：注册表没有「编辑
  内核」声明，内核写死在各 descriptor 工厂里，服务内再维护一份类型清单只会
  成为第二事实源。

`begin()` 签名保持同步，两种路径：

- **已就绪**：同步 attach、量框、重取 `getRect`——IME、同目标重入 flush、LINE
  首帧量框都依赖这一次同步完成。
- **待装载**（预取尚未完成）：照常登记会话、调用 `onEnter`、广播 `session$`；
  attach 延后到加载完成，且只有该会话仍是当前会话（会话代次校验）时才执行。
  期间 `exitActive` / 抢占 / `dispose` 都安全：没有编辑器内容可 flush，空文本
  判定读 `descriptor.getContent()` 现值，空文本策略照常；加载失败记错并退出
  会话，不留「有会话无编辑器」的状态。窗口内键入不缓冲，焦点在 attach 时才
  落到编辑器；`onEnter` 已清出画布文字而编辑框尚未出现，文本在窗口内不可见。

**加载窗口输入闸门**（`richAttachPending`）：

- 键盘：pending 时焦点仍在画布，`shortcutGateAllows` 只看 DOM 焦点看不到这段
  状态；闸门显式判 pending——除 Esc 外全部快捷键不生效，Esc 走 `exitActive`
  （空文本策略照常）。避免 Backspace 删目标、字母切工具、Cmd+V 建件。
- 剪贴板：document 级 copy/cut/paste 与 `pasteAt` / `copySelected` 在 pending
  时一律 no-op（不建件、不改内部 buffer、不碰系统剪贴板）。
- 点外：pending 期挂 capture `pointerdown`，任意点外（画布空白、工具、撤销
  按钮、右键）立即退出；加载完成后不 attach、不抢焦点。
- attach 前校验：目标 model 仍存在；`document.activeElement` 不是输入控件 /
  宿主铬件；否则正常退出或 `exitActive({ discard: true })`。已就绪的同步路径
  不经过这些分支，逐帧行为不变。

## 4. profile 与 per-实例排版

- 每个控件类型一个 profile 工厂 `styleOf(model) => style`，收编编辑视觉常量。
- 演进三步：
  1. schema 加可选排版字段（optional 无 default，旧文档零迁移）；
  2. `styleOf` 改为「model override → profile 默认」；
  3. 渲染层消费同源字段 + ActionBar 排版项。
- 已落地：
  - `TypoFields`：TEXT/STICKY 含 fontSize/textColor/align/lineHeight；
    SHAPE 全含（align 默认 center）；LINE 含 fontSize/textColor。
  - `resolveTextStyle / resolveStickyTextStyle / resolveShapeTextStyle /
editStyleOf` 统一解析。
  - 主题默认色：light/dark 两套；per-实例 textColor 优先；STICKY/SHAPE 不主题化。
  - ActionBar 字号六档/对齐三态/文字色板/行高四档 + 改档重排。

### 默认文字色主题化

TEXT/LINE 没有 per-实例 `textColor` 时，默认色随主题切换：app 壳 theme state →
`Board` theme prop → 门面 `setTheme`（公共投影）→ `setTextTheme` +
`vmEngine.refreshAll()`。light/dark 两套色值放在
`packages/core/src/platform/textEngine/theme.ts`；per-实例 override 优先。
STICKY/SHAPE 的底色固定，文字默认色不参与主题化。

- marks：span 感知断行、htmlToDoc、DocDisplay span 级 fill/italic/underline。
- SHAPE 图形内文字 + autoHeight（隐式默认开，手动改高即关；只撑不缩；
  空文本不撑高；text + height 一个事务）。
- SYMBOL 外置标签（specs/symbol-widget §5）：`editStyleOf` 分支 16/1.5/center，
  字色 `resolveSymbolColor` 单源；编辑框 = 标签带中心（anchor center、宽 =
  可用宽，`getRect` 与渲染 `symbolLabelRect` 同源）；`getContent` 把纯文本
  label 转义进 `<p>`，提交端 `htmlToDoc` 段落提取 → 连续空白折一空格 →
  trim → 截 64 字素 → 只写 `label`（不改几何）；空文本 keep（空标签合法，
  标签带不塌陷）。

## 5. 验证锚点

- html 内核 + TEXT/STICKY：`textEditText.spec`。
- LINE：线上文字组 E2E；两端标签 `lineEndLabel.spec`。
- COMPARTMENT：逐栏编辑 `compartment.spec`；header/section 键位与 autoHeight 单测。
- mind：`mindService.test` + `mindNodeEdit.spec`（像素对齐 / IME）。
- 交叉互斥与编辑专项：编辑会话单测 + 全套 E2E。

## 6. 扩展点

- 新控件文字：一个 descriptor 工厂 + profile 注册，零改引擎。
- 第三内核（canvas 内联/多行 IME 专用）：按内核注册制扩展；会话状态机/节流/互斥复用。
- 排版扩展：schema 字段 + styleOf override + ActionBar schema 项。
- 图片/节点/线文字的编辑视觉共用 `IEditorAttachStyle`（anchor/widthMode/textAlign/frame）。

## 7. 明确不做

- 不改 IME 候选框跟随方案（docs/07 §8 挂账）。
- 不动 measure / docDisplay / textRenderService 渲染管线。
- 不做跨控件同时编辑；单会话是硬约束。
- 不在编辑器内维护独立 history；undo 统一走 Yjs UndoManager。
