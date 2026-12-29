import { resolveFontFamily, type FontFamilyKey } from '../../common/font';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';
import { createCanvasMeasurer, measureDoc } from '../../platform/textEngine/measure';
import { htmlToPlainText } from '../../platform/textEngine/plainText';
import type { IInlineEditSession, InlineEditDataInput } from '../../traits/inlineEditableTrait';
import type { IEditorAttachStyle } from '../../types';

/** 便签文本默认排版与内边距常量（渲染与编辑会话同源） */
export const STICKY_FONT_SIZE = 15;
export const STICKY_LINE_HEIGHT = 1.45;
export const STICKY_PADDING = 16;
export const STICKY_TEXT_COLOR = '#4a3f35';

type StickyEditData = {
  fontSize?: number;
  textColor?: string;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  fontFamily?: FontFamilyKey;
};

/** 便签编辑样式：全盖定高框 + 16px 内边距，浅黄底恒配深字 */
export function stickyEditStyleOf(data: StickyEditData): IEditorAttachStyle {
  return {
    fontSize: data.fontSize ?? STICKY_FONT_SIZE,
    lineHeight: data.lineHeight ?? STICKY_LINE_HEIGHT,
    color: data.textColor ?? STICKY_TEXT_COLOR,
    fontFamily: resolveFontFamily(data.fontFamily),
    textAlign: data.align ?? 'left',
    heightMode: 'fixed',
    padding: `${STICKY_PADDING}px`,
  };
}

/** 构造 STICKY 控件内联编辑会话：支持富文本、空文本保留、非空提交只撑不缩且 text+height 同事务 */
export function createStickyEditSession(data: InlineEditDataInput): IInlineEditSession {
  const style = stickyEditStyleOf(data as StickyEditData);
  const measureStyle = {
    fontFamily: style.fontFamily ?? resolveFontFamily(undefined),
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    color: style.color,
  };
  return {
    allowRichFormat: true,
    emptyTextPolicy: 'keep',
    canReflowHeight: true,
    style,
    getRect: (hostGeom) => {
      const b = hostGeom.rect;
      return {
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        rotation: hostGeom.rotation,
      };
    },
    getContent: (cur) => String((cur as { text?: unknown }).text ?? '<p></p>'),
    commit: (html, ctx) => {
      if (!htmlToPlainText(html).trim()) {
        ctx.model.update({ text: html } as never);
        return;
      }
      const b = ctx.localRect;
      const m = measureDoc(
        {
          paragraphs: htmlToDoc(html),
          maxWidth: Math.max(b.width - STICKY_PADDING * 2, 1),
          style: measureStyle,
        },
        { measurer: createCanvasMeasurer() },
      );
      const targetH = Math.max(m.height + STICKY_PADDING * 2, b.height);
      ctx.transact(() => {
        ctx.model.update({ text: html } as never);
        if (targetH - b.height > 0.5) {
          ctx.model.updateRect({ height: targetH });
        }
      });
    },
  };
}
