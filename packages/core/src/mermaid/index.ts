import type {
  IMermaidExportOptions,
  IMermaidExportResult,
  IMermaidImportOptions,
  IMermaidLimits,
  IMermaidPreviewResult,
} from '../types/mermaid';
import { DEFAULT_MERMAID_LIMITS } from '../types/mermaid';
import type { IWidgetData } from '../types';
import { exportWidgetsToMermaid } from './exporter';
import type { MermaidIr } from './ir';
import { type IMappedMermaidWidgets, mapIrToWidgets } from './mapper';
import { parseClassDiagram } from './parsers/classParser';
import { detectMermaidDiagram } from './parsers/detect';
import { parseErDiagram } from './parsers/erParser';
import { parseFlowchart } from './parsers/flowchartParser';
import { parseMindmap } from './parsers/mindmapParser';
import { parseSequence } from './parsers/sequenceParser';

export function parseMermaidToIr(
  source: string,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): MermaidIr {
  const detected = detectMermaidDiagram(source, limits);
  if (detected.diagramType === 'flowchart') {
    return parseFlowchart(detected.direction ?? 'TD', detected.bodyLines, limits);
  }
  if (detected.diagramType === 'sequence') {
    return parseSequence(detected.bodyLines, limits);
  }
  if (detected.diagramType === 'class') {
    return parseClassDiagram(detected.bodyLines, limits);
  }
  if (detected.diagramType === 'er') {
    return parseErDiagram(detected.bodyLines, limits);
  }
  return parseMindmap(detected.bodyLines, limits);
}

/** 轻量校验与摘要（供导入弹窗防抖实时预览，不触发任何写库） */
export function previewMermaid(
  source: string,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IMermaidPreviewResult {
  const ir = parseMermaidToIr(source, limits);
  if (ir.kind === 'flowchart') {
    return {
      diagramType: 'flowchart',
      nodeCount: ir.nodes.length,
      edgeCount: ir.edges.length,
      warnings: [...ir.warnings],
    };
  }
  if (ir.kind === 'sequence') {
    return {
      diagramType: 'sequence',
      nodeCount: ir.participants.length,
      edgeCount: ir.messages.length,
      warnings: [...ir.warnings],
    };
  }
  if (ir.kind === 'class') {
    return {
      diagramType: 'class',
      nodeCount: ir.classes.length,
      edgeCount: ir.relations.length,
      warnings: [...ir.warnings],
    };
  }
  if (ir.kind === 'er') {
    return {
      diagramType: 'er',
      nodeCount: ir.entities.length,
      edgeCount: ir.relations.length,
      warnings: [...ir.warnings],
    };
  }
  return {
    diagramType: 'mindmap',
    nodeCount: ir.nodeCount,
    edgeCount: Math.max(0, ir.nodeCount - 1),
    warnings: [...ir.warnings],
  };
}

export function buildMermaidImportWidgets(
  source: string,
  z: () => string,
  offset: { x: number; y: number } = { x: 0, y: 0 },
  options: IMermaidImportOptions = {},
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IMappedMermaidWidgets & { diagramType: MermaidIr['kind'] } {
  const ir = parseMermaidToIr(source, limits);
  const mapped = mapIrToWidgets(ir, z, offset, options);
  return {
    ...mapped,
    diagramType: ir.kind,
  };
}

export function exportMermaidFromWidgets(
  widgets: IWidgetData[],
  options: IMermaidExportOptions = {},
): IMermaidExportResult {
  return exportWidgetsToMermaid(widgets, options);
}
