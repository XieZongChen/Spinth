import { resolveFontFamily, type FontFamilyKey } from '../../common/font';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';
import { createCanvasMeasurer, measureDoc } from '../../platform/textEngine/measure';
import { htmlToPlainText } from '../../platform/textEngine/plainText';
import type { IInlineEditSession, InlineEditDataInput } from '../../traits/inlineEditableTrait';
import type { IEditorAttachStyle, ShapeType } from '../../types';
import { insetRectOf, shapeHeightFromTextHeight } from './shapeGeometry';
import { defaultTextColorForFill } from './shapeStyle';

/** 图形内文字排版常量（渲染与编辑会话同源） */
export const SHAPE_TEXT_FONT_SIZE = 14;
export const SHAPE_LINE_HEIGHT = 1.5;
const SHAPE_MIN_EDIT_WIDTH = 40;

type ShapeEditData = {
  fontSize?: number;
  textColor?: string;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  fill?: 'solid' | 'none';
  color?: string;
  fontFamily?: FontFamilyKey;
  shapeType?: ShapeType;
  autoHeight?: boolean;
};

/** 图形编辑样式：居中锚定，缺省字色随填充与主题自适应 */
export function shapeEditStyleOf(data: ShapeEditData): IEditorAttachStyle {
  return {
    fontSize: data.fontSize ?? SHAPE_TEXT_FONT_SIZE,
    lineHeight: data.lineHeight ?? SHAPE_LINE_HEIGHT,
    color: data.textColor ?? defaultTextColorForFill(data.fill, data.color),
    fontFamily: resolveFontFamily(data.fontFamily),
    textAlign: data.align ?? 'center',
    anchor: 'center',
  };
}

/** 构造 SHAPE 控件内联编辑会话：内接矩形中心锚定、空文本归一、autoHeight 开启时只撑不缩 */
export function createShapeEditSession(data: InlineEditDataInput): IInlineEditSession {
  const typed = data as ShapeEditData;
  const style = shapeEditStyleOf(typed);
  const shapeType = typed.shapeType ?? 'rect';
  const measureStyle = {
    fontFamily: style.fontFamily ?? resolveFontFamily(undefined),
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    color: style.color,
  };
  return {
    allowRichFormat: true,
    emptyTextPolicy: 'keep',
    canReflowHeight: typed.autoHeight ?? true,
    style,
    getRect: (hostGeom) => {
      const b = hostGeom.rect;
      const inset = insetRectOf(shapeType, b.width, b.height);
      return {
        x: b.x + inset.x + inset.width / 2,
        y: b.y + inset.y + inset.height / 2,
        width: Math.max(inset.width, SHAPE_MIN_EDIT_WIDTH),
        height: 0,
      };
    },
    getContent: (cur) => String((cur as { text?: unknown }).text ?? '<p></p>'),
    commit: (html, ctx) => {
      const cur = ctx.model.toJSON() as { shapeType?: ShapeType; autoHeight?: boolean };
      const text = htmlToPlainText(html).trim() ? html : '';
      if (!(cur.autoHeight ?? true) || !text) {
        ctx.model.update({ text } as never);
        return;
      }
      const curShapeType = cur.shapeType ?? 'rect';
      const b = ctx.localRect;
      const m = measureDoc(
        {
          paragraphs: htmlToDoc(text),
          maxWidth: Math.max(insetRectOf(curShapeType, b.width, b.height).width, 1),
          style: measureStyle,
        },
        { measurer: createCanvasMeasurer() },
      );
      const targetH = Math.max(shapeHeightFromTextHeight(curShapeType, m.height), b.height);
      ctx.transact(() => {
        ctx.model.update({ text } as never);
        if (targetH - b.height > 0.5) {
          ctx.model.updateRect({ height: targetH });
        }
      });
    },
  };
}
