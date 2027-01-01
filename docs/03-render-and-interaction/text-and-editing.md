# 文本渲染、测量引擎与统一编辑会话

## 1. 设计目标与三态文本模型

Canvas 无法原生承载 IME、选区与光标编辑，而 DOM 编辑器无法独立随无限画布平滑渲染。spinth 采用**三态双内核架构**：非编辑态使用 PIXI 两级纹理/文本树渲染，编辑态在统一 DOM 浮层挂载双内核（TipTap 富文本 / 裸 `textarea` 纯文本），两者逐像素对齐。

| 模式      | DOM 编辑器               | PIXI 渲染            | 用途                                                                                                                                                                                                                              |
| --------- | ------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preview` | 未挂载                   | 可见（两级渲染）     | 默认浏览与选中态                                                                                                                                                                                                                  |
| `select`  | 预留态（透明、不接指针） | 可见                 | 规格预留                                                                                                                                                                                                                          |
| `edit`    | 可见可编辑               | 隐藏对应文本防止重影 | 激活文字编辑（`TEXT / STICKY / SHAPE` 双击或单选按 `Enter`；`SYMBOL / FRAME / COMPARTMENT / LIFELINE` 与树节点选中态激活；连线中部文字与两端标签走各自专用编辑入口）；底板/图形仍按样式与几何变化重绘（编辑期改色、撑高即时生效） |

## 2. 内容模型、测量引擎与两级渲染

### 2.1 富文本与纯文本模型

- **TipTap HTML 模型**（`TEXT` / `STICKY` / `SHAPE` / `LINE` 中部文字）：`StarterKit(undoRedo: false) + TextStyle + Color`，支持粗体 `<strong>`、斜体 `<em>`、下划线 `<u>` 与行内颜色 `<span style="color:…">`。解析器 `htmlToDoc` 带 LRU(500) 缓存，判空与降级走 `htmlToPlainText`。
- **单行标签模型**（`SYMBOL` / `FRAME` / `LIFELINE` / `LINE` 两端标签）：纯文本落库，清洗由 `platform/textEngine/labelText` 单源执行（`clampSingleLineLabel`：空白折一 + trim + 按字素截断 ≤64），渲染期按可用宽逐字素截断并补省略号（`truncateLabelToWidth`），数据恒存完整文本。

### 2.2 测量引擎（`measureDoc`）

- 输入 `IDocInput { paragraphs, maxWidth, style }`，输出带精确 span 坐标的视图树 `IDocView（Doc → Paragraph → Line → Span）`。
- **span 感知断行**：字素流携带 bold/italic 样式宽度参与断行，成行后相邻同样式归并；支持 `break-word`（默认，空白分词整词放置 + 超宽词按字素拆）与 `break-all`（`Intl.Segmenter` 字素迭代）；段落对齐在测量阶段直接烘焙进 `span.rect.x`。
- **测量缓存**：底层基于 Canvas `measureText` + `LruMeasureCache`（上限 2000，超过 128 字符不缓存；缓存键含 bold/italic/字号/字族，不含 color/underline）。

### 2.3 两级文字渲染与主题化

- **两级 LOD 渲染**：默认渲染低清快照纹理（`resolution = max(1, MIN_TEXT_LINE_HEIGHT / lineHeight) × dpr`）；当控件与视口相交且 `lineHeight × vpScale > 10px` 时自动升级为真实 PIXI 文本树（`buildTextTree`，`resolution = scale × dpr`，下划线手绘 `Graphics` 细线）。屏内缩放分辨率漂移超过 10% 才原地更新，不重建树；切换快照时连同 `textureSource` 一起销毁防 GPU 泄漏。
- **per-实例排版（`TypoFields`）**：全部 optional 零迁移——`TEXT` / `STICKY` / `SHAPE` 含 `fontSize / textColor / align / lineHeight / fontFamily`（`SHAPE` 默认居中），`LINE` 含 `fontSize / textColor`（恒居中）。`fontFamily` 取 `sans / mono / hand`，缺省 `sans`；渲染排版解析（`resolveTextStyle` / `resolveShapeTextStyle` / `resolveStickyTextStyle`）与编辑会话样式（`textEditStyleOf` / `shapeEditStyleOf` / `stickyEditStyleOf` / `symbolEditStyleOf`）同源合并「实例 override → 控件/主题默认」。
- **画布字体单一源**：`common/font.ts` 的 `CANVAS_FONT_SANS / MONO / HAND` 同时供 PIXI 渲染、Canvas `measureText`、TipTap 编辑器与 Plain 编辑器消费；字体切换会触发文本重排（`autoHeight` 重新撑高），当前编辑会话也会实时重放 font-family。
- **主题默认色**：`TEXT`、`LINE`、无填充 `SHAPE`、`LIFELINE` 标签及未着色 `SYMBOL` 默认文字色随浅/深主题切换（`setTheme → setTextTheme + vmEngine.refreshAll()`）；`FRAME` / `COMPARTMENT` 的默认浅中性填充在深色下映射为暗面，其默认标题/正文色按有效底色派生；实色 `STICKY` / `SHAPE` 与显式 `textColor` / `titleColor` 优先固定，不随主题反转。

## 3. DOM–画布对齐与统一编辑会话（`EditingService`）

DOM 编辑层挂载在全局唯一 `#spinth-text-layer`（`fixed` 定位，位于画布之上、UI 浮层之下），通过 `viewport.worldToClient(rect)` 定位并以 `transform: scale(vpScale)` 缩放，订阅 `vpScale$ / vpBounds$` 自动重放同步。DOM 的 `width/height` 使用**世界坐标尺寸**（`box-sizing: border-box`），缩放只由 `transform` 承担——视觉尺寸恒为世界尺寸 × `vpScale`，与画布控件逐像素对齐。编辑器内不维护独立 undo 历史，`Cmd/Ctrl+Z` 统一转发至 Yjs UndoManager。

