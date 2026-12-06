import { svgIcon, type SvgIconCmp } from './svgIcons';
import type { BpmnIconName } from './iconNames';

/** BPMN 工具与任务/池自绘图标（docs/04-widgets-and-diagrams/bpmn.md）：单独成表，保持
 *  svgIcons.tsx 在 400 行红线内；Icon.tsx 与 SVG_ICONS 合并。 */
export const BPMN_ICONS: Record<BpmnIconName, SvgIconCmp> = {
  // 事件圆 → 任务框 → 结束圆的最小流程示意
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
};
