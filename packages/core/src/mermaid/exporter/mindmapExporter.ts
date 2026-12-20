import type { IWidgetData, MindMapData } from '../../types';
import type { IRect } from '../../common/geometry';

interface IRawTreeNode {
  text?: unknown;
  children?: unknown;
}

function sanitizeLine(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  return s.replace(/\r?\n/g, ' ').trim() || '未命名节点';
}

function walkTree(node: IRawTreeNode, depth: number, out: string[]): number {
  const indent = '  '.repeat(depth);
  const text = sanitizeLine(node.text);
  out.push(depth === 1 ? `${indent}root((${text}))` : `${indent}${text}`);
  let count = 1;
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      if (child && typeof child === 'object') {
        count += walkTree(child as IRawTreeNode, depth + 1, out);
      }
    }
  }
  return count;
}

export function exportMindmapMermaid(widgets: IWidgetData[]): {
  code: string;
  exportedCount: number;
  omittedCount: number;
} {
  const mindmaps = widgets.filter((w): w is MindMapData & IRect => w.type === 'MIND_MAP');
  const first = mindmaps[0];
  const omittedCount = widgets.length - (first ? 1 : 0);

  if (!first || !first.root || typeof first.root !== 'object') {
    return {
      code: 'mindmap\n  root((中心主题))',
      exportedCount: 0,
      omittedCount,
    };
  }

  const out: string[] = ['mindmap'];
  walkTree(first.root as IRawTreeNode, 1, out);

  return {
    code: out.join('\n'),
    exportedCount: 1,
    omittedCount,
  };
}
