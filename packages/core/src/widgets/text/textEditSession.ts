import { resolveFontFamily, type FontFamilyKey } from '../../common/font';
import { defaultTextColor } from '../../common/theme';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';
import { createCanvasMeasurer, measureDoc } from '../../platform/textEngine/measure';
import type { IInlineEditSession, InlineEditDataInput } from '../../traits/inlineEditableTrait';
import type { IEditorAttachStyle } from '../../types';

/** 文本控件默认排版与编辑几何常量（渲染与 DOM 编辑器同源，保证像素对齐） */
export const TEXT_FONT_SIZE = 16;
export const TEXT_LINE_HEIGHT = 1.5;
export const TEXT_MIN_WIDTH = 40;
export const TEXT_PADDING = 8;

type TextEditData = {
  fontSize?: number;
  textColor?: string;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  fontFamily?: FontFamilyKey;
};

/** 文本控件编辑样式：per-实例排版优先，缺省回落常量与主题默认字色 */
export function textEditStyleOf(data: TextEditData): IEditorAttachStyle {
  return {
    fontSize: data.fontSize ?? TEXT_FONT_SIZE,
    lineHeight: data.lineHeight ?? TEXT_LINE_HEIGHT,
    color: data.textColor ?? defaultTextColor(),
    fontFamily: resolveFontFamily(data.fontFamily),
    textAlign: data.align ?? 'left',
  };
}

/** 构造 TEXT 控件内联编辑会话：支持富文本、空文本删控件、提交双向自适应高度 */
export function createTextEditSession(data: InlineEditDataInput): IInlineEditSession {
  const style = textEditStyleOf(data as TextEditData);
  const measureStyle = {
    fontFamily: style.fontFamily ?? resolveFontFamily(undefined),
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    color: style.color,
  };
  return {
    allowRichFormat: true,
    emptyTextPolicy: 'delete-widget',
    canReflowHeight: true,
    style,
    getRect: (hostGeom) => {
      const b = hostGeom.rect;
      return {
        x: b.x + TEXT_PADDING,
        y: b.y + TEXT_PADDING,
        width: Math.max(b.width - TEXT_PADDING * 2, TEXT_MIN_WIDTH),
        height: b.height,
        rotation: hostGeom.rotation,
      };
    },
    getContent: (cur) => String((cur as { text?: unknown }).text ?? '<p></p>'),
    commit: (html, ctx) => {
      const b = ctx.localRect;
      const m = measureDoc(
        {
          paragraphs: htmlToDoc(html),
          maxWidth: Math.max(b.width - TEXT_PADDING * 2, 1),
          style: measureStyle,
        },
        { measurer: createCanvasMeasurer() },
      );
      const newHeight = m.height + TEXT_PADDING * 2;
      ctx.model.update({ text: html } as never);
      if (Math.abs(b.height - newHeight) > 0.5) {
        ctx.model.updateRect({ height: newHeight });
      }
    },
  };
}
