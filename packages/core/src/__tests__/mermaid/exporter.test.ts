import { describe, expect, it } from 'vitest';
import type { IWidgetData } from '../../types';
import {
  buildMermaidImportWidgets,
  exportMermaidFromWidgets,
  parseMermaidToIr,
} from '../../mermaid/index';

function zSeq(): () => string {
  let n = 0;
  return () => `a${String(++n).padStart(4, '0')}`;
}

describe('mermaid/exporter & round-trip', () => {
  it('round-trips flowchart topology, shapes, subgraph, and labels', () => {
    const src = `
      flowchart LR
        S([开始]) --> D{鉴权}
        subgraph core [核心域]
          D -->|通过| DB[(数据库)]
        end
        D -.-> E([结束])
    `;
    const first = buildMermaidImportWidgets(src, zSeq());
    const exported = exportMermaidFromWidgets(first.widgets);

    expect(exported.diagramType).toBe('flowchart');
    expect(exported.omittedCount).toBe(0);
    expect(exported.code).toContain('subgraph G1 ["核心域"]');
    expect(exported.code).toContain('-->|通过|');
    expect(exported.code).toContain('-.->');

    const reparsed = parseMermaidToIr(exported.code);
    expect(reparsed.kind).toBe('flowchart');
    if (reparsed.kind === 'flowchart') {
      expect(reparsed.nodes).toHaveLength(4);
      expect(reparsed.edges).toHaveLength(3);
      expect(reparsed.subgraphs).toHaveLength(1);
    }
  });

  it('round-trips sequenceDiagram participants, actors, activations, and messages', () => {
    const src = `
      sequenceDiagram
        actor U as 用户
        participant G as 网关
        U->>+G: 登录请求
        G-->>-U: 返回结果
    `;
    const first = buildMermaidImportWidgets(src, zSeq());
    const exported = exportMermaidFromWidgets(first.widgets);

    expect(exported.diagramType).toBe('sequence');
    expect(exported.code).toContain('actor P1 as 用户');
    expect(exported.code).toContain('participant P2 as 网关');
    expect(exported.code).toContain('activate P2');

    const reparsed = parseMermaidToIr(exported.code);
    expect(reparsed.kind).toBe('sequence');
    if (reparsed.kind === 'sequence') {
      expect(reparsed.participants).toHaveLength(2);
      expect(reparsed.messages).toHaveLength(2);
      expect(reparsed.activations).toHaveLength(1);
    }
  });

  it('round-trips mindmap hierarchy', () => {
    const src = `
      mindmap
        root((产品规划))
          用户研究
            访谈
          技术方案
    `;
    const first = buildMermaidImportWidgets(src, zSeq());
    const exported = exportMermaidFromWidgets(first.widgets);

    expect(exported.diagramType).toBe('mindmap');
    const reparsed = parseMermaidToIr(exported.code);
    expect(reparsed.kind).toBe('mindmap');
    if (reparsed.kind === 'mindmap') {
      expect(reparsed.root.text).toBe('产品规划');
      expect(reparsed.nodeCount).toBe(4);
    }
  });

  it('round-trips classDiagram and erDiagram', () => {
    const classSrc = `
      classDiagram
        class Order {
          <<entity>>
          +int id
          +pay() bool
        }
        class OrderItem {
          +int qty
        }
        Order "1" *-- "0..*" OrderItem : 包含
    `;
    const clsFirst = buildMermaidImportWidgets(classSrc, zSeq());
    const clsExported = exportMermaidFromWidgets(clsFirst.widgets);
    expect(clsExported.diagramType).toBe('class');
    expect(clsExported.code).toContain('<<entity>>');
    expect(clsExported.code).toContain('*--');

    const clsReparsed = parseMermaidToIr(clsExported.code);
    expect(clsReparsed.kind).toBe('class');
    if (clsReparsed.kind === 'class') {
      expect(clsReparsed.classes).toHaveLength(2);
      expect(clsReparsed.relations).toHaveLength(1);
    }

    const erSrc = `
      erDiagram
        USER {
          int id PK
          string email
        }
        ORDER {
          int id PK
          int user_id FK
        }
        USER ||--o{ ORDER : places
    `;
    const erFirst = buildMermaidImportWidgets(erSrc, zSeq());
    const erExported = exportMermaidFromWidgets(erFirst.widgets);
    expect(erExported.diagramType).toBe('er');
    expect(erExported.code).toContain('||--o{');

    const erReparsed = parseMermaidToIr(erExported.code);
    expect(erReparsed.kind).toBe('er');
    if (erReparsed.kind === 'er') {
      expect(erReparsed.entities).toHaveLength(2);
      expect(erReparsed.relations).toHaveLength(1);
    }
  });

  it('reports WIDGET_OMITTED_ON_EXPORT for unsupported widgets like STICKY/PEN', () => {
    const src = 'flowchart TD\n  A[甲] --> B[乙]';
    const mapped = buildMermaidImportWidgets(src, zSeq());
    const sticky = {
      id: 's1',
      type: 'STICKY',
      zOrder: 'z9',
      x: 0,
      y: 0,
      width: 180,
      height: 180,
      text: '便签',
      color: '#fff3b0',
    } as IWidgetData;

    const exported = exportMermaidFromWidgets([...mapped.widgets, sticky]);
    expect(exported.omittedCount).toBe(1);
    expect(exported.warnings.some((w) => w.code === 'WIDGET_OMITTED_ON_EXPORT')).toBe(true);
  });
});
