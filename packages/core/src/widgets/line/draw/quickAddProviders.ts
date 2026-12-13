import type { LineData, ShapeType } from '../../../types';
import { BPMN_TASK_DEFAULT_SIZE } from '../../bpmn/bpmnOptions';
import {
  CLASS_DEFAULT_SIZE,
  COMPARTMENT_MIN_H,
  COMPARTMENT_MIN_W,
  ENTITY_DEFAULT_SIZE,
} from '../../compartment/compartmentLayout';

/**
 * 多态 Quick-Add 策略（docs/03-render-and-interaction/connectors-and-routing.md §6.2）：
 * 按源控件数据决定「目标控件 payload + 目标尺寸 + 连线样式」的纯函数单源。
 * 尺寸同步喂给 `LineQuickAdd.plan()`——hover 幽灵矩形与点击落库尺寸 100% 同源。
 * 无显式样式的普通 SHAPE 保持既有默认 `#e8f0fb`（旧用例零迁移）。
 */

export type QuickAddLineStyle = Partial<Pick<LineData, 'startArrow' | 'endArrow' | 'dashed'>>;

/** 源控件数据投影（只读松散形状：模型 JSON 的已知字段；未知类型走兜底） */
export interface IQuickAddSource {
  type?: string;
  shapeType?: string;
  badge?: string;
  symbol?: string;
  variant?: string;
  color?: string;
  fill?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: string;
  fontSize?: number;
  textColor?: string;
  headerBg?: string;
  width?: number;
  height?: number;
}

export interface IQuickAddSpec {
  /** engine.add 载荷：不含 id / zOrder / x / y / width / height（几何由 plan.rect 填） */
  payload: Record<string, unknown>;
  /** 目标控件尺寸（幽灵预览与落库同源） */
  targetSize: { width: number; height: number };
  /** 草稿线样式覆盖（只写需要的键；缺省保持既有草稿默认） */
  lineStyle: QuickAddLineStyle;
}

const DEFAULT_SHAPE_FILL = '#e8f0fb';
const WHITE = '#ffffff';
const INK = '#1f2937';
/** 与 StickyVm.STICKY_DEFAULT_COLOR 同值（纯模块不反向依赖 PIXI VM） */
const STICKY_DEFAULT_COLOR = '#fff3b0';

/** BPMN 普通任务（顺序流的下一个活动）：白底深框圆角任务 */
export const BPMN_TASK_PAYLOAD: Record<string, unknown> = {
  type: 'SHAPE',
  shapeType: 'round-rect',
  color: WHITE,
  borderColor: INK,
  borderWidth: 1.5,
  borderStyle: 'solid',
};
/** BPMN 顺序流（实线实心三角） */
export const BPMN_SEQ_FLOW_LINE_STYLE: QuickAddLineStyle = {
  startArrow: 'none',
  endArrow: 'solid',
  dashed: false,
};
/** UML 关系 / 普通流程图连线（开放箭头） */
export const DEFAULT_ARROW_LINE_STYLE: QuickAddLineStyle = {
  startArrow: 'none',
  endArrow: 'arrow',
};
/** ER 关系 1:N（鸦爪） */
export const ER_ONE_TO_MANY_LINE_STYLE: QuickAddLineStyle = {
  startArrow: 'er-one',
  endArrow: 'er-many',
  dashed: false,
};

/** 显式 BPMN 图元：事件/网关（SYMBOL.symbol）或任务（SHAPE.badge） */
export function isBpmnQuickAddSource(src: IQuickAddSource | undefined): boolean {
  if (!src) return false;
  const kind = src.type === 'SYMBOL' ? src.symbol : src.type === 'SHAPE' ? src.badge : undefined;
  return typeof kind === 'string' && kind.startsWith('bpmn-');
}

function sizeOf(
  src: IQuickAddSource,
  fallback: { width: number; height: number },
): { width: number; height: number } {
  return {
    width: Math.max(1, src.width ?? fallback.width),
    height: Math.max(1, src.height ?? fallback.height),
  };
}

