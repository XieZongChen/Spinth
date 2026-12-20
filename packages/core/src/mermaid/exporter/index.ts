import type { IWidgetData } from '../../types';
import type {
  IMermaidExportOptions,
  IMermaidExportResult,
  IMermaidWarning,
  MermaidDiagramType,
} from '../../types/mermaid';
import { exportFlowchartMermaid } from './flowchartExporter';
import { exportMindmapMermaid } from './mindmapExporter';
import { exportSequenceMermaid } from './sequenceExporter';

export function detectExportDiagramType(widgets: IWidgetData[]): {
  diagramType: MermaidDiagramType;
  mixed: boolean;
} {
  const hasMindmap = widgets.some((w) => w.type === 'MIND_MAP');
  const hasLifeline = widgets.some((w) => w.type === 'LIFELINE');
  const hasShape = widgets.some((w) => w.type === 'SHAPE');

  const kinds = [hasMindmap, hasLifeline, hasShape].filter(Boolean).length;

  if (hasLifeline && !hasShape && !hasMindmap) {
    return { diagramType: 'sequence', mixed: false };
  }
  if (hasMindmap && !hasShape && !hasLifeline) {
    return { diagramType: 'mindmap', mixed: false };
  }
  return { diagramType: 'flowchart', mixed: kinds > 1 };
}

export function exportWidgetsToMermaid(
  widgets: IWidgetData[],
  options: IMermaidExportOptions = {},
): IMermaidExportResult {
  const warnings: IMermaidWarning[] = [];
  const { diagramType, mixed } = detectExportDiagramType(widgets);

  if (mixed) {
    warnings.push({ code: 'MIXED_DIAGRAM_FALLBACK' });
  }

  let res: { code: string; exportedCount: number; omittedCount: number };
  if (diagramType === 'sequence') {
    res = exportSequenceMermaid(widgets);
  } else if (diagramType === 'mindmap') {
    res = exportMindmapMermaid(widgets);
  } else {
    res = exportFlowchartMermaid(widgets, options.includeStyles ?? false);
  }

  if (res.omittedCount > 0) {
    warnings.push({
      code: 'WIDGET_OMITTED_ON_EXPORT',
      detail: String(res.omittedCount),
    });
  }

  return {
    diagramType,
    code: res.code,
    exportedCount: res.exportedCount,
    omittedCount: res.omittedCount,
    warnings,
  };
}
