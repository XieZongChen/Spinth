import type { Subject } from 'rxjs';

// ---- html 内核（TipTap）挂载样式 ----

/** 编辑器可视框（透明底 + 描边圆角——LINE 文字编辑态，参考同款选框语言） */
export interface IEditorFrameStyle {
  borderColor: string;
  borderWidth?: number;
  radius: number;
  padding: string;
}

/** attach 样式：前三项为必填基线，其余可选——不传 = TEXT/STICKY 现状（裸透明无框） */
export interface IEditorAttachStyle {
  fontSize: number;
  color: string;
  lineHeight: number;
  /** 画布字族（缺省 CANVAS_FONT_SANS；与 PIXI 渲染同源） */
  fontFamily?: string;
  /** 定位锚点：topleft（默认）= worldRect 左上；center = 元素中心对准 worldRect.x/y（LINE 文字） */
  anchor?: 'topleft' | 'center';
  /** 宽度：fixed（默认）= worldRect.width 世界尺寸（scale 只由 transform 承担）；content = max-content 随内容长宽（min 60/max 240 钳定） */
  widthMode?: 'fixed' | 'content';
  /** 段落对齐（跟随渲染的 per-实例 align；'right' 随 SHAPE 接入补齐——
   *  TypoFields/ALIGN_OPTIONS 本就有三态，类型此前窄了） */
  textAlign?: 'left' | 'center' | 'right';
  /** edit 态 focus 落点：keep（默认）= 恢复上一会话的选区；end = 内容末尾。
   *  TipTap 单例跨会话不清 selection——二次进入同内容时 setContent 被守卫
   *  跳过、focus() 会恢复旧选区（LINE 二次编辑「蓝色选区块残留」根因） */
  cursor?: 'keep' | 'end';
  frame?: IEditorFrameStyle;
  /** 控件旋转角（弧度，docs/03-render-and-interaction/selection-and-transform.md）：编辑框随旋转——定位点转世界、transform
   *  加 rotate；缺省 0（未旋转零变化） */
  rotation?: number;
  /** 高度：content（默认）= 内容撑起；fixed = worldRect.height×scale 显式
   *  定高（STICKY 编辑框盖满整张便签，只盖一行） */
  heightMode?: 'fixed' | 'content';
  /** 独立内边距（无 frame 时生效——STICKY 全盖框的文字内缩） */
  padding?: string;
  /** 单行语义（SYMBOL）：Enter 提交退出，不产出多段 */
  singleLine?: boolean;
}

// ---- 统一编辑会话（docs/03-render-and-interaction/text-and-editing.md：descriptor 协议 + 双内核 + 全局互斥） ----

export type EditKernelKind = 'html' | 'plain';

/**
 * plain 内核（textarea）编辑样式：与 pixi Text 逐像素对齐所需。
 * lineHeightPx 是**像素值**非倍数——pixi Text 未设 lineHeight 时按 fontSize 度量
 * （mind 编辑器「1.3 倍行高编辑瞬间重影」教训，docs/04-widgets-and-diagrams/tree-diagrams.md）
 */
export interface IPlainEditorStyle {
  /** 世界 px（内核内部 ×scale 应用到 DOM） */
  fontSize: number;
  /** 与渲染侧行高一致（缺省 = fontSize） */
  lineHeightPx: number;
  color: string;
  background: string;
  fontWeight?: string;
  borderRadius?: number;
  /** 描边色 / 世界 px 宽（树节点卡片描边；内核 ×scale，outline 绘制不吃内容宽） */
  borderColor?: string;
  borderWidth?: number;
  /** 文字对齐（编辑器与画布渲染同向，html 内核 textAlign 的 plain 对应项）；
   *  缺省靠左（FRAME 标题 / 脑图节点）；居中渲染的单行标签声明 center */
  textAlign?: 'left' | 'center' | 'right';
  /** 世界 px（内核内部 ×scale） */
  paddingX: number;
  paddingY: number;
  /** 世界 px 上限（缺省不限） */
  maxWidth?: number;
}

