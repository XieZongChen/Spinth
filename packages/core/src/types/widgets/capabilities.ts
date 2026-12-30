import { z } from 'zod';
import type { IWidgetCapabilities } from '../base';
import { staticTraits, type IWidgetStaticTraits } from './staticTraits';
import { ShapeSchema } from './shape';
import { TextSchema, StickySchema } from './text';
import { LineSchema } from './line';
import { PenSchema } from './pen';
import { MindMapSchema, OrgChartSchema } from './tree';
import { ImageSchema } from './image';
import { SymbolSchema } from './symbol';
import { FrameSchema } from './frame';
import { LifelineSchema, ActivationSchema } from './sequence';
import { CompartmentSchema } from './compartment';

/** 控件实现族（docs/04-widgets-and-diagrams/tree-diagrams.md D1）：family 是引擎层的唯一判据——
 *  `family: 'tree'` 的唯一含义是「节点不是 widget、几何由树布局派生、
 *  空间索引与 culling 豁免」。vmEngine/culling/selector 只认 family，
 *  不出现具体类型硬编码；种类差异在 widgets/tree 的 TREE_KINDS 注册表 */
export type WidgetFamily = 'widget' | 'tree';

// ---------------------------------------------------------------------------
// 类型注册表：type → { family, schema, capabilities } 单源——schema 域先收口
// （Model/Vm/Service 创建注册化与 ActionBar/编辑/命中 per-type 注册化是后续刀，
// 见 docs/04-widgets-and-diagrams/widget-system.md）。
// IWidgetData 手写联合暂保留，由 widgetRegistry.test 的**编译期等价锁**防漂移
// （注册表派生联合 ≠ 手写联合即测红）；全量替换手写联合是。
// ----------------------------------------------------------------------------

/** 各类型能力位单源（docs/02-data-and-storage/data-engine.md），避免各 Model 重复手写；语义注释：
 *  - groupable：自由六类；MIND_MAP 节点级选中走焦点体系（docs/03-render-and-interaction/selection-and-transform.md）
 *  - resizable：LINE 无（端点手势管形状）；PEN 走 points 重映射非 root.scale
 *  - keepRatio：仅 IMAGE——手柄缩放按住 Shift 时按起点宽高比锁定（普通拖拽自由
 *    缩放，docs/03-render-and-interaction/selection-and-transform.md；rectEditorService 唯一消费点）
 *  - editable：统一编辑会话三类 TEXT/STICKY/SHAPE（docs/03-render-and-interaction/text-and-editing.md——LINE
 *    线上文字走独立 textEditor 通道不在统一会话）
 *  - referenceable：参考线参照物四类（docs/03-render-and-interaction/snapping-and-refline.md）
 *  - erasable：分段橡皮仅对 PEN 笔迹 */
const BASE_CAPS: IWidgetCapabilities = {
  rotatable: false,
  groupable: true,
  resizable: true,
  movable: true,
  selectable: true,
  keepRatio: false,
  editable: false,
  referenceable: true,
  erasable: false,
};

/** 在基线上只声明偏离项；返回值仍是完整九元，消费方无感 */
const caps = (overrides: Partial<IWidgetCapabilities> = {}): IWidgetCapabilities => ({
  ...BASE_CAPS,
  ...overrides,
});

