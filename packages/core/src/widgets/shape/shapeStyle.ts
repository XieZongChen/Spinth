import { darkenHex, hexToNum } from '../../common/color';
import { contrastTextOn } from '../../common/contrast';
import { darkSurfaceOf, resolveThemeBorder, resolveThemeFill } from '../../common/darkSurface';
import { defaultTextColor } from '../../platform/textEngine/theme';

/**
 * 形状样式解析单源（docs/04-widgets-and-diagrams/flowchart.md）：borderColor/borderWidth/fill
 * 三字段 optional 无 default——老文档零迁移，缺省语义与解析前逐字节一致
 * （边框色 = darkenHex(color, 0.25) 派生、宽恒 1、恒填充）。
 * resolveShapeStyle 的唯一渲染消费方是 shapeVm.render；「纯平移快速路径」守卫键
 * 必须覆盖全部输出键（漏加会让改边框色/宽/填充态不重画）。字色解析
 * defaultTextColorForFill 亦被 ActionBar / 编辑器同源复用。
 */

/** 缺省描边宽（渲染视觉规格：1.5px 精细工程卡片描边，ActionBar 档位 1/2/4 仍可覆盖） */
export const SHAPE_DEFAULT_STROKE_WIDTH = 1.5;

/** 缺省边框派生系数（相对填充色压暗 18%）；纯白填充特判柔和灰 slate-300 避免脏灰 */
export const SHAPE_DERIVED_BORDER_DARKEN = 0.18;
export const SHAPE_WHITE_BORDER_COLOR = 0xcbd5e1;

/** 图形内文字默认色 / 深填充上的浅色（docs/04-widgets-and-diagrams/flowchart.md） */
export const SHAPE_TEXT_COLOR = '#333333';
export const SHAPE_TEXT_LIGHT_COLOR = '#ffffff';

/** 默认字色自适应（docs/04-widgets-and-diagrams/flowchart.md）：填充实色且深到 #333333
 *  不达 AA（4.5:1）时切浅色；无填充（文字对画布底）走主题默认
 *  defaultTextColor()（light #333333 / dark #ededf2——文字直对画布与 TEXT
 *  同场景，深色下 #333333 on #1b1b22 仅 1.36:1）。per-实例 textColor 恒优先。 */
export function defaultTextColorForFill(
  fill: 'solid' | 'none' | undefined,
  color: string | undefined,
): string {
  if (fill === 'none' || !color) return defaultTextColor();
  return contrastTextOn(resolveThemeFill(color), SHAPE_TEXT_COLOR, SHAPE_TEXT_LIGHT_COLOR);
}

export interface IResolvedShapeStyle {
  /** 填充态：false = 只描边不填充（无填充标注框） */
  fill: boolean;
  /** 填充色（pixi 数字色） */
  fillColor: number;
  /** 描边色（pixi 数字色；borderColor 缺失 = 填充色派生） */
  strokeColor: number;
  /** 描边宽 */
  strokeWidth: number;
  /** 虚线（borderStyle = dashed） */
  dashed: boolean;
}

export function resolveShapeStyle(data: {
  color: string;
  borderStyle: string;
  borderColor?: string;
  borderWidth?: number;
  fill?: 'solid' | 'none';
}): IResolvedShapeStyle {
  const darkPair = darkSurfaceOf(data.color);
  const fillHex = darkPair?.fill ?? data.color;
  // borderColor 一旦写入即固定；深色模式对内置浅色边框做柔和映射，缺省时优先取暗色材质配对边框
  const strokeColor = data.borderColor
    ? hexToNum(resolveThemeBorder(data.borderColor))
    : darkPair
      ? hexToNum(darkPair.border)
      : data.color.toLowerCase() === '#ffffff'
        ? SHAPE_WHITE_BORDER_COLOR
        : darkenHex(data.color, SHAPE_DERIVED_BORDER_DARKEN);
  return {
    fill: data.fill !== 'none',
    fillColor: hexToNum(fillHex),
    strokeColor,
    strokeWidth: data.borderWidth ?? SHAPE_DEFAULT_STROKE_WIDTH,
    dashed: data.borderStyle === 'dashed',
  };
}
