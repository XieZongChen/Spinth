import { describe, expect, it } from 'vitest';
import { escapeHtmlForWidget, htmlToPlainText } from '../../mermaid/ir';
import { MermaidError } from '../../mermaid/mermaidError';
import { parseClassDiagram } from '../../mermaid/parsers/classParser';
import { detectMermaidDiagram } from '../../mermaid/parsers/detect';
import { parseErDiagram } from '../../mermaid/parsers/erParser';
import { parseFlowchart } from '../../mermaid/parsers/flowchartParser';
import { parseMindmap } from '../../mermaid/parsers/mindmapParser';
import { parseSequence } from '../../mermaid/parsers/sequenceParser';

describe('mermaid/parsers/detect', () => {
  it('strips markdown mermaid fence and comments', () => {
    const input = ['```mermaid', '%% 注释', 'flowchart LR', '  A --> B', '```'].join('\n');
    const detected = detectMermaidDiagram(input);
    expect(detected.diagramType).toBe('flowchart');
    expect(detected.direction).toBe('LR');
    expect(detected.bodyLines).toHaveLength(1);
  });

  it('throws MERMAID_EMPTY_INPUT for blank source', () => {
    expect(() => detectMermaidDiagram('   \n  ')).toThrowError(MermaidError);
    try {
      detectMermaidDiagram('   ');
    } catch (err) {
      expect(err).toBeInstanceOf(MermaidError);
      expect((err as MermaidError).code).toBe('MERMAID_EMPTY_INPUT');
    }
  });

  it('throws MERMAID_UNSUPPORTED_DIAGRAM for gantt', () => {
    try {
      detectMermaidDiagram('gantt\n  title Demo');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(MermaidError);
      expect((err as MermaidError).code).toBe('MERMAID_UNSUPPORTED_DIAGRAM');
    }
  });

  it('enforces maxBytes limit', () => {
    const huge = 'flowchart TD\n' + 'A --> B\n'.repeat(100);
    try {
      detectMermaidDiagram(huge, { maxBytes: 64, maxNodes: 500, maxEdges: 1000 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(MermaidError);
      expect((err as MermaidError).code).toBe('MERMAID_LIMIT_EXCEEDED');
    }
  });
});

describe('mermaid/parsers/flowchartParser', () => {
  it('parses shapes, chained edges, labels, subgraph, and styles', () => {
    const src = `
      flowchart TD
        Start([开始]) --> Check{是否有效}
        Check -->|是| DB[(订单库)]
        Check -. 否 .-> End([结束])
        subgraph grp1 [核心流程]
          Step1[处理请求] ==> Step2(写入缓存)
        end
        style Step1 fill:#ff0000,stroke:#111,stroke-width:2px
        classDef hi fill:#00ff00
        class Step2 hi
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);

    expect(ir.direction).toBe('TD');
    expect(ir.nodes.map((n) => [n.id, n.shapeType, n.label])).toEqual([
      ['Start', 'stadium', '开始'],
      ['Check', 'diamond', '是否有效'],
      ['DB', 'eng-database', '订单库'],
      ['End', 'stadium', '结束'],
      ['Step1', 'rect', '处理请求'],
      ['Step2', 'round-rect', '写入缓存'],
    ]);

    expect(ir.edges).toHaveLength(4);
    expect(ir.edges[1]?.label).toBe('是');
    expect(ir.edges[2]?.dashed).toBe(true);
    expect(ir.edges[2]?.label).toBe('否');
    expect(ir.edges[3]?.strokeWidth).toBe(2.5);
    expect(ir.edges[3]?.endArrow).toBe('solid');

    expect(ir.subgraphs).toHaveLength(1);
    expect(ir.subgraphs[0]).toEqual({
      id: 'grp1',
      title: '核心流程',
      nodeIds: ['Step1', 'Step2'],
    });

    const step1 = ir.nodes.find((n) => n.id === 'Step1');
    const step2 = ir.nodes.find((n) => n.id === 'Step2');
    expect(step1?.rawStyle).toEqual({ fill: '#ff0000', stroke: '#111111', strokeWidth: 2 });
    expect(step2?.rawStyle).toEqual({ fill: '#00ff00' });
  });

  it('flattens nested subgraph with warning', () => {
    const src = `
      flowchart TD
        subgraph outer [外层]
          A[甲]
          subgraph inner [内层]
            B[乙]
          end
        end
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);
    expect(ir.subgraphs).toHaveLength(1);
    expect(ir.subgraphs[0]?.nodeIds).toEqual(['A', 'B']);
    expect(ir.warnings.some((w) => w.code === 'NESTED_SUBGRAPH_FLATTENED')).toBe(true);
  });

  it('does not pull already-declared external nodes into a subgraph when referenced inside it', () => {
    const src = `
      flowchart LR
        Start([开始]) --> Check{判断}
        subgraph approve [审批域]
          Check -->|是| Director[总监审批]
          Director --> DB[(订单库)]
        end
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);
    const checkNode = ir.nodes.find((n) => n.id === 'Check');
    expect(checkNode?.subgraphId).toBeUndefined();
    expect(ir.subgraphs[0]?.nodeIds).toEqual(['Director', 'DB']);
  });

  it('supports & multi-node fanout syntax', () => {
    const detected = detectMermaidDiagram('flowchart LR\n  A & B --> C');
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);
    expect(ir.nodes).toHaveLength(3);
    expect(ir.edges).toHaveLength(2);
  });
});

describe('mermaid/parsers/sequenceParser', () => {
  it('parses participants, actors, activations, and messages', () => {
    const src = `
      sequenceDiagram
        actor U as 用户
        participant G as API 网关
        U->>+G: 提交订单
        G-->>-U: 返回订单号
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseSequence(detected.bodyLines);

    expect(ir.participants).toEqual([
      { id: 'U', label: '用户', head: 'actor' },
      { id: 'G', label: 'API 网关', head: 'box' },
    ]);
    expect(ir.messages).toHaveLength(2);
    expect(ir.messages[0]).toMatchObject({
      from: 'U',
      to: 'G',
      label: '提交订单',
      dashed: false,
      endArrow: 'solid',
    });
    expect(ir.messages[1]).toMatchObject({
      from: 'G',
      to: 'U',
      label: '返回订单号',
      dashed: true,
      endArrow: 'solid',
    });
    expect(ir.activations).toEqual([{ participantId: 'G', startIndex: 0, endIndex: 1 }]);
  });
});

describe('mermaid/parsers/mindmapParser', () => {
  it('parses indented mindmap hierarchy and strips decorators', () => {
    const src = `
      mindmap
        root((架构设计))
          核心模块
            渲染引擎
            数据引擎
          [质量保障]
            单元测试
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseMindmap(detected.bodyLines);

    expect(ir.nodeCount).toBe(6);
    expect(ir.root.text).toBe('架构设计');
    expect(ir.root.children.map((c) => c.text)).toEqual(['核心模块', '质量保障']);
    expect(ir.root.children[0]?.children.map((c) => c.text)).toEqual(['渲染引擎', '数据引擎']);
  });
});

describe('mermaid/parsers/classParser', () => {
  it('parses classes, stereotypes, fields, methods, and UML relations', () => {
    const src = `
      classDiagram
        class Order {
          <<entity>>
          +int id
          +decimal total
          +pay() bool
        }
        class PaymentService {
          <<interface>>
          +charge(amount) void
        }
        Order "1" *-- "0..*" OrderItem : 包含
        Order ..> PaymentService : 调用
    `;
    const detected = detectMermaidDiagram(src);
    expect(detected.diagramType).toBe('class');
    const ir = parseClassDiagram(detected.bodyLines);

    expect(ir.classes).toHaveLength(3);
    const order = ir.classes.find((c) => c.id === 'Order')!;
    expect(order.stereotype).toBe('entity');
    expect(order.fields).toEqual(['+int id', '+decimal total']);
    expect(order.methods).toEqual(['+pay() bool']);

    expect(ir.relations).toHaveLength(2);
    expect(ir.relations[0]).toMatchObject({
      source: 'Order',
      target: 'OrderItem',
      startArrow: 'diamond',
      endArrow: 'none',
      startLabel: '1',
      endLabel: '0..*',
      label: '包含',
    });
    expect(ir.relations[1]).toMatchObject({
      source: 'Order',
      target: 'PaymentService',
      dashed: true,
      endArrow: 'arrow',
      label: '调用',
    });
  });
});

describe('mermaid/parsers/erParser', () => {
  it('parses entities, PK/FK attributes, and crow-foot cardinalities', () => {
    const src = `
      erDiagram
        USER {
          int id PK
          string name
        }
        ORDER {
          int id PK
          int user_id FK
        }
        USER ||--o{ ORDER : places
    `;
    const detected = detectMermaidDiagram(src);
    expect(detected.diagramType).toBe('er');
    const ir = parseErDiagram(detected.bodyLines);

    expect(ir.entities).toHaveLength(2);
    expect(ir.entities[0]?.attributes).toEqual(['PK id: int', 'name: string']);
    expect(ir.relations[0]).toMatchObject({
      source: 'USER',
      target: 'ORDER',
      startArrow: 'er-one',
      endArrow: 'er-zero-many',
      dashed: false,
      label: 'places',
    });
  });
});

describe('mermaid/ir HTML escaping', () => {
  it('escapes HTML/XSS tags and round-trips plain text', () => {
    const dangerous = '<img src=x onerror=alert(1)>\n第二行 & "引号"';
    const html = escapeHtmlForWidget(dangerous);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(htmlToPlainText(html)).toBe(dangerous);
  });
});
