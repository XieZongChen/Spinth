import type { LineArrow } from '../../types';
import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, IMermaidWarning, MermaidDirection } from '../../types/mermaid';
import {
  type IClassDiagramIr,
  type IClassNodeIr,
  type IClassRelationIr,
  normalizeMermaidLabel,
} from '../ir';
import { MermaidError } from '../mermaidError';

const CLASS_BLOCK_OPEN_RE = /^class\s+([A-Za-z0-9_$\u4e00-\u9fff]+)(?:\s*\["([^"]+)"\])?\s*\{$/;
const CLASS_DECL_RE = /^class\s+([A-Za-z0-9_$\u4e00-\u9fff]+)(?:\s*\["([^"]+)"\])?$/;
const STEREOTYPE_INLINE_RE = /^<<\s*([^>]+?)\s*>>\s*([A-Za-z0-9_$\u4e00-\u9fff]+)$/;
const STEREOTYPE_MEMBER_RE = /^<<\s*([^>]+?)\s*>>$/;
const MEMBER_LINE_RE = /^([A-Za-z0-9_$\u4e00-\u9fff]+)\s*:\s*(.+)$/;
const RELATION_RE =
  /^([A-Za-z0-9_$\u4e00-\u9fff]+)(?:\s+"([^"]*)")?\s*(<\|\.\.|\.\.\|>|<\|--|--\|>|\*--|--\*|o--|--o|<--|-->|<\.\.|\.\.>|<\.\.\.|\.\.\.>|---|\.\.\.|--|\.\.)\s*(?:"([^"]*)"\s+)?([A-Za-z0-9_$\u4e00-\u9fff]+)(?:\s*:\s*(.+))?$/;

function classifyClassArrow(op: string): {
  startArrow: LineArrow;
  endArrow: LineArrow;
  dashed: boolean;
} {
  const dashed = op.includes('.');
  let startArrow: LineArrow = 'none';
  let endArrow: LineArrow = 'none';

  if (op.startsWith('<|')) startArrow = 'hollow-triangle';
  else if (op.startsWith('*')) startArrow = 'diamond';
  else if (op.startsWith('o')) startArrow = 'hollow-diamond';
  else if (op.startsWith('<')) startArrow = 'arrow';

  if (op.endsWith('|>')) endArrow = 'hollow-triangle';
  else if (op.endsWith('*')) endArrow = 'diamond';
  else if (op.endsWith('o')) endArrow = 'hollow-diamond';
  else if (op.endsWith('>')) endArrow = 'arrow';

  return { startArrow, endArrow, dashed };
}

function pushMember(cls: IClassNodeIr, rawMember: string): void {
  const text = rawMember.trim();
  if (!text) return;
  const stereo = STEREOTYPE_MEMBER_RE.exec(text);
  if (stereo) {
    cls.stereotype = stereo[1]!.trim();
    return;
  }
  if (text.includes('(')) {
    cls.methods.push(text);
  } else {
    cls.fields.push(text);
  }
}

export function parseClassDiagram(
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IClassDiagramIr {
  const classMap = new Map<string, IClassNodeIr>();
  const relations: IClassRelationIr[] = [];
  const warnings: IMermaidWarning[] = [];
  let direction: MermaidDirection = 'TD';
  let activeClass: IClassNodeIr | null = null;
  let relSeq = 0;

  const ensureClass = (id: string, label?: string): IClassNodeIr => {
    const existing = classMap.get(id);
    if (existing) {
      if (label) existing.label = normalizeMermaidLabel(label);
      return existing;
    }
    if (classMap.size >= limits.maxNodes) {
      throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '类数量超过上限', {
        limit: limits.maxNodes,
        actual: classMap.size + 1,
      });
    }
    const item: IClassNodeIr = {
      id,
      label: label ? normalizeMermaidLabel(label) : id,
      fields: [],
      methods: [],
    };
    classMap.set(id, item);
    return item;
  };

  for (const { line, trimmed } of bodyLines) {
    if (activeClass) {
      if (trimmed === '}') {
        activeClass = null;
      } else {
        pushMember(activeClass, trimmed);
      }
      continue;
    }

    const dirMatch = /^direction\s+(TD|TB|LR|RL|BT)$/i.exec(trimmed);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as MermaidDirection;
      continue;
    }

    if (/^(?:note\b|namespace\b|style\b|classDef\b|cssClass\b|link\b|click\b|\})/i.test(trimmed)) {
      warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: trimmed.split(/\s+/)[0] });
      continue;
    }

    const openMatch = CLASS_BLOCK_OPEN_RE.exec(trimmed);
    if (openMatch) {
      activeClass = ensureClass(openMatch[1]!, openMatch[2]);
      continue;
    }

    const declMatch = CLASS_DECL_RE.exec(trimmed);
    if (declMatch) {
      ensureClass(declMatch[1]!, declMatch[2]);
      continue;
    }

    const stereoMatch = STEREOTYPE_INLINE_RE.exec(trimmed);
    if (stereoMatch) {
      const cls = ensureClass(stereoMatch[2]!);
      cls.stereotype = stereoMatch[1]!.trim();
      continue;
    }

    const relMatch = RELATION_RE.exec(trimmed);
    if (relMatch) {
      const source = relMatch[1]!;
      const startLabel = relMatch[2]?.trim() || undefined;
      const op = relMatch[3]!;
      const endLabel = relMatch[4]?.trim() || undefined;
      const target = relMatch[5]!;
      const label = relMatch[6] ? normalizeMermaidLabel(relMatch[6]) : undefined;

      ensureClass(source);
      ensureClass(target);

      if (relations.length >= limits.maxEdges) {
        throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '类关系数量超过上限', {
          limit: limits.maxEdges,
          actual: relations.length + 1,
        });
      }

      const { startArrow, endArrow, dashed } = classifyClassArrow(op);
      relations.push({
        id: `cr_${++relSeq}`,
        source,
        target,
        startArrow,
        endArrow,
        dashed,
        label,
        startLabel,
        endLabel,
      });
      continue;
    }

    const memMatch = MEMBER_LINE_RE.exec(trimmed);
    if (memMatch) {
      const cls = ensureClass(memMatch[1]!);
      pushMember(cls, memMatch[2]!);
      continue;
    }

    throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行无法解析类图语句`, { line });
  }

  if (classMap.size === 0) {
    throw new MermaidError('MERMAID_SYNTAX_ERROR', '类图中未解析到任何类定义', { line: 1 });
  }

  return {
    kind: 'class',
    direction,
    classes: Array.from(classMap.values()),
    relations,
    warnings,
  };
}