### 3.1 内联编辑契约与全局互斥

- **内联会话契约（`IInlineEditableTrait`）**：`TEXT / STICKY / SHAPE / SYMBOL` 的 Vm 实现 `traits/inlineEditableTrait.ts` 的 `IInlineEditableTrait`，内聚提供各自的 `IInlineEditSession`（`xxxEditSession.ts` 中的 `create*EditSession` 与 `*EditStyleOf`）；`TextService` 经 `isInlineEditable(vm)` 取会话描述并组装 `IEditSessionDescriptor`（`kernel: 'html'`），零控件类型分支：

```ts
export interface IInlineEditableTrait {
  getEditSession(data: InlineEditDataInput): IInlineEditSession;
  setTextEditing(editing: boolean): void;
}

export interface IInlineEditSession {
  readonly allowRichFormat: boolean;
  readonly emptyTextPolicy: 'delete-widget' | 'keep';
  readonly canReflowHeight: boolean;
  readonly style: IEditorAttachStyle;
  getRect(hostGeom: IHostGeom): {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation?: number;
  };
  getContent(data: InlineEditDataInput): string;
  commit(html: string, ctx: IInlineEditCommitCtx): void;
}
```

- **专用编辑器与 Descriptor 协议**：`platform/textEngine/editingService.ts` 是全部文字编辑的唯一会话宿主，消费 `IEditSessionDescriptor`（`kernel: 'html' | 'plain'`，含 `nodeKey`、`getRect / getContent / style / onCommit`、`emptyTextPolicy`、`onExit / onFrameChange / onPlainKeyDown / plainCursor` 等）。`LINE` 中部文字与两端标签、树节点、`FRAME` 标题、`LIFELINE` 标签、`COMPARTMENT` 逐栏由各自专用编辑器（`lineTextEditor` / `lineEndLabelEditor` / `treeNodeEditor` / `frameTitleEditor` / `lifelineLabelEditor` / `compartmentEditor`）直接构造 descriptor；其中 `FRAME` / `LIFELINE` / `COMPARTMENT` 复用 `traits/plainEditTrait.ts` 的 `beginPlainWidgetEdit` / `finishPlainWidgetEdit`。
- **编辑入口（`EditRouterService`）**：`platform/interaction/editRouterService.ts` 统一收口三类触发源——画布双击（window capture，仅 `cursor` 模式、可写、非拖拽/缩放/编辑中）、选中态激活（`selector.activated$`）与键盘 `Enter`（仅 `cursor` 模式、非编辑中、单选）。各纵向控件服务向 `register(type, triggers, handler)` 自注册：`SHAPE / TEXT / STICKY` 注册 `['dblclick', 'enter']`，`SYMBOL / FRAME / COMPARTMENT / LIFELINE` 与树图类型注册 `['activate']`；锁定件统一发 `LOCKED_HINT_CODE` 阻断；平台层不持有控件类型分支。
- **单会话强互斥**：全局同时至多存在一个编辑会话；新 `begin()` 抢占旧会话或 `exitActive()` 时严格按序执行：`clearTimeout → flush 尾字 → emptyTextPolicy → onExit → 内核 detach`。
- **编辑入口行为**：便签单击放置后立即回 cursor、选中并进入编辑，编辑态首帧仍先绘制底板再清文字；拖拽创建便签仍只选中不弹编辑器（emptyTextPolicy 维持 keep）。树图工具按下创建后只选中整图并聚焦根节点，同一次松手不自动打开节点编辑器（再次单击或键入进入）。
- **编辑态装饰抑制**：任一图元进入文本编辑会话后，`RectEditorService` 的缩放手柄与旋转热区、`LineHoverOverlay` 的四向 Quick-Add 点与幽灵预览全部收起；`editingService.session$` 在进入/退出时同步调用 `rectEditor.refreshSelection()` 与 `lineService.refreshOverlay()`，退出后按当前选区恢复。
- **几何重放保选区**：`move()` 与视口缩放/平移触发的 `syncTransform()` 只重放几何/样式（`contentReplay:false`），不回灌内容、不执行 `focus('end')`，编辑中的选区/光标保持原位。
- **节流与即时量框**：内容提交经 `34ms` 节流写 Model；`onFrameChange` 同步上报实时几何框（供 `LINE` 首帧镂空与侧别编辑框二次重取 `getRect` 精确定位）；`TEXT` / `SHAPE` / `COMPARTMENT` 提交后按 `measureDoc` 自动撑高（`autoHeight`，漂移 `> 0.5px` 才写回，手动拉高后关闭）；`STICKY` 只撑不缩（空文本/删字不改高，内容超出当前高才增高）。提交后编辑器框重取 `getRect` 跟随新几何。
- **内联格式态与选区保活**：html 会话经 `richFormatState$` 发射 `{ widgetId, bold, italic, underline, strike, bulletList }`，ActionBar 格式组消费并以 `toggleRichMark` 写回；格式按钮 `pointerdown/mousedown preventDefault`，编辑器点外退出监听放过整条 `[data-spinth-action-bar]`，点按钮不丢 TipTap 选区。`allowRichFormat: false` 的纯文本渲染控件（SYMBOL / LINE）不发射格式态，格式组不出现。
- **PIXI marks 保真**：`htmlDoc` 解析 `S/DEL/STRIKE` → span.strike；`measure` 透传且不参与宽度；`docDisplay` 以 `STRIKE_Y_RATIO=0.52` 手绘删除线。顶层 `UL/OL` 的每个直接 `LI` 首段插入 `• ` / `n. ` 前缀；编辑态 DOM 列表用 `list-style: none` + `li > p:first-child::before` 生成同款前缀（`<p>` 保持 `display:block`），符号与首行同一行盒并随 `text-align` 对齐，`li > p` 零段距；只有 LI 首段带前缀，与 PIXI 解析同口径。`#spinth-text-layer p` 显式 `margin: 0`，保证富文本 DOM 段落与 `measureDoc` 的段内/段间行距一致。

