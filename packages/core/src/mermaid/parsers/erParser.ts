import type { LineArrow } from '../../types';
import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, IMermaidWarning, MermaidDirection } from '../../types/mermaid';
import {
  type IErDiagramIr,
  type IErEntityIr,
  type IErRelationIr,
  normalizeMermaidLabel,
} from '../ir';
import { MermaidError } from '../mermaidError';

const ENTITY_OPEN_RE = /^([A-Za-z0-9_$\-\u4e00-\u9fff]+)\s*\{$/;
const RELATION_RE =
  /^([A-Za-z0-9_$\-\u4e00-\u9fff]+)\s+(\|\||\|o|o\||\}\||\|\{|\}o|o\{)(\.\.|--)(\|\||\|o|o\||\}\||\|\{|\}o|o\{)\s+([A-Za-z0-9_$\-\u4e00-\u9fff]+)(?:\s*:\s*(.+))?$/;
const ATTR_RE = /^([^\s]+)\s+([^\s]+)(?:\s+([A-Za-z,]+))?(?:\s+"([^"]*)")?$/;

function mapErCardinality(token: string): LineArrow {
  if (token === '||') return 'er-one';
  if (token === '|o' || token === 'o|') return 'er-zero-one';
  if (token === '}|' || token === '|{') return 'er-many';
  if (token === '}o' || token === 'o{') return 'er-zero-many';
  return 'er-one';
}

function formatAttribute(raw: string): string {
  const m = ATTR_RE.exec(raw.trim());
  if (!m) return raw.trim();
  const typeName = m[1]!;
  const fieldName = m[2]!;
  const keyFlags = m[3]?.trim();
  const prefix = keyFlags ? `${keyFlags} ` : '';
  return `${prefix}${fieldName}: ${typeName}`;
}

export function parseErDiagram(
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IErDiagramIr {
  const entityMap = new Map<string, IErEntityIr>();
  const relations: IErRelationIr[] = [];
  const warnings: IMermaidWarning[] = [];
  let direction: MermaidDirection = 'LR';
  let activeEntity: IErEntityIr | null = null;
  let relSeq = 0;

  const ensureEntity = (id: string): IErEntityIr => {
    const existing = entityMap.get(id);
    if (existing) return existing;
    if (entityMap.size >= limits.maxNodes) {
      throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '实体数量超过上限', {
        limit: limits.maxNodes,
        actual: entityMap.size + 1,
      });
    }
    const item: IErEntityIr = { id, label: id, attributes: [] };
    entityMap.set(id, item);
    return item;
  };

  for (const { line, trimmed } of bodyLines) {
    if (activeEntity) {
      if (trimmed === '}') {
        activeEntity = null;
      } else {
        activeEntity.attributes.push(formatAttribute(trimmed));
      }
      continue;
    }

    const dirMatch = /^direction\s+(TD|TB|LR|RL|BT)$/i.exec(trimmed);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as MermaidDirection;
      continue;
    }

    const openMatch = ENTITY_OPEN_RE.exec(trimmed);
    if (openMatch) {
      activeEntity = ensureEntity(openMatch[1]!);
      continue;
    }

    const relMatch = RELATION_RE.exec(trimmed);
    if (relMatch) {
      const source = relMatch[1]!;
      const leftCard = relMatch[2]!;
      const lineStyle = relMatch[3]!;
      const rightCard = relMatch[4]!;
      const target = relMatch[5]!;
      const label = relMatch[6] ? normalizeMermaidLabel(relMatch[6]) : undefined;

      ensureEntity(source);
      ensureEntity(target);

      if (relations.length >= limits.maxEdges) {
        throw new MermaidError('MERMAID_LIMIT_EXCEEDED', 'ER 关系数量超过上限', {
          limit: limits.maxEdges,
          actual: relations.length + 1,
        });
      }

      relations.push({
        id: `er_${++relSeq}`,
        source,
        target,
        startArrow: mapErCardinality(leftCard),
        endArrow: mapErCardinality(rightCard),
        dashed: lineStyle === '..',
        label,
      });
      continue;
    }

    if (/^[A-Za-z0-9_$\-\u4e00-\u9fff]+$/.test(trimmed)) {
      ensureEntity(trimmed);
      continue;
    }

    throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行无法解析 ER 图语句`, { line });
  }

  if (entityMap.size === 0) {
    throw new MermaidError('MERMAID_SYNTAX_ERROR', 'ER 图中未解析到任何实体定义', { line: 1 });
  }

  return {
    kind: 'er',
    direction,
    entities: Array.from(entityMap.values()),
    relations,
    warnings,
  };
}
