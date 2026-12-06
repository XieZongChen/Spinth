import { z } from 'zod';
import type { IWidgetCapabilities } from '../base';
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

/** 各类型能力位单源（docs/02-data-and-storage/data-engine.md 八元，扩 editable/referenceable/
 *  erasable 三元）——此前七 Model 各自手写重复且无互查；语义注释：
 *  - rotatable：旋转手柄入口闸门（rectEditorService 唯一消费点）。rect 四类
 *    （SHAPE/TEXT/STICKY/IMAGE）支持 rotation 数据，但入口**暂时隐藏**
 *    （用户拍板：手感未达预期）——四类当前置 false；rotation 字段、渲染、
 *    命中、缩放、连线锚定全保留，恢复 = 四类改回 true（docs/03-render-and-interaction/selection-and-transform.md、
 *    docs/03-render-and-interaction/selection-and-transform.md）。LINE/PEN/MIND_MAP 不旋转
 *  - groupable：自由六类；MIND_MAP 节点级选中走焦点体系（docs/03-render-and-interaction/selection-and-transform.md）
 *  - resizable：LINE 无（端点手势管形状）；PEN 走 points 重映射非 root.scale
 *  - keepRatio：仅 IMAGE——手柄缩放按住 Shift 时按起点宽高比锁定（普通拖拽自由
 *    缩放，docs/03-render-and-interaction/selection-and-transform.md；rectEditorService 唯一消费点）
 *  - editable：统一编辑会话三类 TEXT/STICKY/SHAPE（docs/03-render-and-interaction/text-and-editing.md——LINE
 *    线上文字走独立 textEditor 通道不在统一会话）
 *  - referenceable：参考线参照物四类（docs/03-render-and-interaction/snapping-and-refline.md）
 *  - erasable：分段橡皮仅对 PEN 笔迹 */
export const WIDGET_REGISTRY = {
  SHAPE: {
    family: 'widget',
    schema: ShapeSchema,
    capabilities: {
      rotatable: false, // 入口暂隐藏（见上方 rotatable 注释）
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: true,
      referenceable: true,
      erasable: false,
    },
  },
  TEXT: {
    family: 'widget',
    schema: TextSchema,
    capabilities: {
      rotatable: false, // 入口暂隐藏（见上方 rotatable 注释）
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: true,
      referenceable: true,
      erasable: false,
    },
  },
  LINE: {
    family: 'widget',
    schema: LineSchema,
    // 类型级可组；锚定态由 groupOps 运行时判定（docs/03-render-and-interaction/selection-and-transform.md 建组校验）
    capabilities: {
      rotatable: false,
      groupable: true,
      resizable: false,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: false,
      referenceable: false,
      erasable: false,
    },
  },
  PEN: {
    family: 'widget',
    schema: PenSchema,
    capabilities: {
      rotatable: false,
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: false,
      referenceable: false,
      erasable: true,
    },
  },
  STICKY: {
    family: 'widget',
    schema: StickySchema,
    capabilities: {
      rotatable: false, // 入口暂隐藏（见上方 rotatable 注释）
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: true,
      referenceable: true,
      erasable: false,
    },
  },
  MIND_MAP: {
    family: 'tree',
    schema: MindMapSchema,
    // 节点级选中走焦点体系，编组语义未定义（docs/03-render-and-interaction/selection-and-transform.md）
    capabilities: {
      rotatable: false,
      groupable: false,
      resizable: false,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: false,
      referenceable: false,
      erasable: false,
    },
  },
  ORG_CHART: {
    family: 'tree',
    schema: OrgChartSchema,
    // 与 MIND_MAP 同（specs §9.1）：节点级选中走焦点体系
    capabilities: {
      rotatable: false,
      groupable: false,
      resizable: false,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: false,
      referenceable: false,
      erasable: false,
    },
  },
  IMAGE: {
    family: 'widget',
    schema: ImageSchema,
    capabilities: {
      rotatable: false, // 入口暂隐藏（见上方 rotatable 注释）
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: true,
      editable: false,
      referenceable: true,
      erasable: false,
    },
  },
  SYMBOL: {
    family: 'widget',
    schema: SymbolSchema,
    capabilities: {
      // 不旋转（docs/04-widgets-and-diagrams/symbols-and-network.md/D6：标签带恒高，旋转几何不做）
      rotatable: false,
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      // contain 适配不改宽高比，但 bbox 仍是矩形缩放（keepRatio 只约束手柄缩放）
      keepRatio: false,
      // 标签走统一编辑会话（docs/03-render-and-interaction/text-and-editing.md，TYPES_WHERE('editable') 自动纳入）
      editable: true,
      referenceable: true,
      erasable: false,
    },
  },
  FRAME: {
    family: 'widget',
    schema: FrameSchema,
    capabilities: {
      // 不旋转（docs/04-widgets-and-diagrams/containers-and-frames.md：旋转变换与子元素坐标无解）
      rotatable: false,
      // 容器与组互斥（§4.13：几何归属 vs 选择聚合，两套语义不混用）
      groupable: false,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      // 标题走自有 plain 内核会话（§4.10，同 LINE 线上文字先例——不走
      // TYPES_WHERE('editable') 的富文本通道，那条通道写 text 字段）
      editable: false,
      // 参考线可吸附容器边（泳道对齐刚需，§2.6）
      referenceable: true,
      erasable: false,
    },
  },
  LIFELINE: {
    family: 'widget',
    schema: LifelineSchema,
    capabilities: {
      // 不旋转（docs/04-widgets-and-diagrams/sequence-diagram.md：轴恒竖直，消息 / 激活条都按轴定位）
      rotatable: false,
      groupable: true,
      // 宽度以轴对称、下限 60×120：经 constrainResize 探针在缩放数学末位整形（§3.5）
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      // 标签走自有 plain 内核会话（§3.7，FRAME 标题先例——不走富文本通道）
      editable: false,
      // 参考线可吸附（头框顶对齐、轴 = bbox 中心线，docs/03-render-and-interaction/snapping-and-refline.md）
      referenceable: true,
      erasable: false,
    },
  },
  ACTIVATION: {
    family: 'widget',
    schema: ActivationSchema,
    capabilities: {
      // 不旋转（docs/04-widgets-and-diagrams/sequence-diagram.md：条恒贴竖直轴）
      rotatable: false,
      groupable: true,
      // 只改高度、宽恒定：经 constrainResize 探针锁宽（§3.5）
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      editable: false,
      // 参考线可吸附：条的垂直中心线吸到生命线的中心参考线，沿轴拖天然保持贴合
      referenceable: true,
      erasable: false,
    },
  },
  COMPARTMENT: {
    family: 'widget',
    schema: CompartmentSchema,
    capabilities: {
      // 不旋转（矩形分栏；旋转会让栏内文字/编辑框几何无解）
      rotatable: false,
      groupable: true,
      resizable: true,
      movable: true,
      selectable: true,
      keepRatio: false,
      // 逐栏走自有 plain 会话（docs/04-widgets-and-diagrams/uml-class-and-er.md），不走富文本 editable 通道
      editable: false,
      referenceable: true,
      erasable: false,
    },
  },
} as const satisfies Record<
  string,
  { family: WidgetFamily; schema: z.ZodType; capabilities: IWidgetCapabilities }
>;