### 3.2 双内核与控件覆盖矩阵

| 控件                               | 编排接入点               | 内核                | 键位、空文本与定位特征                                                                                                                          |
| ---------------------------------- | ------------------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `TEXT` / `STICKY`                  | `textService.ts`         | `html`（TipTap）    | `Enter` 换行、`Esc` 退出；`TEXT` 空删控件，`STICKY` 空保留；`TEXT` 双向 `autoHeight`，`STICKY` 只撑不缩                                         |
| `SHAPE`                            | `textService.ts`         | `html`（TipTap）    | 形状内接矩形定位；空保留；默认居中；`autoHeight` 仅撑不缩                                                                                       |
| `SYMBOL`                           | `textService.ts`         | `html`（TipTap）    | 标签带中心定位；`singleLine` 在 ProseMirror `handleKeyDown` 拦截 Enter/Shift+Enter 后提交；转纯文本 `label`（≤64 字素）；空保留；无富文本格式组 |
| `LINE` 中部文字                    | `lineTextEditor.ts`      | `html`（TipTap）    | `textRatio` + `textSide` 锚定；`max-content`（60–240）；实时量框驱动镂空；空保留；画布/编辑框统一 220px 折行、无格式组                          |
| `LINE` 两端标签                    | `lineEndLabelEditor.ts`  | `plain`（textarea） | `nodeKey: 'startLabel' / 'endLabel'`；`Enter` 恒提交；空清字段                                                                                  |
| 树节点（`MIND_MAP` / `ORG_CHART`） | `treeNodeEditor.ts`      | `plain`（textarea） | `nodeKey = nodeId`；`Enter` 提交、`Shift+Enter` 换行、`Tab` 建子；提交触发树重排                                                                |
| `FRAME` / 多泳道标题               | `frameTitleEditor.ts`    | `plain`（textarea） | `nodeKey: 'title' / 'lane:i'`；标题带实时定位；单行 `Enter` 恒提交；空保留                                                                      |
| `LIFELINE` 标签                    | `lifelineLabelEditor.ts` | `plain`（textarea） | 头框标签带居中定位；单行 `Enter` 恒提交；空保留；actor 透明底                                                                                   |
| `COMPARTMENT` 逐栏                 | `compartmentEditor.ts`   | `plain`（textarea） | `nodeKey: 'header' / 'section:i'`；header 单行 `Enter` 提交，section 多行 `Cmd/Ctrl+Enter` 提交；空保留                                         |

### 3.3 `html` 内核懒加载与输入闸门

双内核按对偶命名：纯文本 `PlainTextKernel`（`plainTextKernel.ts`，裸 `textarea`）与富文本 `RichTextKernel`（`richTextKernel.ts`，TipTap）；`RichTextKernelLoader`（`richTextKernelLoader.ts`，默认实例 `richTextKernelLoader`）以单例 Promise 去重并动态按需加载 `richTextKernel`，失败清缓存，组合根在可写文档的 idle 期预取、只读标签不预取。冷路径待装载期间通过 `richAttachPending` 封锁画布快捷键（除 `Esc`）、剪贴板与点外操作（完整机制见 [performance.md](performance.md)）。

## 4. 已知边界

- IME 由浏览器原生 `contenteditable` / `textarea` 承载（同节点重入不重建以保住合成态，`plain` 内核带 `isComposing` 守卫），IME 候选框自定义跟随光标列为挂账；
- 不支持跨控件同时多光标编辑。
