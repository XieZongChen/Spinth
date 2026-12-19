import type { ReactElement, ReactNode } from 'react';

/** 自绘 SVG 图标组件（与 LucideIcon 同 props 面，aria/focusable 内部固定） */
export type SvgIconCmp = (props: {
  size?: number;
  strokeWidth?: number;
  className?: string;
  'aria-hidden'?: boolean;
  focusable?: boolean;
}) => ReactElement;

/** 内联 SVG 工厂：24 viewBox / currentColor / round cap-join，与 lucide 视觉同源 */
export const svgIcon = (draw: ReactNode): SvgIconCmp =>
  function SvgIcon({ size = 18, strokeWidth = 2, className }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden
        focusable={false}
      >
        {draw}
      </svg>
    );
  };

/** 线宽四档（粗细横线示意，stroke-width 与档位值近似映射） */
const lineWidthIcon = (strokeWidth: number) =>
  svgIcon(<path d="M4 12 H20" strokeWidth={strokeWidth} />);
/** 笔宽四档（圆点大小示意） */
const penWidthIcon = (r: number) =>
  svgIcon(<circle cx="12" cy="12" r={r} fill="currentColor" stroke="none" />);
/** 橡皮大小五档（自绘圆点梯度） */
const eraserSizeIcon = (r: number) => svgIcon(<circle cx="12" cy="12" r={r} />);

/** 自绘图标表：线型 / 箭头 / 边框 / 对齐 / 线宽档位 / 流程图轮廓 /
 *  时序图件 / 符号控件 / BPMN——造型与 core lineMath 绘制语义一致。
 *  与 lucide 表合并成完整注册表的是 Icon.tsx。 */
