import { CANVAS_FONT_SANS } from '../../common/font';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';
import type { IInlineEditSession, InlineEditDataInput } from '../../traits/inlineEditableTrait';
import type { IEditorAttachStyle } from '../../types';
import {
  SYMBOL_LABEL_FONT_SIZE,
  SYMBOL_LABEL_LINE_HEIGHT,
  SYMBOL_LABEL_PADDING_X,
  clampSymbolLabel,
  resolveSymbolColor,
  symbolLabelRect,
} from './symbolGeometry';

const SYMBOL_MIN_EDIT_WIDTH = 40;

type SymbolEditData = {
  color?: string;
};

/** 符号标签编辑样式：固定 sans、16/24、居中单行，字色与画布渲染单源 */
export function symbolEditStyleOf(data: SymbolEditData): IEditorAttachStyle {
  return {
    fontSize: SYMBOL_LABEL_FONT_SIZE,
    lineHeight: SYMBOL_LABEL_LINE_HEIGHT / SYMBOL_LABEL_FONT_SIZE,
    color: resolveSymbolColor(data),
    fontFamily: CANVAS_FONT_SANS,
    textAlign: 'center',
    anchor: 'center',
    singleLine: true,
  };
}

/** 构造 SYMBOL 控件内联编辑会话：单行纯文本标签、禁止富文本、提交折叠空白并截断 64 字素 */
export function createSymbolEditSession(data: InlineEditDataInput): IInlineEditSession {
  const style = symbolEditStyleOf(data as SymbolEditData);
  return {
    allowRichFormat: false,
    emptyTextPolicy: 'keep',
    canReflowHeight: false,
    style,
    getRect: (hostGeom) => {
      const b = hostGeom.rect;
      const band = symbolLabelRect(b.width, b.height);
      return {
        x: b.x + b.width / 2,
        y: b.y + band.y + band.height / 2,
        width: Math.max(b.width - SYMBOL_LABEL_PADDING_X * 2, SYMBOL_MIN_EDIT_WIDTH),
        height: 0,
      };
    },
    getContent: (cur) => {
      const label = String((cur as { label?: unknown }).label ?? '');
      const esc = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<p>${esc}</p>`;
    },
    commit: (html, ctx) => {
      const plain = htmlToDoc(html)
        .map((p) => p.spans.map((sp) => sp.text).join(''))
        .join(' ');
      ctx.model.update({ label: clampSymbolLabel(plain) } as never);
    },
  };
}
