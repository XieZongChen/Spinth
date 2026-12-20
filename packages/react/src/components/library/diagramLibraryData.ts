import {
  BPMN_ACTIVITY_POOL_OPTIONS,
  BPMN_EVENT_GATEWAY_OPTIONS,
  BPMN_FLOW_OPTIONS,
  ER_RELATION_OPTIONS,
  SEQUENCE_ELEMENT_OPTIONS,
  SEQUENCE_FRAGMENT_OPTIONS,
  SEQUENCE_MESSAGE_OPTIONS,
  SHAPE_TYPE_OPTIONS,
  SYMBOL_OPTIONS,
  UML_ELEMENT_OPTIONS,
  UML_RELATION_OPTIONS,
  type CursorMode,
  type IActionBarOption,
} from '@spinth/core';
import type { IconName } from '../icons/iconNames';

/** 图表库纯数据（可独立单测）：7 组、中文标签、中英文搜索别名。
 *  点击动作由 DiagramLibraryPanel 解释，数据层不碰 store/命令。 */
export interface DiagramLibraryItem {
  id: string;
  label: string;
  icon?: IconName;
  text?: string;
  keywords: string[];
  mode: CursorMode;
  optionKey?: string;
  optionId?: string;
  action?: 'bpmn-validate';
  /** 场景受限图元的使用方式（图表库卡片 title / 底栏 / 顶部常态提示共用） */
  usageHint?: string;
}

export interface DiagramLibraryGroup {
  id: string;
  label: string;
  icon: IconName;
  keywords: string[];
  items: DiagramLibraryItem[];
}

function fromOption(
  mode: CursorMode,
  optionKey: string | undefined,
  o: IActionBarOption,
  extra: string[] = [],
): DiagramLibraryItem {
  return {
    id: `${mode}:${optionKey ?? 'kind'}:${o.id}`,
    label: o.label,
    icon: o.icon as IconName | undefined,
    text: o.text,
    keywords: [o.label, o.id, ...extra].map((s) => s.toLowerCase()),
    mode,
    optionKey,
    optionId: o.id,
  };
}

function withAliases(item: DiagramLibraryItem, aliases: string[]): DiagramLibraryItem {
  return { ...item, keywords: [...item.keywords, ...aliases.map((s) => s.toLowerCase())] };
}

const shapes = SHAPE_TYPE_OPTIONS.map((o) => {
  const aliases: Record<string, string[]> = {
    'eng-database': ['数据库', 'db', '存储'],
    'eng-queue': ['队列', '消息队列'],
    'eng-file': ['文件', '文档'],
    'eng-folder': ['文件夹', '目录'],
    'predefined-process': ['子过程', '子流程'],
  };
  return withAliases(fromOption('shape', 'type', o), aliases[o.id] ?? []);
});

const symbols = SYMBOL_OPTIONS.map((o) => {
  const aliases: Record<string, string[]> = {
    'net-database': ['数据库', 'db'],
    'net-server': ['服务器', '主机'],
    'net-cloud': ['云', 'cloud'],
    'net-user': ['用户', '人'],
    'doc-file': ['文件'],
    'doc-folder': ['文件夹'],
  };
  return withAliases(fromOption('symbol', 'kind', o), aliases[o.id] ?? []);
});

const FRAGMENT_LIBRARY_LABELS: Record<string, string> = {
  'fragment-alt': '分支片段',
  'fragment-opt': '可选片段',
  'fragment-loop': '循环片段',
  'fragment-par': '并行片段',
};

const sequence: DiagramLibraryItem[] = [
  ...SEQUENCE_ELEMENT_OPTIONS.map((o) => fromOption('sequence', 'kind', o)),
  ...SEQUENCE_MESSAGE_OPTIONS.map((o) => fromOption('sequence', 'kind', o)),
  ...SEQUENCE_FRAGMENT_OPTIONS.map((o) => {
    const item = withAliases(fromOption('sequence', 'kind', o), ['片段', 'fragment', '组合片段']);
    return { ...item, label: FRAGMENT_LIBRARY_LABELS[o.id] ?? o.label };
  }),
].map((item) => (item.optionId === 'lifeline' ? withAliases(item, ['生命线', 'lifeline']) : item));

