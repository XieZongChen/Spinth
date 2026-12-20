import type { LineArrow } from '../../types';
import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, IMermaidWarning } from '../../types/mermaid';
import {
  type ISequenceActivationIr,
  type ISequenceIr,
  type ISequenceMessageIr,
  type ISequenceParticipantIr,
  normalizeMermaidLabel,
} from '../ir';
import { MermaidError } from '../mermaidError';

const PARTICIPANT_RE = /^(participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i;
const ACTIVATE_RE = /^(activate|deactivate)\s+([^\s]+)$/i;
const MESSAGE_RE = /^([^\s-]+)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))([+-])?\s*([^\s:]+)\s*:\s*(.*)$/;

function classifySeqArrow(arrow: string): { dashed: boolean; endArrow: LineArrow } {
  const dashed = arrow.startsWith('--');
  if (arrow.endsWith('>>')) return { dashed, endArrow: 'solid' };
  if (arrow.endsWith('>') || arrow.endsWith('x') || arrow.endsWith(')')) {
    return { dashed, endArrow: 'arrow' };
  }
  return { dashed, endArrow: 'none' };
}

export function parseSequence(
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): ISequenceIr {
  const participantMap = new Map<string, ISequenceParticipantIr>();
  const messages: ISequenceMessageIr[] = [];
  const activations: ISequenceActivationIr[] = [];
  const activeStack = new Map<string, number[]>();
  const warnings: IMermaidWarning[] = [];

  const ensureParticipant = (
    id: string,
    head: 'box' | 'actor' = 'box',
    label?: string,
  ): ISequenceParticipantIr => {
    const existing = participantMap.get(id);
    if (existing) return existing;
    if (participantMap.size >= limits.maxNodes) {
      throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '参与者数量超过上限', {
        limit: limits.maxNodes,
        actual: participantMap.size + 1,
      });
    }
    const item: ISequenceParticipantIr = {
      id,
      label: label ? normalizeMermaidLabel(label) : id,
      head,
    };
    participantMap.set(id, item);
    return item;
  };

  const pushActivation = (participantId: string, msgIndex: number): void => {
    const stack = activeStack.get(participantId) ?? [];
    stack.push(msgIndex);
    activeStack.set(participantId, stack);
  };

  const popActivation = (participantId: string, msgIndex: number): void => {
    const stack = activeStack.get(participantId);
    if (!stack || stack.length === 0) return;
    const startIndex = stack.pop()!;
    activations.push({
      participantId,
      startIndex,
      endIndex: Math.max(startIndex, msgIndex),
    });
  };

  let msgSeq = 0;

  for (const { line, trimmed } of bodyLines) {
    if (/^(?:autonumber|title\b)/i.test(trimmed)) {
      warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: trimmed.split(/\s+/)[0] });
      continue;
    }

    if (/^(?:alt|else|opt|loop|par|and|critical|option|break|rect|end|note)\b/i.test(trimmed)) {
      warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: trimmed.split(/\s+/)[0] });
      continue;
    }

    const pMatch = PARTICIPANT_RE.exec(trimmed);
    if (pMatch) {
      const kind = pMatch[1]!.toLowerCase() === 'actor' ? 'actor' : 'box';
      const id = pMatch[2]!;
      const alias = pMatch[3];
      ensureParticipant(id, kind, alias);
      continue;
    }

    const actMatch = ACTIVATE_RE.exec(trimmed);
    if (actMatch) {
      const op = actMatch[1]!.toLowerCase();
      const target = actMatch[2]!;
      ensureParticipant(target);
      if (op === 'activate') {
        pushActivation(target, messages.length);
      } else {
        popActivation(target, Math.max(0, messages.length - 1));
      }
      continue;
    }

    const mMatch = MESSAGE_RE.exec(trimmed);
    if (mMatch) {
      const from = mMatch[1]!;
      const arrow = mMatch[2]!;
      const modifier = mMatch[3];
      const to = mMatch[4]!;
      const label = normalizeMermaidLabel(mMatch[5] ?? '');
      ensureParticipant(from);
      ensureParticipant(to);

      if (messages.length >= limits.maxEdges) {
        throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '时序消息数量超过上限', {
          limit: limits.maxEdges,
          actual: messages.length + 1,
        });
      }

      const idx = messages.length;
      const { dashed, endArrow } = classifySeqArrow(arrow);
      messages.push({
        id: `m_${++msgSeq}`,
        from,
        to,
        label,
        dashed,
        endArrow,
        line,
      });

      if (modifier === '+') {
        pushActivation(to, idx);
      } else if (modifier === '-') {
        popActivation(from, idx);
      }
      continue;
    }

    throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行无法解析时序图语句`, { line });
  }

  // 未显式关闭的激活条默认延续到最后一条消息
  const lastIdx = Math.max(0, messages.length - 1);
  for (const [participantId, stack] of activeStack.entries()) {
    while (stack.length > 0) {
      const startIndex = stack.pop()!;
      activations.push({
        participantId,
        startIndex: Math.min(startIndex, lastIdx),
        endIndex: lastIdx,
      });
    }
  }

  if (participantMap.size === 0) {
    throw new MermaidError('MERMAID_SYNTAX_ERROR', '时序图中未解析到任何参与者', { line: 1 });
  }

  return {
    kind: 'sequence',
    participants: Array.from(participantMap.values()),
    messages,
    activations,
    warnings,
  };
}
