import { TEXT_FONT_SIZE, TEXT_LINE_HEIGHT, TEXT_MIN_WIDTH, TEXT_PADDING } from './textVm';
import { defaultTextColor } from '../../platform/textEngine/theme';
import { CANVAS_FONT_SANS, resolveFontFamily, type FontFamilyKey } from '../../common/font';
import {
  STICKY_FONT_SIZE,
  STICKY_LINE_HEIGHT,
  STICKY_PADDING,
  STICKY_TEXT_COLOR,
} from '../sticky/stickyVm';
import {
  SHAPE_TEXT_FONT_SIZE,
  SHAPE_LINE_HEIGHT,
  SHAPE_TEXT_PADDING,
  defaultTextColorForFill,
} from '../shape/shapeVm';
import {
  SYMBOL_LABEL_FONT_SIZE,
  SYMBOL_LABEL_LINE_HEIGHT,
  SYMBOL_LABEL_PADDING_X,
  resolveSymbolColor,
} from '../symbol/symbolGeometry';

/** 编辑样式（textService 编辑会话的排版事实——TEXT/STICKY/SHAPE 三型分流） */
export interface ITextEditStyle {
  padding: number;
  minWidth: number;
  fontSize: number;
  lineHeight: number;
  color: string;
  fontFamily: string;
  /** 段落对齐（编辑器 textAlign 跟随渲染：TEXT/STICKY 默认 left、SHAPE center） */
  align: 'left' | 'center' | 'right';
}

/** 编辑样式按控件类型分流 + per-实例排版 override（docs/03-render-and-interaction/text-and-editing.md per-实例排版：
 *  STICKY 与 TEXT 共用编辑会话，内边距分流量；fontSize/textColor/lineHeight 读
 *  model 可选字段 → 控件常量默认——与渲染 Vm 的 resolveTextStyle 同源语义；
 *  SHAPE 分支（docs/03-render-and-interaction/text-and-editing.md）：图形常量 + align 默认 center（与渲染对称） */
export function editStyleOf(
  type: string,
  data: {
    fontSize?: number;
    textColor?: string;
    lineHeight?: number;
    align?: 'left' | 'center' | 'right';
    /** SHAPE 专属（运行时 model JSON 恒有——类型注解补读，textService 传全量）：
     *  编辑器字色与渲染 resolveShapeTextStyle 单源（黑填充自适应白字等） */
    fill?: 'solid' | 'none';
    color?: string;
    fontFamily?: FontFamilyKey;
  },
): ITextEditStyle {
  if (type === 'STICKY') {
    return {
      padding: STICKY_PADDING,
      minWidth: 60,
      fontFamily: resolveFontFamily(data.fontFamily),
      align: data.align ?? 'left',
      fontSize: data.fontSize ?? STICKY_FONT_SIZE,
      lineHeight: data.lineHeight ?? STICKY_LINE_HEIGHT,
      color: data.textColor ?? STICKY_TEXT_COLOR,
    };
  }
  if (type === 'SYMBOL') {
    // 符号标签（docs/04-widgets-and-diagrams/symbols-and-network.md）：16/24（=1.5 倍）与画布渲染同源常量；
    // 居中；字色 resolveSymbolColor 单源（缺省随主题、显式色不反转——进入/
    // 退出编辑不跳色）
    return {
      padding: SYMBOL_LABEL_PADDING_X,
      minWidth: TEXT_MIN_WIDTH,
      fontFamily: CANVAS_FONT_SANS,
      align: 'center',
      fontSize: SYMBOL_LABEL_FONT_SIZE,
      lineHeight: SYMBOL_LABEL_LINE_HEIGHT / SYMBOL_LABEL_FONT_SIZE,
      color: resolveSymbolColor(data),
    };
  }
  if (type === 'SHAPE') {
    return {
      padding: SHAPE_TEXT_PADDING,
      minWidth: TEXT_MIN_WIDTH,
      fontFamily: resolveFontFamily(data.fontFamily),
      align: data.align ?? 'center',
      fontSize: data.fontSize ?? SHAPE_TEXT_FONT_SIZE,
      lineHeight: data.lineHeight ?? SHAPE_LINE_HEIGHT,
      // 字色与渲染单源（shapeVm.defaultTextColorForFill）：黑填充编辑器白字、
      // 无填充随主题——写死 #333333 会让黑填充形状进编辑文字直接消失
      color: data.textColor ?? defaultTextColorForFill(data.fill, data.color),
    };
  }
  return {
    padding: TEXT_PADDING,
    minWidth: TEXT_MIN_WIDTH,
    fontFamily: resolveFontFamily(data.fontFamily),
    align: data.align ?? 'left',
    fontSize: data.fontSize ?? TEXT_FONT_SIZE,
    lineHeight: data.lineHeight ?? TEXT_LINE_HEIGHT,
    color: data.textColor ?? defaultTextColor(),
  };
}