const uml = [
  ...UML_ELEMENT_OPTIONS.map((o) => fromOption('uml', 'kind', o)),
  ...UML_RELATION_OPTIONS.map((o) => fromOption('uml', 'kind', o)),
  ...ER_RELATION_OPTIONS.map((o) => withAliases(fromOption('uml', 'kind', o), ['er', '实体关系'])),
];

const bpmn = [
  ...BPMN_EVENT_GATEWAY_OPTIONS.map((o) => fromOption('bpmn', 'kind', o)),
  ...BPMN_ACTIVITY_POOL_OPTIONS.map((o) => fromOption('bpmn', 'kind', o)),
  ...BPMN_FLOW_OPTIONS.map((o) => fromOption('bpmn', 'kind', o)),
];

const container: DiagramLibraryItem[] = [
  {
    id: 'frame:frame',
    label: '常规容器',
    icon: 'frame',
    keywords: ['容器', 'frame', '组', '泳道'],
    mode: 'frame',
  },
  {
    id: 'bpmn:kind:pool',
    label: '单泳道池',
    icon: 'bpmn-pool',
    keywords: ['泳道', '池', 'pool', 'bpmn', '容器'],
    mode: 'bpmn',
    optionKey: 'kind',
    optionId: 'pool',
  },
  {
    id: 'bpmn:kind:pool-lanes',
    label: '双泳道池',
    icon: 'bpmn-pool-lanes',
    keywords: ['泳道', '池', 'pool', 'bpmn', '容器', '多泳道'],
    mode: 'bpmn',
    optionKey: 'kind',
    optionId: 'pool-lanes',
  },
];

const tree: DiagramLibraryItem[] = [
  {
    id: 'tree:mind',
    label: '思维导图',
    icon: 'mindmap',
    keywords: ['脑图', 'mind', '思维导图', '树形图'],
    mode: 'mind',
  },
  {
    id: 'tree:org',
    label: '组织架构图',
    icon: 'orgchart',
    keywords: ['组织', 'org', '架构', '树形图'],
    mode: 'org',
  },
];

const DIAGRAM_LIBRARY_BASE_GROUPS: DiagramLibraryGroup[] = [
  { id: 'shape', label: '基础形状', icon: 'shape', keywords: ['形状', 'shape'], items: shapes },
  { id: 'tree', label: '树形图', icon: 'tree', keywords: ['树', 'tree', '脑图'], items: tree },
  {
    id: 'container',
    label: '容器与泳道',
    icon: 'frame',
    keywords: ['容器', '泳道', 'frame', 'pool'],
    items: container,
  },
  {
    id: 'symbol',
    label: '网络与系统符号',
    icon: 'symbol',
    keywords: ['网络', '符号', 'network', 'system'],
    items: symbols,
  },
  {
    id: 'sequence',
    label: 'UML 时序图',
    icon: 'sequence',
    keywords: ['时序', 'sequence', 'uml', '生命线'],
    items: sequence,
  },
  {
    id: 'uml',
    label: 'UML 类图与 ER 图',
    icon: 'uml',
    keywords: ['uml', '类图', 'er', '实体关系'],
    items: uml,
  },
  {
    id: 'bpmn',
    label: 'BPMN 2.0',
    icon: 'bpmn',
    keywords: ['bpmn', '流程', '工作流'],
    items: [
      ...bpmn,
      {
        id: 'bpmn:action:validate',
        label: '校验流程',
        icon: 'bpmn-check',
        keywords: ['校验', '检查', 'validate', 'bpmn'],
        mode: 'bpmn',
        action: 'bpmn-validate',
      },
    ],
  },
];

