import {
  BPMN_ACTIVITY_POOL_OPTIONS,
  BPMN_EVENT_GATEWAY_OPTIONS,
  BPMN_FLOW_OPTIONS,
  BPMN_VALIDATE_OPTIONS,
  ER_RELATION_OPTIONS,
  SEQUENCE_ELEMENT_OPTIONS,
  SEQUENCE_FRAGMENT_OPTIONS,
  SEQUENCE_MESSAGE_OPTIONS,
  SYMBOL_OPTIONS,
  TREE_KIND_OPTIONS,
  UML_ELEMENT_OPTIONS,
  UML_RELATION_OPTIONS,
  type CursorMode,
  type IActionBarOption,
} from '@spinth/core';
import type { IconName } from './icons/iconNames';

/** 工具坞主题色（与 Toolbar 的 base 工具共用；复合工具定义拆出后类型/常量在此）。 */
export type ToolTone = 'ink' | 'hand' | 'shape' | 'text' | 'line' | 'pen' | 'sticky' | 'mind';

export interface ToolSubMenuGroup {
  key: string;
  options: IActionBarOption[];
}

export interface ToolFlyoutGroupInput {
  options: IActionBarOption[];
  current: string;
  activeClass: string;
  onPick: (id: string) => void;
}

export interface ToolDef {
  id: string;
  mode: CursorMode;
  icon: IconName;
  title: string;
  tone: ToolTone;
  subMenuGroups?: ToolSubMenuGroup[];
  buildSubMenuGroups?: () => ToolFlyoutGroupInput[];
  activate?: () => void;
}

/** 激活态按工具主题色染色；完整类名字符串保证被 Tailwind 扫描到。 */
export const TONE_ACTIVE: Record<ToolTone, string> = {
  ink: 'bg-surface-active text-ink',
  hand: 'bg-tool-hand-soft text-tool-hand-ink',
  shape: 'bg-tool-shape-soft text-tool-shape-ink',
  text: 'bg-tool-text-soft text-tool-text-ink',
  line: 'bg-tool-line-soft text-tool-line-ink',
  pen: 'bg-tool-pen-soft text-tool-pen-ink',
  sticky: 'bg-tool-sticky-soft text-tool-sticky-ink',
  mind: 'bg-tool-mind-soft text-tool-mind-ink',
};

export interface CompositeToolInput {
  toolOptions: Record<string, Record<string, string>>;
  treeKind: 'mind' | 'org';
  setCursorMode: (mode: CursorMode) => void;
  setDefaultToolOption: (tool: CursorMode, key: string, id: string) => void;
}

export interface CompositeTools {
  symbolDef: ToolDef;
  frameDef: ToolDef;
  treeDef: ToolDef;
  sequenceDef: ToolDef;
  umlDef: ToolDef;
  bpmnDef: ToolDef;
}

/** 符号 / 容器 / 树 / 时序 / UML 五个复合工具定义（Toolbar.tsx 只留槽位与渲染）。 */
export function buildCompositeTools(input: CompositeToolInput): CompositeTools {
  const { toolOptions, treeKind, setCursorMode, setDefaultToolOption } = input;
  const symbolCur = toolOptions['symbol']?.kind ?? 'net-server';
  const symbolOpt = SYMBOL_OPTIONS.find((o) => o.id === symbolCur) ?? SYMBOL_OPTIONS[0]!;
  const symbolDef: ToolDef = {
    id: 'symbol',
    mode: 'symbol',
    icon: (symbolOpt.icon ?? 'symbol') as IconName,
    title: '符号 (N)',
    tone: 'shape',
    subMenuGroups: [{ key: 'kind', options: SYMBOL_OPTIONS }],
  };

  const frameDef: ToolDef = {
    id: 'frame',
    mode: 'frame',
    icon: 'frame',
    title: '容器 (C)',
    tone: 'shape',
  };

  const treeLabel = treeKind === 'org' ? '树形图 · 组织架构 (O)' : '树形图 · 脑图 (M)';
  const treeDef: ToolDef = {
    id: 'tree',
    mode: treeKind,
    icon: 'tree',
    title: treeLabel,
    tone: 'mind',
    activate: () => setCursorMode(treeKind),
    buildSubMenuGroups: () => [
      {
        options: TREE_KIND_OPTIONS as unknown as IActionBarOption[],
        current: treeKind,
        activeClass: TONE_ACTIVE.mind,
        onPick: (id) => setCursorMode(id as 'mind' | 'org'),
      },
    ],
  };

  const sequenceKind = toolOptions['sequence']?.kind ?? '';
  const pickSequenceKind = (id: string): void => setDefaultToolOption('sequence', 'kind', id);
  const sequenceDef: ToolDef = {
    id: 'sequence',
    mode: 'sequence',
    icon: 'sequence',
    title: '时序图 (Q)',
    tone: 'shape',
    buildSubMenuGroups: () => [
      {
        options: SEQUENCE_ELEMENT_OPTIONS,
        current: sequenceKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickSequenceKind,
      },
      {
        options: SEQUENCE_MESSAGE_OPTIONS,
        current: sequenceKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickSequenceKind,
      },
      {
        options: SEQUENCE_FRAGMENT_OPTIONS,
        current: sequenceKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickSequenceKind,
      },
    ],
  };

  const umlKind = toolOptions['uml']?.kind ?? 'class';
  const pickUmlKind = (id: string): void => setDefaultToolOption('uml', 'kind', id);
  const umlDef: ToolDef = {
    id: 'uml',
    mode: 'uml',
    icon: 'uml',
    title: '类图 / ER (U)',
    tone: 'shape',
    buildSubMenuGroups: () => [
      {
        options: UML_ELEMENT_OPTIONS,
        current: umlKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickUmlKind,
      },
      {
        options: UML_RELATION_OPTIONS,
        current: umlKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickUmlKind,
      },
      {
        options: ER_RELATION_OPTIONS,
        current: umlKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickUmlKind,
      },
    ],
  };

  const bpmnKind = toolOptions['bpmn']?.kind ?? 'start-event';
  const pickBpmnKind = (id: string): void => setDefaultToolOption('bpmn', 'kind', id);
  const bpmnDef: ToolDef = {
    id: 'bpmn',
    mode: 'bpmn',
    icon: 'bpmn',
    title: 'BPMN (B)',
    tone: 'shape',
    buildSubMenuGroups: () => [
      {
        options: BPMN_EVENT_GATEWAY_OPTIONS,
        current: bpmnKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickBpmnKind,
      },
      {
        options: BPMN_ACTIVITY_POOL_OPTIONS,
        current: bpmnKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickBpmnKind,
      },
      {
        options: BPMN_FLOW_OPTIONS,
        current: bpmnKind,
        activeClass: TONE_ACTIVE.shape,
        onPick: pickBpmnKind,
      },
      {
        // 动作组不是单选态：current 固定空，点击只发 action
        options: BPMN_VALIDATE_OPTIONS,
        current: '',
        activeClass: TONE_ACTIVE.shape,
        onPick: (id) => setDefaultToolOption('bpmn', 'action', id),
      },
    ],
  };

  return { symbolDef, frameDef, treeDef, sequenceDef, umlDef, bpmnDef };
}
