import { RectWidgetTrait } from '../../traits/rectWidgetTrait';
import type {
  IInlineEditSession,
  IInlineEditableTrait,
  InlineEditDataInput,
} from '../../traits/inlineEditableTrait';
import {
  TEXT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  TEXT_MIN_WIDTH,
  TEXT_PADDING,
  createTextEditSession,
} from './textEditSession';
export { TEXT_FONT_SIZE, TEXT_LINE_HEIGHT, TEXT_MIN_WIDTH, TEXT_PADDING };
import { markRender } from '../../common/render';
import { measureDoc, createCanvasMeasurer, type IDocView } from '../../platform/textEngine/measure';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';
import { defaultTextColor, textThemeVersion } from '../../common/theme';
import {
  CANVAS_FONT_SANS,
  FONT_SIZE_OPTIONS,
  TEXT_FONT_SIZE_STEPS,
  resolveFontFamily,
  type FontFamilyKey,
} from '../../common/font';
export { FONT_SIZE_OPTIONS, TEXT_FONT_SIZE_STEPS };
import { DocDisplay, type ITextRenderService } from '../../platform/textEngine/docDisplay';
import type { IRect } from '../../common/geometry';
import type { TextData } from '../../types';

/** 文本控件默认样式（视觉规格：与 DOM 编辑器一致保证像素对齐） */
export const TEXT_FONT = CANVAS_FONT_SANS;
/** 点击创建的默认控件宽（文字元素特性：初始容纳一行标题/短句——曾 40+16=56
 *  窄框致密集换行，挂账清理；各元素默认尺寸矩阵见 docs/03-render-and-interaction/text-and-editing.md） */
export const TEXT_DEFAULT_WIDTH = 240;

/** HTML → 纯文本（自本文件收单源至 platform/textEngine/plainText.ts，
 *  编辑会话——EditingService 与渲染降级共用；re-export 保旧 import 路径） */
import { htmlToPlainText } from '../../platform/textEngine/plainText';
export { htmlToPlainText };

/** 排版解析（docs/03-render-and-interaction/text-and-editing.md per-实例：model override → 控件常量默认）——
 *  渲染（measureDoc/DocDisplay）与编辑 profile（textService）同源消费 */
export function resolveTextStyle(state: {
  fontSize?: number;
  textColor?: string;
  lineHeight?: number;
  fontFamily?: FontFamilyKey;
}): {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  color: string;
} {
  return {
    fontFamily: resolveFontFamily(state.fontFamily),
    fontSize: state.fontSize ?? TEXT_FONT_SIZE,
    lineHeight: state.lineHeight ?? TEXT_LINE_HEIGHT,
    // 主题默认色（docs/03-render-and-interaction/text-and-editing.md C2）：per-实例 textColor 优先，无 override 随主题
    color: state.textColor ?? defaultTextColor(),
  };
}

/**
 * 文本控件视图层（preview 态）：measureDoc（含 marks/排版 override）→ DocDisplay
 * 两级渲染 + 主题版本/排版键守卫的纯平移快速路径。select/edit 态由统一编辑会话
 * EditingService 编排（docs/03-render-and-interaction/text-and-editing.md），本类仅经 setTextEditing 钩子配合（隐藏/早退）。
 */
export class TextVm extends RectWidgetTrait<TextData & IRect> implements IInlineEditableTrait {
  private docDisplay: DocDisplay | null = null;
  /** 上次渲染的主题版本（快速路径守卫——主题变化不在 state diff 里，需显式比对） */
  private renderedThemeVer = -1;
  /** 编辑态开关（descriptor onEnter/onExit 闭包直调，STICKY/SHAPE 同模式）：
   *  进编辑清出 docDisplay（真隐藏）+ 编辑期 render 早退；退出自 refresh——
   *  全量恢复由 docDisplay===null 保证（快速路径首条件不命中），单源不变量 */
  private _textEditing = false;

  getEditSession(data: InlineEditDataInput): IInlineEditSession {
    return createTextEditSession(data);
  }

