/**
 * Mermaid 导入导出错误模型：core 抛 `MermaidError`，UI 侧只消费 `code` 映射中文提示，
 * 不解析 message 文本。
 */

export type MermaidErrorCode =
  | 'MERMAID_NOT_READY'
  | 'MERMAID_READONLY'
  | 'MERMAID_EMPTY_INPUT'
  | 'MERMAID_UNSUPPORTED_DIAGRAM'
  | 'MERMAID_SYNTAX_ERROR'
  | 'MERMAID_LIMIT_EXCEEDED';

export interface IMermaidErrorDetails {
  line?: number;
  diagram?: string;
  limit?: number;
  actual?: number;
  [key: string]: unknown;
}

export class MermaidError extends Error {
  readonly code: MermaidErrorCode;
  readonly details?: IMermaidErrorDetails;

  constructor(
    code: MermaidErrorCode,
    message: string,
    details?: IMermaidErrorDetails,
    options?: ErrorOptions,
  ) {
    super(`[${code}] ${message}`, options);
    this.name = 'MermaidError';
    this.code = code;
    this.details = details;
  }
}