export const WIDGET_REGISTRY = {
  SHAPE: {
    family: 'widget',
    schema: ShapeSchema,
    capabilities: caps({ rotatable: true, editable: true }),
    traits: staticTraits({
      colorKind: 'fill-hollowable',
      defaultColor: '#e8f0fb',
      multiSelectBorder: true,
      multiSelectFontSize: 14,
      styleBrushKeys: [
        'color',
        'fill',
        'borderColor',
        'borderWidth',
        'borderStyle',
        'fontSize',
        'textColor',
        'align',
        'lineHeight',
        'fontFamily',
      ],
    }),
  },
  TEXT: {
    family: 'widget',
    schema: TextSchema,
    capabilities: caps({ rotatable: true, editable: true }),
    traits: staticTraits({
      multiSelectFontSize: 16,
      styleBrushKeys: ['fontSize', 'textColor', 'align', 'lineHeight', 'fontFamily'],
    }),
  },
  LINE: {
    family: 'widget',
    schema: LineSchema,
    // 类型级可组；锚定态由 groupOps 运行时判定（docs/03-render-and-interaction/selection-and-transform.md 建组校验）
    capabilities: caps({ resizable: false, referenceable: false }),
    traits: staticTraits({
      geometryKind: 'points',
      connector: true,
      reconcileContainment: false,
      refFields: [
        { field: 'startNodeId', onMissing: 'null' },
        { field: 'endNodeId', onMissing: 'null' },
      ],
      colorKind: 'stroke',
      defaultColor: '#1f2937',
      multiSelectFontSize: 12,
      actionBarStyleBrush: false,
      styleBrushKeys: [
        'color',
        'strokeWidth',
        'dashed',
        'lineType',
        'startArrow',
        'endArrow',
        'fontSize',
        'textColor',
      ],
    }),
  },
  PEN: {
    family: 'widget',
    schema: PenSchema,
    capabilities: caps({ referenceable: false, erasable: true }),
    traits: staticTraits({
      geometryKind: 'points',
      colorKind: 'stroke',
      defaultColor: '#1f2937',
      styleBrushKeys: ['color', 'strokeWidth'],
    }),
  },
  STICKY: {
    family: 'widget',
    schema: StickySchema,
    capabilities: caps({ rotatable: true, editable: true }),
    traits: staticTraits({
      colorKind: 'sticky-paper',
      defaultColor: '#fff3b0',
      multiSelectFontSize: 15,
      styleBrushKeys: ['color', 'fontSize', 'textColor', 'align', 'lineHeight', 'fontFamily'],
    }),
  },
  MIND_MAP: {
    family: 'tree',
    schema: MindMapSchema,
    // 节点级选中走焦点体系，编组语义未定义（docs/03-render-and-interaction/selection-and-transform.md）
    capabilities: caps({ groupable: false, resizable: false, referenceable: false }),
    traits: staticTraits({
      geometryKind: 'tree',
      containable: false,
      reconcileContainment: false,
    }),
  },
  ORG_CHART: {
    family: 'tree',
    schema: OrgChartSchema,
    // 与 MIND_MAP 同：节点级选中走焦点体系
    capabilities: caps({ groupable: false, resizable: false, referenceable: false }),
    traits: staticTraits({
      geometryKind: 'tree',
      containable: false,
      reconcileContainment: false,
    }),
  },
  IMAGE: {
    family: 'widget',
    schema: ImageSchema,
    capabilities: caps({ rotatable: true, keepRatio: true }),
    traits: staticTraits({
      assetFields: ['src'],
    }),
  },
  SYMBOL: {
    family: 'widget',
    schema: SymbolSchema,
    // 不旋转（docs/04-widgets-and-diagrams/symbols-and-network.md/D6：标签带恒高，旋转几何不做）；
    // contain 适配不改宽高比，但 bbox 仍是矩形缩放（keepRatio 只约束手柄缩放）
    capabilities: caps({ editable: true }),
    traits: staticTraits({
      styleBrushKeys: ['color'],
    }),
  },
  FRAME: {
    family: 'widget',
    schema: FrameSchema,
    // 不旋转（docs/04-widgets-and-diagrams/containers-and-frames.md：旋转变换与子元素坐标无解）；
    // 容器与组互斥（§4.13：几何归属 vs 选择聚合，两套语义不混用）；
    // 标题走自有 plain 内核会话（§4.10，同 LINE 线上文字先例——不走
    // TYPES_WHERE('editable') 的富文本通道，那条通道写 text 字段）；
    // 参考线可吸附容器边（泳道对齐刚需，§2.6）
    capabilities: caps({ groupable: false }),
    traits: staticTraits({
      container: true,
      containable: false,
      reconcileContainment: false,
      cloneRank: 0,
      colorKind: 'fill-hollowable',
      defaultColor: '#e8f0fb',
      multiSelectBorder: true,
      styleBrushKeys: ['color', 'fill', 'borderColor', 'borderWidth', 'borderStyle', 'titleColor'],
    }),
  },
  LIFELINE: {
    family: 'widget',
    schema: LifelineSchema,
    // 不旋转（docs/04-widgets-and-diagrams/sequence-diagram.md：轴恒竖直，消息 / 激活条都按轴定位）；
    // 宽度以轴对称、下限 60×120：经 constrainResize 探针在缩放数学末位整形（§3.5）；
    // 标签走自有 plain 内核会话（§3.7，FRAME 标题先例——不走富文本通道）；
    // 参考线可吸附（头框顶对齐、轴 = bbox 中心线，docs/03-render-and-interaction/snapping-and-refline.md）
    capabilities: caps(),
    traits: staticTraits({
      containable: false,
      reconcileContainment: false,
      cloneRank: 1,
    }),
  },
  ACTIVATION: {
    family: 'widget',
    schema: ActivationSchema,
    // 不旋转（docs/04-widgets-and-diagrams/sequence-diagram.md：条恒贴竖直轴）；
    // 只改高度、宽恒定：经 constrainResize 探针锁宽（§3.5）；
    // 参考线可吸附：条的垂直中心线吸到生命线的中心参考线，沿轴拖天然保持贴合
    capabilities: caps(),
    traits: staticTraits({
      containable: false,
      reconcileContainment: false,
      refFields: [{ field: 'lifelineId', onMissing: 'omit' }],
    }),
  },
  COMPARTMENT: {
    family: 'widget',
    schema: CompartmentSchema,
    // 不旋转（矩形分栏；旋转会让栏内文字/编辑框几何无解）；
    // 逐栏走自有 plain 会话（docs/04-widgets-and-diagrams/uml-class-and-er.md），不走富文本 editable 通道
    capabilities: caps(),
    traits: staticTraits({
      styleBrushKeys: ['color', 'headerBg', 'borderColor', 'borderWidth'],
    }),
  },
} as const satisfies Record<
  string,
  {
    family: WidgetFamily;
    schema: z.ZodType;
    capabilities: IWidgetCapabilities;
    traits: IWidgetStaticTraits;
  }
>;

/** 安全读取注册表静态特征（防御未知类型与原型链键，traits/*Trait.ts 共用单源） */
export function getWidgetStaticTraits(type: string): IWidgetStaticTraits | null {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_REGISTRY, type)) return null;
  return WIDGET_REGISTRY[type as keyof typeof WIDGET_REGISTRY].traits;
}

/** 安全读取控件族标识（防御未知类型与原型链键） */
export function widgetFamilyOf(type: string): WidgetFamily | null {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_REGISTRY, type)) return null;
  return WIDGET_REGISTRY[type as keyof typeof WIDGET_REGISTRY].family;
}