  setTextEditing(editing: boolean): void {
    if (this._textEditing === editing) return;
    this._textEditing = editing;
    if (!editing) {
      // 退出强制全量恢复：refresh = render(state,state) 绕写前 diff（「state 无
      // 新变化则 render 不跑」）；docDisplay 为 null 使快速路径不命中；与最后
      // flush 的微任务 render 可能一次冗余——最终一致
      this.refresh();
      return;
    }
    // 进编辑：立即清出画布文字（防双显窗口期——早退不再维护 docDisplay）
    this.docDisplay?.destroy();
    this.docDisplay = null;
    markRender();
  }

  /** 纹理服务经构造注入（无服务时 DocDisplay 恒为高清 Text 模式，单测路径） */
  constructor(private readonly textRender: ITextRenderService | null = null) {
    super({
      id: '',
      type: 'TEXT',
      zOrder: '',
      text: '',
      fontSize: undefined,
      textColor: undefined,
      align: undefined,
      lineHeight: undefined,
      fontFamily: undefined,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
    this.root.eventMode = 'none';
  }

  override render(prev: TextData & IRect, next: TextData & IRect): void {
    // 编辑期早退（节能隐藏，STICKY/SHAPE 同模式）：34ms 落库触发的重绘全免；
    // setState/onStateChanged$ 广播链不受影响（短路只能放 render 内）
    if (this._textEditing) {
      this.applyRootTransform(next.x, next.y, next.width, next.height, next.rotation ?? 0);
      return;
    }
    // ⑧ 复用（docs/03-render-and-interaction/performance.md ⑧）：text/width（断行输入）与排版 override 全未变 =
    // 纯几何平移——复用 DocDisplay 只改 position，跳过 DOMParser/measureDoc/
    // 纹理重建（排版键必须纳入守卫：改字号被当平移跳过 = 丢渲染；主题版本
    // 同理——主题切换不进 state diff，经 renderedThemeVer 显式守卫）
    if (
      this.docDisplay &&
      prev.text === next.text &&
      prev.width === next.width &&
      prev.fontSize === next.fontSize &&
      prev.textColor === next.textColor &&
      prev.align === next.align &&
      prev.lineHeight === next.lineHeight &&
      prev.fontFamily === next.fontFamily &&
      this.renderedThemeVer === textThemeVersion()
    ) {
      this.applyRootTransform(next.x, next.y, next.width, next.height, next.rotation ?? 0);
      // 位置变化影响可视性/清晰度档位（拖出屏幕应降级、拖回应升级）——
      // 曾只靠 vpBounds/vpScale 触发，拖动出屏永远不重评（docs/03-render-and-interaction/performance.md P3 ① 尾巴）
      this.textRender?.markDirty();
      return;
    }
    this.renderedThemeVer = textThemeVersion();
    const innerWidth = Math.max(next.width - TEXT_PADDING * 2, 1);
    const style = resolveTextStyle(next);
    const view: IDocView = measureDoc(
      {
        // marks 渲染（docs/03-render-and-interaction/text-and-editing.md 刀 3）：TipTap HTML → 段落 span（bold/color）；
        // 段对象浅拷贝补 align（spans 共享只读，不污染解析缓存）
        paragraphs: htmlToDoc(next.text).map((p) => ({ ...p, align: next.align })),
        maxWidth: innerWidth,
        style,
      },
      { measurer: createCanvasMeasurer() },
    );
    this.docDisplay?.destroy();
    this.docDisplay = new DocDisplay(view, style, this.textRender);
    this.docDisplay.position.set(TEXT_PADDING, TEXT_PADDING);
    // 清旧 child 后挂新
    for (const c of [...this.root.children]) c.destroy();
    this.root.addChild(this.docDisplay);
    this.applyRootTransform(next.x, next.y, next.width, next.height, next.rotation ?? 0);
    // 拖拽/缩放反馈用过 root.scale，全量渲染归位时重置（applyRootTransform
    // 不碰 scale——「快速路径不碰 scale」是既定语义，docs/03-render-and-interaction/performance.md ⑧ 探针同源）
    this.root.scale.set(1);
  }

  override dispose(): void {
    this.docDisplay?.destroy();
    super.dispose();
  }
}
