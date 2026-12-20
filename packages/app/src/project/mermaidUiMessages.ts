import {
  MermaidError,
  type IMermaidWarning,
  type MermaidDiagramType,
  type MermaidErrorCode,
} from '@spinth/core/host';

export const MERMAID_DIAGRAM_LABELS: Readonly<Record<MermaidDiagramType, string>> = {
  flowchart: '流程图',
  sequence: '时序图',
  mindmap: '思维导图',
  class: '类图',
  er: 'ER 图',
};

const ERROR_MESSAGES: Readonly<Record<MermaidErrorCode, string>> = {
  MERMAID_NOT_READY: '画布尚未就绪，请稍后重试',
  MERMAID_READONLY: '当前处于只读模式，无法导入到画布',
  MERMAID_EMPTY_INPUT: '请输入或粘贴 Mermaid 源码',
  MERMAID_UNSUPPORTED_DIAGRAM:
    '暂不支持该 Mermaid 图种（当前支持流程图、时序图、思维导图、类图、ER 图）',
  MERMAID_SYNTAX_ERROR: 'Mermaid 语法无法解析，请检查对应行格式',
  MERMAID_LIMIT_EXCEEDED: '内容超出单次导入上限（最多 500 个节点 / 1000 条连线）',
};

export function mermaidErrorMessage(err: unknown): string {
  if (err instanceof MermaidError) {
    const base = ERROR_MESSAGES[err.code] ?? '解析失败';
    const line = typeof err.details?.line === 'number' ? `（第 ${err.details.line} 行）` : '';
    const diagram = typeof err.details?.diagram === 'string' ? `：${err.details.diagram}` : '';
    return `${base}${diagram}${line}`;
  }
  return '操作失败，请检查源码后重试';
}

export function mermaidWarningText(w: IMermaidWarning): string {
  const lineSuffix = typeof w.line === 'number' ? `（第 ${w.line} 行）` : '';
  switch (w.code) {
    case 'UNSUPPORTED_SYNTAX_SKIPPED':
      return `已跳过暂不支持的语法指令${lineSuffix}`;
    case 'NESTED_SUBGRAPH_FLATTENED':
      return `多层嵌套子图已按单层容器展平${lineSuffix}`;
    case 'EXPLICIT_STYLE_IGNORED':
      return '已忽略源码内联颜色，统一套用当前 Spinth 样式预设';
    case 'WIDGET_OMITTED_ON_EXPORT':
      return `有 ${w.detail ?? ''} 个 Mermaid 无法表达的图元（如便签/画笔/图片）未导出`;
    case 'MIXED_DIAGRAM_FALLBACK':
      return '画布包含多种图类型，已按流程图格式导出';
  }
}

export const MERMAID_EXAMPLES: ReadonlyArray<{ id: string; label: string; code: string }> = [
  {
    id: 'flowchart',
    label: '流程图示例',
    code: [
      'flowchart LR',
      '  Start([发起申请]) --> Check{金额 > 1 万?}',
      '  subgraph approve [审批域]',
      '    Check -->|是| Director[总监审批]',
      '    Check -->|否| Auto[自动通过]',
      '    Director --> DB[(归档订单库)]',
      '    Auto --> DB',
      '  end',
      '  DB --> Done([完成放款])',
    ].join('\n'),
  },
  {
    id: 'sequence',
    label: '时序图示例',
    code: [
      'sequenceDiagram',
      '  actor U as 用户',
      '  participant G as API 网关',
      '  participant S as 订单服务',
      '  U->>+G: POST /api/orders',
      '  G->>+S: createOrder()',
      '  S-->>-G: 201 Created',
      '  G-->>-U: 返回订单号',
    ].join('\n'),
  },
  {
    id: 'mindmap',
    label: '思维导图示例',
    code: [
      'mindmap',
      '  root((版本规划))',
      '    核心能力',
      '      流程图导入',
      '      时序图导入',
      '      自动样式优化',
      '    工程质量',
      '      离线本地优先',
      '      一步撤销还原',
    ].join('\n'),
  },
  {
    id: 'class',
    label: '类图示例',
    code: [
      'classDiagram',
      '  class PaymentGateway {',
      '    <<interface>>',
      '    +charge(amount) bool',
      '  }',
      '  class Order {',
      '    +int id',
      '    +decimal total',
      '    +pay() void',
      '  }',
      '  class OrderItem {',
      '    +int productId',
      '    +int qty',
      '  }',
      '  Order "1" *-- "1..*" OrderItem : 包含',
      '  Order ..> PaymentGateway : 调用',
    ].join('\n'),
  },
  {
    id: 'er',
    label: 'ER 图示例',
    code: [
      'erDiagram',
      '  USER {',
      '    int id PK',
      '    string name',
      '    string email',
      '  }',
      '  ORDER {',
      '    int id PK',
      '    int user_id FK',
      '    decimal total',
      '  }',
      '  ORDER_ITEM {',
      '    int id PK',
      '    int order_id FK',
      '    int qty',
      '  }',
      '  USER ||--o{ ORDER : places',
      '  ORDER ||--|{ ORDER_ITEM : contains',
    ].join('\n'),
  },
];