export const SVG_ICONS = {
  // 时序图（docs/04-widgets-and-diagrams/sequence-diagram.md）：两个参与者头框 + 竖直虚线轴 + 一条
  // 消息箭头——静态示意，与画布生命线（头框 + 虚线轴）同语义
  sequence: svgIcon(
    <>
      <rect x="3.5" y="2.5" width="7" height="5" rx="1" />
      <rect x="13.5" y="2.5" width="7" height="5" rx="1" />
      <line x1="7" y1="7.5" x2="7" y2="21.5" strokeDasharray="2.5 2.5" />
      <line x1="17" y1="7.5" x2="17" y2="21.5" strokeDasharray="2.5 2.5" />
      <line x1="8" y1="13" x2="15.5" y2="13" />
      <path d="M13 10.8 L15.8 13 L13 15.2" />
    </>,
  ),
  // 类图 / ER（docs/04-widgets-and-diagrams/uml-class-and-er.md）：三栏类框——与 COMPARTMENT 的标题/属性/方法
  // 分区同语义
  uml: svgIcon(
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="3" y1="15" x2="21" y2="15" />
      <line x1="9" y1="9" x2="9" y2="15" />
    </>,
  ),
  // 时序图消息三类（docs/04-widgets-and-diagrams/sequence-diagram.md）：两条虚线轴 + 一条消息，图标区分
  // 箭头形态——实心 / 开放 / 虚线（与落库的 endArrow / dashed 预设同语义）
  'sequence-message-sync': svgIcon(
    <>
      <line x1="4" y1="3" x2="4" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="20" y1="3" x2="20" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="5.5" y1="12" x2="16" y2="12" />
      <path d="M15.5 9.4 L19.5 12 L15.5 14.6 Z" fill="currentColor" />
    </>,
  ),
  'sequence-message-async': svgIcon(
    <>
      <line x1="4" y1="3" x2="4" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="20" y1="3" x2="20" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="5.5" y1="12" x2="19" y2="12" />
      <path d="M15.8 8.8 L19.2 12 L15.8 15.2" />
    </>,
  ),
  'sequence-message-return': svgIcon(
    <>
      <line x1="4" y1="3" x2="4" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="20" y1="3" x2="20" y2="21" strokeDasharray="2.5 2.5" />
      <line x1="5.5" y1="12" x2="19" y2="12" strokeDasharray="3 2.4" />
      <path d="M15.8 8.8 L19.2 12 L15.8 15.2" />
    </>,
  ),
  // 激活条（docs/04-widgets-and-diagrams/sequence-diagram.md）：虚线轴 + 贴轴的窄条——与画布上的条同语义
  'sequence-activation': svgIcon(
    <>
      <line x1="12" y1="2.5" x2="12" y2="21.5" strokeDasharray="2.5 2.5" />
      <rect x="9.5" y1="7.5" width="5" height="9" fill="currentColor" />
    </>,
  ),
  // 分隔线（docs/04-widgets-and-diagrams/sequence-diagram.md）：一条两端自由的横向虚线（else 分隔）
  'sequence-divider': svgIcon(
    <>
      <line x1="2.5" y1="12" x2="21.5" y2="12" strokeDasharray="3 2.4" />
    </>,
  ),
  'line-straight': svgIcon(<line x1="4" y1="12" x2="20" y2="12" />),
  'line-elbow': svgIcon(<path d="M4 18 V9 a2 2 0 0 1 2 -2 H20" />),
  'line-curve': svgIcon(<path d="M4 18 C 10 18, 14 6, 20 6" />),
  // 无箭头 = 线端空心圆（spinth 端点圆语义，区别于纯直线）
  'arrow-none': svgIcon(
    <>
      <line x1="4" y1="12" x2="16" y2="12" />
      <circle cx="19" cy="12" r="2.5" />
    </>,
  ),
  'arrow-open': svgIcon(
    <>
      <line x1="4" y1="12" x2="20" y2="12" />
      <path d="M14 6 L20 12 L14 18" />
    </>,
  ),
  'arrow-solid': svgIcon(
    <>
      <line x1="4" y1="12" x2="13" y2="12" />
      <path d="M20 12 L12 7 V17 Z" fill="currentColor" stroke="none" />
    </>,
  ),
  'arrow-diamond': svgIcon(
    <>
      <line x1="3" y1="12" x2="11" y2="12" />
      <path d="M17 8 L21.5 12 L17 16 L12.5 12 Z" fill="currentColor" stroke="none" />
    </>,
  ),
  // 4.6 UML/ER 箭头族（docs/04-widgets-and-diagrams/uml-class-and-er.md）：空心三角/菱形只描边，ER 短杠/
  // 鸦爪/圆圈与画布几何同语义；线条量级与既有 4 个箭头图标一致
  'arrow-hollow-triangle': svgIcon(
    <>
      <line x1="3" y1="12" x2="10" y2="12" />
      <path d="M20 12 L10 6.5 V17.5 Z" />
    </>,
  ),
  'arrow-dashed-hollow-triangle': svgIcon(
    <>
      <line x1="3" y1="12" x2="10" y2="12" strokeDasharray="2.4 2.2" />
      <path d="M20 12 L10 6.5 V17.5 Z" />
    </>,
  ),
  'arrow-dashed-open': svgIcon(
    <>
      <line x1="3" y1="12" x2="14" y2="12" strokeDasharray="2.4 2.2" />
      <path d="M14 6 L20 12 L14 18" />
    </>,
  ),
  'arrow-hollow-diamond': svgIcon(
    <>
      <line x1="3" y1="12" x2="7.2" y2="12" />
      <path d="M21 12 L14.6 7.8 L7.2 12 L14.6 16.2 Z" />
    </>,
  ),
  // BPMN 消息流起点（docs/04-widgets-and-diagrams/bpmn.md）：左线接到圆前缘，圆内不穿线
  'arrow-hollow-circle': svgIcon(
    <>
      <line x1="3" y1="12" x2="12" y2="12" />
      <circle cx="16" cy="12" r="4" />
    </>,
  ),
  'arrow-er-one': svgIcon(
    <>
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="15" y1="7.5" x2="15" y2="16.5" />
      <line x1="20" y1="7.5" x2="20" y2="16.5" />
    </>,
  ),
  'arrow-er-zero-one': svgIcon(
    <>
      <line x1="3" y1="12" x2="12" y2="12" />
      <circle cx="14.5" cy="12" r="2.5" />
      <line x1="17" y1="12" x2="21" y2="12" />
      <line x1="20" y1="7.5" x2="20" y2="16.5" />
    </>,
  ),
  // 鸦爪爪尖贴实体端（右侧）张开、向后汇聚到轴线一点；与画布 —|< 同向
  'arrow-er-many': svgIcon(
    <>
      <line x1="3" y1="12" x2="21" y2="12" />
      <path d="M21 7 L13 12 M21 12 L13 12 M21 17 L13 12" />
      <line x1="9.5" y1="7.5" x2="9.5" y2="16.5" />
    </>,
  ),
  'arrow-er-zero-many': svgIcon(
    <>
      <line x1="3" y1="12" x2="8.6" y2="12" />
      <circle cx="10.8" cy="12" r="2.2" />
      <path d="M21 7 L13 12 M21 12 L13 12 M21 17 L13 12" />
    </>,
  ),
  'border-solid': svgIcon(<rect x="5" y="5" width="14" height="14" rx="2.5" />),
  'border-dashed': svgIcon(
    <rect x="5" y="5" width="14" height="14" rx="2.5" strokeDasharray="3 3" />,
  ),
  'shape-triangle-down': svgIcon(<path d="M5 6 H19 L12 19 Z" />),
  'shape-parallelogram-right': svgIcon(<path d="M8 6 H22 L16 18 H2 Z" />),
  'shape-parallelogram-left': svgIcon(<path d="M2 6 H16 L22 18 H8 Z" />),
  'shape-eng-queue': svgIcon(
    <>
      <path d="M12 5 C17 5 20 8 20 12 C20 16 17 19 12 19 Z" />
      <path d="M12 5 C7 5 4 8 4 12 C4 16 7 19 12 19 Z" fill="none" />
    </>,
  ),
  'shape-stadium': svgIcon(<rect x="3" y="7" width="18" height="10" rx="5" />),
  // 符号（docs/04-widgets-and-diagrams/symbols-and-network.md）：工具入口「图标 + 标签线」示意；
  // 13 个种类简笔与画布 48 视方资产同语义（DOM 侧不引 glyph SVG 字符串）
  symbol: svgIcon(
    <>
      <circle cx="12" cy="8.5" r="4.5" />
      <line x1="6.5" y1="19" x2="17.5" y2="19" />
    </>,
  ),
  'symbol-net-server': svgIcon(
    <>
      <rect x="7" y="4" width="10" height="16" />
      <line x1="9.5" y1="8" x2="14.5" y2="8" />
      <line x1="9.5" y1="12" x2="14.5" y2="12" />
      <line x1="9.5" y1="16" x2="14.5" y2="16" />
    </>,
  ),
  'symbol-net-router': svgIcon(
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M9.6 6.8L12 4.6L14.4 6.8" />
      <path d="M9.6 17.2L12 19.4L14.4 17.2" />
      <path d="M6.8 9.6L4.6 12L6.8 14.4" />
      <path d="M17.2 9.6L19.4 12L17.2 14.4" />
    </>,
  ),
  'symbol-net-switch': svgIcon(
    <>
      <rect x="3.5" y="8.5" width="17" height="7" />
      <path d="M7.5 10.5L10 12L7.5 13.5" />
      <path d="M13.5 10.5L16 12L13.5 13.5" />
    </>,
  ),
  'symbol-net-firewall': svgIcon(
    <>
      <rect x="4" y="5.5" width="16" height="13" />
      <line x1="4" y1="9.8" x2="20" y2="9.8" />
      <line x1="4" y1="14.2" x2="20" y2="14.2" />
      <line x1="12" y1="5.5" x2="12" y2="9.8" />
      <line x1="8" y1="9.8" x2="8" y2="14.2" />
      <line x1="16" y1="9.8" x2="16" y2="14.2" />
      <line x1="12" y1="14.2" x2="12" y2="18.5" />
    </>,
  ),
  'symbol-net-cloud': svgIcon(
    <path d="M17.8 18H6.9a4.2 4.2 0 1 1 .8-8.3A5.6 5.6 0 0 1 18 9a4.5 4.5 0 0 1-.2 9Z" />,
  ),
  'symbol-net-load-balancer': svgIcon(
    <>
      <rect x="5" y="10" width="14" height="4.5" />
      <path d="M12 3.5V8.4M10.3 7L12 8.9L13.7 7" />
      <path d="M7 14.5V18.4M5.3 16.7L7 18.6L8.7 16.7" />
      <path d="M12 14.5V18.4M10.3 16.7L12 18.6L13.7 16.7" />
      <path d="M17 14.5V18.4M15.3 16.7L17 18.6L18.7 16.7" />
    </>,
  ),
  'symbol-net-internet': svgIcon(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5C9.4 5.8 8 8.6 8 12s1.4 6.2 4 8.5c2.6-2.3 4-5.1 4-8.5s-1.4-6.2-4-8.5Z" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" />
    </>,
  ),
  'symbol-net-user': svgIcon(
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M5 19.5a7 7 0 0 1 14 0" />
    </>,
  ),
  'symbol-net-database': svgIcon(
    <>
      <path d="M5 6.5c0-1.4 3.1-2.5 7-2.5s7 1.1 7 2.5" />
      <path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" />
      <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
    </>,
  ),
  'symbol-net-storage': svgIcon(
    <>
      <rect x="4.5" y="5" width="15" height="3.6" />
      <rect x="4.5" y="10.2" width="15" height="3.6" />
      <rect x="4.5" y="15.4" width="15" height="3.6" />
    </>,
  ),
  'symbol-data-queue': svgIcon(
    <>
      <path d="M6 12a2.6 4.6 0 1 0 5.2 0a2.6 4.6 0 1 0-5.2 0" />
      <line x1="8.6" y1="7.4" x2="17" y2="7.4" />
      <line x1="8.6" y1="16.6" x2="17" y2="16.6" />
      <path d="M17 7.4A2.6 4.6 0 0 1 17 16.6" />
    </>,
  ),
  'symbol-doc-file': svgIcon(
    <>
      <path d="M6 3.5h8.5L18.5 7.5v13H6Z" />
      <path d="M14.5 3.5v4h4" />
    </>,
  ),
  'symbol-doc-folder': svgIcon(<path d="M3.5 6.5h6l2 2.5h9v9.5h-17Z" />),
  // BPMN 事件/网关（docs/04-widgets-and-diagrams/bpmn.md）：与 48 视方资产同语义——事件圆环粗细
  // 区分起/中/止，网关菱形 + × / + / 空心圆区分排他/并行/包容
  'symbol-bpmn-start-event': svgIcon(<circle cx="12" cy="12" r="8" />),
  'symbol-bpmn-intermediate-event': svgIcon(
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="5.6" />
    </>,
  ),
  'symbol-bpmn-end-event': svgIcon(<circle cx="12" cy="12" r="7.5" strokeWidth={3} />),
  'symbol-bpmn-gateway-exclusive': svgIcon(
    <>
      <path d="M12 3 L21 12 L12 21 L3 12 Z" />
      <path d="M8.5 8.5 L15.5 15.5 M15.5 8.5 L8.5 15.5" />
    </>,
  ),
  'symbol-bpmn-gateway-parallel': svgIcon(
    <>
      <path d="M12 3 L21 12 L12 21 L3 12 Z" />
      <path d="M12 8 V16 M8 12 H16" />
    </>,
  ),
  'symbol-bpmn-gateway-inclusive': svgIcon(
    <>
      <path d="M12 3 L21 12 L12 21 L3 12 Z" />
      <circle cx="12" cy="12" r="3.5" />
    </>,
  ),
  'shape-document': svgIcon(<path d="M5 5 H19 V14 Q16.5 17.5 12 16.5 Q7.5 15.5 5 17 Z" />),
  'shape-predefined-process': svgIcon(
    <>
      <rect x="3.5" y="5" width="17" height="14" />
      <path d="M7.5 5 V19 M16.5 5 V19" />
    </>,
  ),
  'shape-trapezoid-up': svgIcon(<path d="M8 6 H16 L20 18 H4 Z" />),
  'shape-trapezoid-down': svgIcon(<path d="M4 6 H20 L16 18 H8 Z" />),
  'shape-delay': svgIcon(<path d="M5 6 V18 H12 A6 6 0 0 0 12 6 Z" />),
  'shape-off-page': svgIcon(<path d="M5 6 H19 V14 L12 19 L5 14 Z" />),
  // 线宽档位（粗细横线示意，stroke-width 与档位值近似映射）
  'line-width-1': lineWidthIcon(1),
  'line-width-1.5': lineWidthIcon(1.5),
  'line-width-2': lineWidthIcon(2),
  'line-width-4': lineWidthIcon(3.5),
  'line-width-8': lineWidthIcon(5.5),
  // 笔宽四档（圆点大小示意）
  'pen-width-2': penWidthIcon(2),
  'pen-width-4': penWidthIcon(3.2),
  'pen-width-8': penWidthIcon(4.8),
  'pen-width-12': penWidthIcon(6.4),
  // 无边框 = 点线弱化框（视觉上「近乎没有」）
  'border-none': svgIcon(
    <rect x="5" y="5" width="14" height="14" rx="2.5" strokeDasharray="0.5 4" />,
  ),
  'eraser-size-4': eraserSizeIcon(2),
  'eraser-size-8': eraserSizeIcon(3),
  'eraser-size-16': eraserSizeIcon(4.5),
  'eraser-size-24': eraserSizeIcon(6),
  'eraser-size-40': eraserSizeIcon(8),
  // BPMN 工具与任务/池（docs/04-widgets-and-diagrams/bpmn.md）：事件圆 → 任务框 → 结束圆的最小流程示意
  bpmn: svgIcon(
    <>
      <circle cx="5" cy="12" r="2.3" />
      <path d="M7.5 12 H10" />
      <rect x="10" y="8" width="6" height="8" rx="1.5" />
      <path d="M16 12 H18.2" />
      <circle cx="20" cy="12" r="1.8" />
    </>,
  ),
  'bpmn-check': svgIcon(<path d="M5 12.5 L10 17 L19 7" />),
  'bpmn-task': svgIcon(<rect x="3" y="7" width="18" height="10" rx="3" />),
  'bpmn-user-task': svgIcon(
    <>
      <rect x="3" y="7" width="18" height="10" rx="3" />
      <circle cx="12" cy="10.5" r="1.8" />
      <path d="M9 15 a3 3 0 0 1 6 0" />
    </>,
  ),
  'bpmn-service-task': svgIcon(
    <>
      <rect x="3" y="7" width="18" height="10" rx="3" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 7.8 V9 M12 15 V16.2 M7.8 12 H9 M15 12 H16.2" />
    </>,
  ),
  'bpmn-subprocess': svgIcon(
    <>
      <rect x="3" y="7" width="18" height="10" rx="3" />
      <path d="M12 12.3 V15.7 M10.3 14 H13.7" />
    </>,
  ),
  'bpmn-pool': svgIcon(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4 V20" />
    </>,
  ),
  'bpmn-pool-lanes': svgIcon(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4 V20 M9 12 H21" />
    </>,
  ),
} as const satisfies Record<string, SvgIconCmp>;
