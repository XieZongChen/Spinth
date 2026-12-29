/**
 * 控件静态横向特征契约（与 WIDGET_REGISTRY 同源）：
 * 承载与实例状态无关的几何形态、容器收纳、克隆重映射、资产持有与批量样式声明，
 * 供 traits/*Trait.ts 统一查询，消除横向层的具体控件类型字面量分支。
 */

export type WidgetGeometryKind = 'rect' | 'points' | 'tree';

export type WidgetColorKind = 'fill-hollowable' | 'sticky-paper' | 'stroke' | 'none';

export interface IWidgetRefFieldSpec {
  readonly field: string;
  readonly onMissing: 'null' | 'omit';
}

/** 格式刷样式白名单（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：几何/内容/结构/locked 永不进入 */
export const STYLE_KEYS = [
  'color',
  'fill',
  'borderColor',
  'borderWidth',
  'borderStyle',
  'strokeWidth',
  'dashed',
  'lineType',
  'startArrow',
  'endArrow',
  'fontSize',
  'textColor',
  'align',
  'lineHeight',
  'fontFamily',
  'headerBg',
  'titleColor',
] as const;

export type StyleKey = (typeof STYLE_KEYS)[number];

export interface IWidgetStaticTraits {
  /** 几何形态：rect = x/y/w/h；points = 世界坐标点集（LINE/PEN）；tree = 布局派生 */
  readonly geometryKind: WidgetGeometryKind;
  /** 是否容器类型（仅 FRAME） */
  readonly container: boolean;
  /** 是否连接线类型（仅 LINE） */
  readonly connector: boolean;
  /** 是否可作为容器子元素（运行期仍由 containableTrait 排除锚定态连线） */
  readonly containable: boolean;
  /** 是否参与拖拽/微移落点归属重判（SHAPE/TEXT/STICKY/IMAGE/SYMBOL/COMPARTMENT/PEN） */
  readonly reconcileContainment: boolean;
  /** 克隆/粘贴建序（小者先建）：FRAME 0、LIFELINE 1、其余 2 */
  readonly cloneRank: number;
  /** 克隆时需重映射的其他控件 id 引用字段 */
  readonly refFields: readonly IWidgetRefFieldSpec[];
  /** 持有内容寻址图片资产引用的字段列表（IMAGE: ['src']） */
  readonly assetFields: readonly string[];
  /** 多选属性栏颜色槽位分类 */
  readonly colorKind: WidgetColorKind;
  /** 多选属性栏缺省颜色回落 */
  readonly defaultColor?: string;
  /** 多选属性栏是否具备边框三项（borderStyle / borderColor / borderWidth） */
  readonly multiSelectBorder: boolean;
  /** 多选属性栏支持文字项时的缺省字号（缺省 undefined 表示不支持多选文字项） */
  readonly multiSelectFontSize?: number;
  /** 单选属性栏是否展示格式刷效率动作 */
  readonly actionBarStyleBrush: boolean;
  /** 跨类型格式刷允许写入的样式白名单字段 */
  readonly styleBrushKeys: readonly StyleKey[];
}

const BASE_STATIC_TRAITS: IWidgetStaticTraits = {
  geometryKind: 'rect',
  container: false,
  connector: false,
  containable: true,
  reconcileContainment: true,
  cloneRank: 2,
  refFields: [],
  assetFields: [],
  colorKind: 'none',
  multiSelectBorder: false,
  actionBarStyleBrush: true,
  styleBrushKeys: [],
};

/** 在基线上只声明偏离项；返回值仍是完整静态特征对象 */
export const staticTraits = (
  overrides: Partial<IWidgetStaticTraits> = {},
): IWidgetStaticTraits => ({
  ...BASE_STATIC_TRAITS,
  ...overrides,
});