/** 编辑会话描述符（docs/03-render-and-interaction/text-and-editing.md）：内核无关的会话契约——控件侧声明一次编辑的全部事实 */
export interface IEditSessionDescriptor {
  /** 编辑目标 widget id（mind 节点 = 所属 MIND_MAP widget id） */
  widgetId: string;
  /** 内核：html = TipTap（TEXT/STICKY/LINE/SHAPE）；plain = textarea（mind 节点） */
  kernel: EditKernelKind;
  /** plain 内核重入判据（mind = nodeId；同 widgetId 不同 nodeKey 必须重建——
   *  IME 合成中重进同节点不重建编辑器，合成会话不被撕掉） */
  nodeKey?: string;
  /** 编辑器世界定位。可重复求值：plain 内核每次 commit 后重取（树重排节点会动）；
   *  html 内核进会话取一次 + 视口变化由内核重放 */
  getRect(): { x: number; y: number; width: number; height: number; rotation?: number };
  /** 初始内容（html 内核 = TipTap HTML；plain 内核 = 纯字符串） */
  getContent(): string;
  /** 编辑视觉（html = IEditorAttachStyle；plain = IPlainEditorStyle） */
  style: IEditorAttachStyle | IPlainEditorStyle;
  /** 34ms 节流后落库（服务统一节流；控件尾巴在此：autoHeight / textRatio 合并 /
   *  mind 的 setText→树重排） */
  onCommit(content: string): void;
  /** 空文本退出策略：'delete-widget'（TEXT/STICKY）/ 'keep'（LINE / SHAPE / mind 节点） */
  emptyTextPolicy: 'delete-widget' | 'keep';
  /** 进会话视觉钩子——主要用法：TEXT/STICKY/SHAPE 的 setTextEditing(true)
   *  （画布文字清出 + 编辑期 render 早退，docs/03-render-and-interaction/text-and-editing.md）；LINE 收手柄 / mind 建焦点态 */
  onEnter?(): void;
  /** 退会话收尾钩子——在 flush 与空文本策略之后调用（TEXT/STICKY/SHAPE 复位
   *  画布文字并 refresh / LINE 清镂空补 tick、恢复手柄 / mind 焦点恢复）。
   *  discarded = Esc 丢弃退出（不落库不恢复焦点） */
  onExit?(isEmptyText: boolean, meta: { discarded: boolean }): void;
  /** 打字即时量框（不等节流）：LINE 喂镂空；TEXT/STICKY 不实现零开销 */
  onFrameChange?(frame: { width: number; height: number } | null): void;
  /** plain 内核键位拦截（返回 true = 已消费）：mind 的 Tab 建子 / Enter 提交 /
   *  Cmd±缩放。Esc 由内核默认处理（discard 退出） */
  onPlainKeyDown?(e: KeyboardEvent): boolean;
  /** plain 内核初始光标语义（mind 三态选区：落尾 / 全选 / 键入替换） */
  plainCursor?: 'end' | 'selectAll' | { replaceWith: string };
  /** 是否提供富文本格式能力（缺省 true）。纯文本渲染控件（SYMBOL / LINE）设 false：
   *  EditingService 不发射 richFormatState$，ActionBar 不展示 B/I/U/S/列表格式组 */
  allowRichFormat?: boolean;
}

/** 内联富文本可切换格式（docs/03-render-and-interaction/text-and-editing.md） */
export type RichMarkKind = 'bold' | 'italic' | 'underline' | 'strike' | 'bulletList';

/** html 编辑态五维格式态；非 html 会话恒 null（BoardOutputs.richFormatState$） */
export interface IRichFormatState {
  widgetId: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  bulletList: boolean;
}

/** 统一编辑会话服务（docs/03-render-and-interaction/text-and-editing.md）：跨控件编辑互斥 + 会话生命周期/节流单源 */
export interface IEditingService {
  /** 进入（或切换到）一个编辑会话：已有活动会话先干净退出（flush → 空文本策略 →
   *  onExit → detach），零残留 */
  begin(descriptor: IEditSessionDescriptor): void;
  /** 退出当前活动会话（Esc / 点外 / dispose / 宿主主动——统一出口，flush 尾字保证）；
   *  discard = 丢弃 pending 不落库（mind Esc 语义） */
  exitActive(opts?: { discard?: boolean }): void;
  /** 当前活动会话的 widget id（各 service 的 editingWidgetId 转发源） */
  readonly editingWidgetId: string | null;
  /** 活动内核（无会话 null）——键位分流/手柄守卫用 */
  readonly activeKernel: EditKernelKind | null;
  /** html 会话已登记但编辑器尚未 attach（加载窗口；docs/03-render-and-interaction/text-and-editing.md） */
  readonly richAttachPending: boolean;
  /** 会话开始/结束广播（手柄守卫/选区框/awareness 跟随的重算触发器） */
  readonly session$: Subject<void>;
}

/** 统一编辑会话的控件级入口（TEXT / STICKY / SHAPE 由 TextService 实现）：平台层的双击、
 *  快捷键等入口只认本契约，不依赖具体控件 Service */
export interface IWidgetTextEditEntry {
  enterEdit(id: string): void;
}
