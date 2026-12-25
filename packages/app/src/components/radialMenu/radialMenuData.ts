import { LINE_TYPE_OPTIONS, type CursorMode } from '@spinth/core';
import type { IconName } from '../icons/iconNames';
import { DIAGRAM_LIBRARY_GROUPS, type DiagramLibraryItem } from '../library/diagramLibraryData';
import type { ToolTone } from '../toolbar/toolbarCompositeTools';

export type RadialCategoryId =
  'general' | 'shape' | 'container' | 'tree' | 'symbol' | 'sequence' | 'uml' | 'bpmn';

/** 单个可激活的轮盘扇区动作 */
export interface IRadialActionItem {
  id: string;
  label: string;
  icon?: IconName;
  text?: string;
  mode: CursorMode;
  optionKey?: string;
  optionId?: string;
  usageHint?: string;
}

/** 第 1 圈顶层大类定义（固定 8 格） */
export interface IRadialCategory {
  id: RadialCategoryId;
  label: string;
  icon: IconName;
  tone: ToolTone;
  defaultAction: IRadialActionItem;
  ring2: readonly IRadialActionItem[];
  ring3: readonly IRadialActionItem[];
}

/** 第 2 / 3 圈单圈最大容量 */
export const RADIAL_RING_MAX_ITEMS = 10;

/** 基础形状第 2 圈高频优先顺序（其余自动落入第 3 圈，避免硬编码全量形状表） */
const SHAPE_RING2_PRIORITY: readonly string[] = [
  'round-rect',
  'rect',
  'diamond',
  'ellipse',
  'stadium',
  'parallelogram-right',
  'eng-database',
  'document',
  'hexagon',
  'predefined-process',
];

function toActionItem(item: DiagramLibraryItem): IRadialActionItem {
  return {
    id: item.id,
    label: item.label,
    icon: item.icon,
    text: item.text,
    mode: item.mode,
    optionKey: item.optionKey,
    optionId: item.optionId,
    usageHint: item.usageHint,
  };
}

function libraryItemsOf(groupId: string): IRadialActionItem[] {
  const group = DIAGRAM_LIBRARY_GROUPS.find((g) => g.id === groupId);
  if (!group) return [];
  // 过滤非创建型动作项（如 BPMN 校验流程），轮盘只承载工具与图元激活
  return group.items.filter((item) => !item.action).map(toActionItem);
}

function splitShapes(items: readonly IRadialActionItem[]): {
  ring2: IRadialActionItem[];
  ring3: IRadialActionItem[];
} {
  const byOptionId = new Map<string, IRadialActionItem>();
  for (const item of items) {
    if (item.optionId) byOptionId.set(item.optionId, item);
  }
  const ring2: IRadialActionItem[] = [];
  const picked = new Set<string>();
  for (const optId of SHAPE_RING2_PRIORITY) {
    const found = byOptionId.get(optId);
    if (found) {
      ring2.push(found);
      picked.add(found.id);
    }
  }
  const ring3: IRadialActionItem[] = [];
  for (const item of items) {
    if (picked.has(item.id)) continue;
    if (ring2.length < RADIAL_RING_MAX_ITEMS) ring2.push(item);
    else ring3.push(item);
  }
  return { ring2, ring3 };
}

function buildGeneralItems(): IRadialActionItem[] {
  const lineOrder = ['ELBOWED', 'CURVE', 'STRAIGHT'];
  const sortedLines = [...LINE_TYPE_OPTIONS].sort(
    (a, b) => lineOrder.indexOf(a.id) - lineOrder.indexOf(b.id),
  );
  return [
    { id: 'general:cursor', label: '选择', icon: 'select', mode: 'cursor' },
    { id: 'general:sticky', label: '便签', icon: 'sticky', mode: 'sticky' },
    { id: 'general:text', label: '文本', icon: 'text', mode: 'text' },
    ...sortedLines.map((o) => ({
      id: `line:type:${o.id}`,
      label: `${o.label}连线`,
      icon: o.icon as IconName | undefined,
      mode: 'line' as const,
      optionKey: 'type',
      optionId: o.id,
    })),
    { id: 'general:pen', label: '画笔', icon: 'pen', mode: 'pen' },
    { id: 'general:eraser', label: '橡皮', icon: 'eraser', mode: 'eraser' },
    { id: 'general:hand', label: '抓手', icon: 'hand', mode: 'hand' },
  ];
}

/**
 * 构建 8 大类同心圆轮盘数据（直接复用 @spinth/core 选项与图表库单一事实源）。
 * treeKind 用于「树形图」大类直点时延续用户上次选择的脑图/组织架构模式。
 */
