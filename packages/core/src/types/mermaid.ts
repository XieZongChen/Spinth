import { z } from 'zod';

/** 支持的 Mermaid 图种（一期实现 flowchart / sequence / mindmap；class / er 预留） */
export const MermaidDiagramTypeSchema = z.enum(['flowchart', 'sequence', 'mindmap', 'class', 'er']);
export type MermaidDiagramType = z.infer<typeof MermaidDiagramTypeSchema>;

/** 导入样式优化预设：语义柔和 / 极简工程 / 保留原样 */
export const MermaidStylePresetSchema = z.enum(['semantic', 'minimal', 'preserve']);
export type MermaidStylePreset = z.infer<typeof MermaidStylePresetSchema>;

/** Flowchart 布局方向 */
export const MermaidDirectionSchema = z.enum(['TD', 'TB', 'LR', 'RL', 'BT']);
export type MermaidDirection = z.infer<typeof MermaidDirectionSchema>;

/** 结构化 warning 码（UI 侧按 code 映射中文提示，不解析 detail） */
export const MermaidWarningCodeSchema = z.enum([
  'UNSUPPORTED_SYNTAX_SKIPPED',
  'NESTED_SUBGRAPH_FLATTENED',
  'EXPLICIT_STYLE_IGNORED',
  'WIDGET_OMITTED_ON_EXPORT',
  'MIXED_DIAGRAM_FALLBACK',
]);
export type MermaidWarningCode = z.infer<typeof MermaidWarningCodeSchema>;

export const MermaidWarningSchema = z.object({
  code: MermaidWarningCodeSchema,
  line: z.number().int().positive().optional(),
  detail: z.string().optional(),
});
export type IMermaidWarning = z.infer<typeof MermaidWarningSchema>;

export const MermaidImportOptionsSchema = z.object({
  stylePreset: MermaidStylePresetSchema.optional(),
  respectExplicitStyles: z.boolean().optional(),
  directionOverride: MermaidDirectionSchema.optional(),
  focusAfterImport: z.boolean().optional(),
});
export type IMermaidImportOptions = z.infer<typeof MermaidImportOptionsSchema>;

export interface IMermaidImportResult {
  diagramType: MermaidDiagramType;
  createdIds: string[];
  nodeCount: number;
  edgeCount: number;
  warnings: IMermaidWarning[];
}

export interface IMermaidPreviewResult {
  diagramType: MermaidDiagramType;
  nodeCount: number;
  edgeCount: number;
  warnings: IMermaidWarning[];
}

export const MermaidExportScopeSchema = z.enum(['auto', 'selection', 'all']);
export type MermaidExportScope = z.infer<typeof MermaidExportScopeSchema>;

export const MermaidExportOptionsSchema = z.object({
  scope: MermaidExportScopeSchema.optional(),
  includeStyles: z.boolean().optional(),
});
export type IMermaidExportOptions = z.infer<typeof MermaidExportOptionsSchema>;

export interface IMermaidExportResult {
  diagramType: MermaidDiagramType;
  code: string;
  exportedCount: number;
  omittedCount: number;
  warnings: IMermaidWarning[];
}

export interface IMermaidLimits {
  maxBytes: number;
  maxNodes: number;
  maxEdges: number;
}

/** 安全上限：防异常大文本阻塞主线程 */
export const DEFAULT_MERMAID_LIMITS: Readonly<IMermaidLimits> = Object.freeze({
  maxBytes: 256 * 1024,
  maxNodes: 500,
  maxEdges: 1000,
});