function shapePayload(
  src: IQuickAddSource,
  targetSize: { width: number; height: number },
): IQuickAddSpec {
  const inheritRect = src.shapeType === 'rect' || src.shapeType === 'round-rect';
  const payload: Record<string, unknown> = {
    type: 'SHAPE',
    shapeType: inheritRect ? src.shapeType : 'rect',
    color: src.color ?? DEFAULT_SHAPE_FILL,
    borderStyle: src.borderStyle ?? 'solid',
  };
  // 完整继承源视觉风格（只写有值的键，缺省走 schema 默认——旧文档零迁移）
  for (const key of ['fill', 'borderColor', 'borderWidth', 'fontSize', 'textColor'] as const) {
    const value = src[key];
    if (value !== undefined) payload[key] = value;
  }
  return { payload, targetSize, lineStyle: DEFAULT_ARROW_LINE_STYLE };
}

function compartmentSpec(src: IQuickAddSource): IQuickAddSpec {
  const entity = src.variant === 'entity';
  const fallback = entity ? ENTITY_DEFAULT_SIZE : CLASS_DEFAULT_SIZE;
  const targetSize = {
    width: Math.max(COMPARTMENT_MIN_W, src.width ?? fallback.width),
    height: Math.max(COMPARTMENT_MIN_H, src.height ?? fallback.height),
  };
  const payload: Record<string, unknown> = {
    type: 'COMPARTMENT',
    variant: entity ? 'entity' : 'class',
    header: entity ? 'table_name' : 'Class',
    sections: entity ? ['PK id : bigint'] : ['', ''],
    color: src.color ?? WHITE,
    borderColor: src.borderColor ?? INK,
    borderWidth: src.borderWidth ?? 1.5,
  };
  if (src.headerBg !== undefined) payload.headerBg = src.headerBg;
  return {
    payload,
    targetSize,
    lineStyle: entity ? ER_ONE_TO_MANY_LINE_STYLE : DEFAULT_ARROW_LINE_STYLE,
  };
}

/** 源控件数据 + 会话默认形状 → 目标 spec（单一真值表；无法识别时回落默认 SHAPE） */
export function resolveQuickAddSpec(
  src: IQuickAddSource | undefined,
  defaultShapeType: ShapeType,
): IQuickAddSpec {
  if (!src) {
    return {
      payload: {
        type: 'SHAPE',
        shapeType: defaultShapeType,
        color: DEFAULT_SHAPE_FILL,
        borderStyle: 'solid',
      },
      targetSize: { width: 120, height: 80 },
      lineStyle: DEFAULT_ARROW_LINE_STYLE,
    };
  }
  const sourceSize = sizeOf(src, { width: 120, height: 80 });
  if (isBpmnQuickAddSource(src)) {
    return {
      payload: { ...BPMN_TASK_PAYLOAD },
      targetSize: { ...BPMN_TASK_DEFAULT_SIZE },
      lineStyle: BPMN_SEQ_FLOW_LINE_STYLE,
    };
  }
  switch (src.type) {
    case 'SHAPE':
      return shapePayload(src, sourceSize);
    case 'COMPARTMENT':
      return compartmentSpec(src);
    case 'SYMBOL': {
      const payload: Record<string, unknown> = {
        type: 'SYMBOL',
        symbol: src.symbol ?? 'net-server',
        label: '',
      };
      if (src.color !== undefined) payload.color = src.color;
      return { payload, targetSize: sourceSize, lineStyle: DEFAULT_ARROW_LINE_STYLE };
    }
    case 'STICKY':
      return {
        payload: { type: 'STICKY', color: src.color ?? STICKY_DEFAULT_COLOR, text: '' },
        targetSize: sourceSize,
        lineStyle: DEFAULT_ARROW_LINE_STYLE,
      };
    default:
      return {
        payload: {
          type: 'SHAPE',
          shapeType: defaultShapeType,
          color: DEFAULT_SHAPE_FILL,
          borderStyle: 'solid',
        },
        targetSize: sizeOf(src, { width: 120, height: 80 }),
        lineStyle: DEFAULT_ARROW_LINE_STYLE,
      };
  }
}