const TOOL_USAGE_HINTS: Readonly<Record<string, string>> = {
  'sequence:kind:activation': '在生命线虚线轴上点击或下拉放置激活条',
  'sequence:kind:message-sync': '从一条生命线虚线轴按住拖至另一条（或同一条）虚线轴',
  'sequence:kind:message-async': '从一条生命线虚线轴按住拖至另一条（或同一条）虚线轴',
  'sequence:kind:message-return': '从一条生命线虚线轴按住拖至另一条（或同一条）虚线轴',
  'sequence:kind:divider': '在画布或组合片段上按住拖拽拉出水平分隔线',
  'uml:kind:inherit': '在两个节点之间按住拖拽连线',
  'uml:kind:implement': '在两个节点之间按住拖拽连线',
  'uml:kind:associate': '在两个节点之间按住拖拽连线',
  'uml:kind:aggregate': '在两个节点之间按住拖拽连线',
  'uml:kind:compose': '在两个节点之间按住拖拽连线',
  'uml:kind:depend': '在两个节点之间按住拖拽连线',
  'uml:kind:er-1-1': '在两个实体表之间按住拖拽连线',
  'uml:kind:er-1-n': '在两个实体表之间按住拖拽连线',
  'uml:kind:er-01-n': '在两个实体表之间按住拖拽连线',
  'uml:kind:er-n-m': '在两个实体表之间按住拖拽连线',
  'bpmn:kind:seq-flow': '在两个流程节点之间按住拖拽连线',
  'bpmn:kind:msg-flow': '在两个流程节点之间按住拖拽连线',
  'bpmn:kind:assoc-flow': '在两个流程节点之间按住拖拽连线',
};

export const DIAGRAM_LIBRARY_GROUPS: DiagramLibraryGroup[] = DIAGRAM_LIBRARY_BASE_GROUPS.map(
  (group) => ({
    ...group,
    items: group.items.map((item) => {
      const usageHint = TOOL_USAGE_HINTS[item.id];
      return usageHint ? { ...item, usageHint } : item;
    }),
  }),
);

/** 短 ASCII 词按分隔后的 token 前缀匹配，避免 er 命中 server/router/folder/user。 */
export function keywordMatches(text: string, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const haystack = text.toLowerCase();
  if (/^[a-z0-9]{1,2}$/.test(needle)) {
    return haystack
      .split(/[\s\-_/（）()]+/)
      .some((token) => token.length > 0 && (token === needle || token.startsWith(needle)));
  }
  return haystack.includes(needle);
}

function matches(item: DiagramLibraryItem, q: string): boolean {
  return keywordMatches(item.label, q) || item.keywords.some((k) => keywordMatches(k, q));
}

/** 空查询返回全部 7 组；组名命中时整组返回；无匹配显示空状态。 */
export function filterDiagramLibrary(query: string): DiagramLibraryGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return DIAGRAM_LIBRARY_GROUPS;
  const out: DiagramLibraryGroup[] = [];
  for (const group of DIAGRAM_LIBRARY_GROUPS) {
    const groupHit =
      keywordMatches(group.label, q) || group.keywords.some((k) => keywordMatches(k, q));
    const items = groupHit ? group.items : group.items.filter((item) => matches(item, q));
    if (items.length > 0) out.push({ ...group, items });
  }
  return out;
}

/** 当前激活的受限图元用法（唯一事实源）：无匹配返回 null。 */
export function findActiveToolUsageHint(
  cursorMode: CursorMode,
  toolOptions: Record<string, Record<string, string>>,
): { label: string; hint: string } | null {
  for (const group of DIAGRAM_LIBRARY_GROUPS) {
    for (const item of group.items) {
      if (item.mode !== cursorMode || !item.usageHint || !item.optionKey || !item.optionId)
        continue;
      if (toolOptions[cursorMode]?.[item.optionKey] === item.optionId) {
        return { label: item.label, hint: item.usageHint };
      }
    }
  }
  return null;
}
