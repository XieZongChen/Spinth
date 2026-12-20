import type { IRect } from '../../common/geometry';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';

/**
 * dev/E2E 控件级探针聚合（仅由 debugSnapshot.ts 在 DEV 入口消费）：
 * 收口各控件特有的调试探针（LINE 两端标签、COMPARTMENT 布局、TEXT/STICKY spans、
 * IMAGE 渲染/加载探针、底板首帧探针），避免 debugSnapshot.ts 硬编码重复查表与分散强转。
 */
export interface IDebugVmLike {
  id: string;
  type: string;
  root: { zOrder?: string };
  state: Record<string, unknown>;
  /** LINE 两端标签锚点探针（E2E 双击定位） */
  endLabelAnchorsDebug?: {
    start: { x: number; y: number } | null;
    end: { x: number; y: number } | null;
  } | null;
  /** COMPARTMENT 布局探针（E2E 定位标题/栏中心） */
  layoutDebug?: {
    headerRect: IRect;
    headerTextRect: IRect;
    stereotypeRect: IRect | null;
    sectionRects: IRect[];
    dividerYs: number[];
    contentHeight: number;
  } | null;
  /** IMAGE 真渲染探针：sprite 已建（占位 = false） */
  hasSprite?: boolean;
  /** 首帧底板探针（STICKY/SHAPE/SYMBOL/FRAME/LIFELINE） */
  bgRendered?: boolean;
  /** IMAGE 加载会话探针（src/状态/重试次数/纹理标识） */
  loadDebug?: unknown;
}

/** 按控件类型挑取调试目标 VM：优先已选中该类型者，否则回退首个同类型 VM */
export function pickDebugVmByType(
  vmMapping: Map<string, IDebugVmLike>,
  selectedIds: readonly string[],
  type: string,
): IDebugVmLike | undefined {
  const selectedId = selectedIds.find((sid) => vmMapping.get(sid)?.type === type);
  if (selectedId) return vmMapping.get(selectedId);
  for (const vm of vmMapping.values()) {
    if (vm.type === type) return vm;
  }
  return undefined;
}

/** 聚合控件特有的跨类型调试探针字段 */
export function collectWidgetDebugProbes(
  vmMapping: Map<string, IDebugVmLike>,
  selectedIds: readonly string[],
) {
  const lineVm = pickDebugVmByType(vmMapping, selectedIds, 'LINE');
  const compartmentVm = pickDebugVmByType(vmMapping, selectedIds, 'COMPARTMENT');
  let textVm: IDebugVmLike | undefined;
  for (const vm of vmMapping.values()) {
    if (vm.type === 'TEXT' || vm.type === 'STICKY') {
      textVm = vm;
      break;
    }
  }
  const text = textVm ? String(textVm.state.text ?? '') : '';
  return {
    lineEndLabels: lineVm?.endLabelAnchorsDebug ?? null,
    compartmentLayout: compartmentVm?.layoutDebug ?? null,
    textSpans: htmlToDoc(text).flatMap((p: { spans: unknown }) => p.spans),
  };
}

/** VM 位置快照（数据左上语义） */
export function serializeVmPositionDebug(vm: IDebugVmLike) {
  return {
    id: vm.id,
    x: vm.state.x,
    y: vm.state.y,
    zOrder: vm.root.zOrder,
  };
}

/** VM 状态与渲染探针快照 */
export function serializeVmStateDebug(vm: IDebugVmLike) {
  return {
    ...(JSON.parse(JSON.stringify(vm.state)) as Record<string, unknown>),
    hasSprite: vm.hasSprite ?? null,
    bgRendered: vm.bgRendered ?? null,
    imageLoad: vm.loadDebug ?? null,
  };
}
