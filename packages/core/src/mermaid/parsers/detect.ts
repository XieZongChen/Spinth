import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, MermaidDiagramType, MermaidDirection } from '../../types/mermaid';
import { MermaidError } from '../mermaidError';

export interface IDetectedMermaid {
  diagramType: MermaidDiagramType;
  /** 仅 flowchart 有效 */
  direction?: MermaidDirection;
  /** 剥离首行声明后的有效内容行（保留原始 1-based 行号以便报错与 warning） */
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>;
}

const FENCE_RE = /```(?:mermaid)?\s*\r?\n([\s\S]*?)```/i;
const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
const INIT_DIRECTIVE_RE = /%%\{[\s\S]*?\}%%/g;

/** 剥离 Markdown 代码块围栏、YAML frontmatter 与 %%{init:...}%% 指令 */
export function extractMermaidCode(
  input: string,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): string {
  const bytes = new TextEncoder().encode(input).byteLength;
  if (bytes > limits.maxBytes) {
    throw new MermaidError('MERMAID_LIMIT_EXCEEDED', 'Mermaid 源码超过最大字节限制', {
      limit: limits.maxBytes,
      actual: bytes,
    });
  }
  const trimmed = input.trim();
  if (!trimmed) {
    throw new MermaidError('MERMAID_EMPTY_INPUT', '请输入 Mermaid 源码');
  }
  const fenceMatch = FENCE_RE.exec(trimmed);
  let code = fenceMatch?.[1] !== undefined ? fenceMatch[1] : trimmed;
  code = code.replace(FRONTMATTER_RE, '').replace(INIT_DIRECTIVE_RE, '').trim();
  if (!code) {
    throw new MermaidError('MERMAID_EMPTY_INPUT', '未检测到有效的 Mermaid 代码内容');
  }
  return code;
}

/** 识别 Mermaid 图种并返回正文行 */
export function detectMermaidDiagram(
  input: string,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IDetectedMermaid {
  const code = extractMermaidCode(input, limits);
  const rawLines = code.split(/\r?\n/);

  let headerIdx = -1;
  let headerText = '';
  for (let i = 0; i < rawLines.length; i++) {
    const t = rawLines[i]!.trim();
    if (!t || t.startsWith('%%')) continue;
    headerIdx = i;
    headerText = t;
    break;
  }

  if (headerIdx === -1) {
    throw new MermaidError('MERMAID_EMPTY_INPUT', '未检测到有效的 Mermaid 图声明');
  }

  const bodyLines: Array<{ line: number; raw: string; trimmed: string }> = [];
  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const raw = rawLines[i]!;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('%%')) continue;
    bodyLines.push({ line: i + 1, raw, trimmed });
  }

  const flowMatch = /^(?:flowchart|graph)(?:\s+(TD|TB|LR|RL|BT))?(?:\s*;)?$/i.exec(headerText);
  if (flowMatch) {
    const dir = (flowMatch[1]?.toUpperCase() ?? 'TD') as MermaidDirection;
    return { diagramType: 'flowchart', direction: dir, bodyLines };
  }

  if (/^sequenceDiagram\b/i.test(headerText)) {
    return { diagramType: 'sequence', bodyLines };
  }

  if (/^mindmap\b/i.test(headerText)) {
    return { diagramType: 'mindmap', bodyLines };
  }

  if (/^classDiagram\b/i.test(headerText)) {
    return { diagramType: 'class', bodyLines };
  }

  if (/^erDiagram\b/i.test(headerText)) {
    return { diagramType: 'er', bodyLines };
  }

  const firstToken = headerText.split(/\s+/)[0] ?? headerText;
  throw new MermaidError('MERMAID_UNSUPPORTED_DIAGRAM', `暂不支持该图种：${firstToken}`, {
    diagram: firstToken,
    line: headerIdx + 1,
  });
}