export function buildRadialCategories(treeKind: 'mind' | 'org' = 'mind'): IRadialCategory[] {
  const generalItems = buildGeneralItems();
  const shapeSplit = splitShapes(libraryItemsOf('shape'));
  const containerItems = libraryItemsOf('container');
  const treeItems = libraryItemsOf('tree');
  const symbolItems = libraryItemsOf('symbol');
  const sequenceItems = libraryItemsOf('sequence');
  const umlItems = libraryItemsOf('uml');
  const bpmnItems = libraryItemsOf('bpmn');

  return [
    {
      id: 'general',
      label: '常用白板',
      icon: 'sticky',
      tone: 'sticky',
      defaultAction: { id: 'general:sticky', label: '便签', icon: 'sticky', mode: 'sticky' },
      ring2: generalItems,
      ring3: [],
    },
    {
      id: 'shape',
      label: '基础形状',
      icon: 'shape',
      tone: 'shape',
      defaultAction: { id: 'shape:default', label: '基础形状', icon: 'shape', mode: 'shape' },
      ring2: shapeSplit.ring2,
      ring3: shapeSplit.ring3,
    },
    {
      id: 'container',
      label: '容器与泳道',
      icon: 'frame',
      tone: 'shape',
      defaultAction: { id: 'frame:frame', label: '常规容器', icon: 'frame', mode: 'frame' },
      ring2: containerItems,
      ring3: [],
    },
    {
      id: 'tree',
      label: '树形图',
      icon: 'tree',
      tone: 'mind',
      defaultAction:
        treeKind === 'org'
          ? { id: 'tree:org', label: '组织架构图', icon: 'orgchart', mode: 'org' }
          : { id: 'tree:mind', label: '思维导图', icon: 'mindmap', mode: 'mind' },
      ring2: treeItems,
      ring3: [],
    },
    {
      id: 'symbol',
      label: '网络与系统符号',
      icon: 'symbol',
      tone: 'shape',
      defaultAction: {
        id: 'symbol:default',
        label: '网络与系统符号',
        icon: 'symbol',
        mode: 'symbol',
      },
      ring2: symbolItems.slice(0, 8),
      ring3: symbolItems.slice(8),
    },
    {
      id: 'sequence',
      label: 'UML 时序图',
      icon: 'sequence',
      tone: 'shape',
      defaultAction: {
        id: 'sequence:default',
        label: 'UML 时序图',
        icon: 'sequence',
        mode: 'sequence',
      },
      ring2: sequenceItems.slice(0, RADIAL_RING_MAX_ITEMS),
      ring3: sequenceItems.slice(RADIAL_RING_MAX_ITEMS),
    },
    {
      id: 'uml',
      label: 'UML 类图与 ER',
      icon: 'uml',
      tone: 'shape',
      defaultAction: { id: 'uml:default', label: 'UML 类图与 ER', icon: 'uml', mode: 'uml' },
      ring2: umlItems.slice(0, RADIAL_RING_MAX_ITEMS),
      ring3: umlItems.slice(RADIAL_RING_MAX_ITEMS),
    },
    {
      id: 'bpmn',
      label: 'BPMN 2.0',
      icon: 'bpmn',
      tone: 'shape',
      defaultAction: { id: 'bpmn:default', label: 'BPMN 2.0', icon: 'bpmn', mode: 'bpmn' },
      ring2: bpmnItems.slice(0, 9),
      ring3: bpmnItems.slice(9),
    },
  ];
}

/** 唤起瞬间根据当前工具模式推导默认展开的第 1 圈大类 */
export function resolveInitialCategoryId(
  cursorMode: CursorMode,
  lastCategoryId: RadialCategoryId | null,
): RadialCategoryId {
  switch (cursorMode) {
    case 'shape':
      return 'shape';
    case 'frame':
      return 'container';
    case 'mind':
    case 'org':
      return 'tree';
    case 'symbol':
      return 'symbol';
    case 'sequence':
      return 'sequence';
    case 'uml':
      return 'uml';
    case 'bpmn':
      return 'bpmn';
    default:
      return lastCategoryId ?? 'general';
  }
}

/** 判断某动作项是否与当前激活的工具及默认子参数一致（用于高亮现行选项） */
export function isRadialActionActive(
  item: IRadialActionItem,
  cursorMode: CursorMode,
  toolOptions: Record<string, Record<string, string>>,
): boolean {
  if (item.mode !== cursorMode) return false;
  if (!item.optionKey || !item.optionId) return true;
  return toolOptions[cursorMode]?.[item.optionKey] === item.optionId;
}
