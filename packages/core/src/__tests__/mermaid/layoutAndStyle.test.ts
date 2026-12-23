import { describe, expect, it } from 'vitest';
import { layoutFlowchart } from '../../mermaid/layout/flowchartLayout';
import { layoutSequence } from '../../mermaid/layout/sequenceLayout';
import { mapIrToWidgets } from '../../mermaid/mapper';
import { detectMermaidDiagram } from '../../mermaid/parsers/detect';
import { parseFlowchart } from '../../mermaid/parsers/flowchartParser';
import { parseMindmap } from '../../mermaid/parsers/mindmapParser';
import { parseSequence } from '../../mermaid/parsers/sequenceParser';
import { optimizeFlowchartStyles } from '../../mermaid/styleOptimizer';

function zSeq(): () => string {
  let n = 0;
  return () => `a${String(++n).padStart(4, '0')}`;
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe('mermaid/layout/flowchartLayout', () => {
  it('lays out nodes without overlaps and respects TD / LR direction', () => {
    const src = `
      flowchart TD
        Start([开始]) --> A[步骤一]
        A --> B{判断}
        B -->|是| C[(数据库)]
        B -->|否| End([结束])
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);

    const td = layoutFlowchart(ir, 'TD');
    const rects = Array.from(td.nodeRects.values());
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        expect(rectsOverlap(rects[i]!, rects[j]!)).toBe(false);
      }
    }
    expect(td.nodeRects.get('Start')!.y).toBeLessThan(td.nodeRects.get('A')!.y);
    expect(td.nodeRects.get('A')!.y).toBeLessThan(td.nodeRects.get('B')!.y);

    const lr = layoutFlowchart(ir, 'LR');
    expect(lr.nodeRects.get('Start')!.x).toBeLessThan(lr.nodeRects.get('A')!.x);
    expect(lr.nodeRects.get('A')!.x).toBeLessThan(lr.nodeRects.get('B')!.x);
  });

  it('computes subgraph frame bounds containing all member nodes', () => {
    const src = `
      flowchart LR
        subgraph svc [业务服务]
          A[校验] --> B[落库]
        end
        Client([客户端]) --> A
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);
    const layout = layoutFlowchart(ir);

    const frame = layout.frameRects.get('svc')!;
    expect(frame).toBeDefined();
    for (const nid of ['A', 'B']) {
      const r = layout.nodeRects.get(nid)!;
      expect(r.x).toBeGreaterThanOrEqual(frame.x);
      expect(r.y).toBeGreaterThanOrEqual(frame.y);
      expect(r.x + r.width).toBeLessThanOrEqual(frame.x + frame.width);
      expect(r.y + r.height).toBeLessThanOrEqual(frame.y + frame.height);
    }
  });
});

describe('mermaid/styleOptimizer', () => {
  it('assigns semantic palette colors by node role and white card inside subgraph', () => {
    const src = `
      flowchart TD
        S([开始]) --> D{判断}
        D --> DB[(存储)]
        subgraph g1 [处理区]
          P[处理]
        end
        DB --> P --> E([结束])
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);

    const sem = optimizeFlowchartStyles(ir, { preset: 'semantic' });
    expect(sem.nodeStyles.get('S')?.color).toBe('#d1fae5');
    expect(sem.nodeStyles.get('E')?.color).toBe('#ffedd5');
    expect(sem.nodeStyles.get('D')?.color).toBe('#fef3c7');
    expect(sem.nodeStyles.get('DB')?.color).toBe('#ede9fe');
    expect(sem.nodeStyles.get('P')?.color).toBe('#ffffff');
    expect(sem.frameStyles.get('g1')?.fill).toBe('solid');

    const min = optimizeFlowchartStyles(ir, { preset: 'minimal' });
    expect(min.nodeStyles.get('DB')?.color).toBe('#ffffff');
    expect(min.frameStyles.get('g1')?.fill).toBe('none');
  });

  it('respects or ignores explicit inline styles based on option', () => {
    const src = `
      flowchart TD
        A[节点]
        style A fill:#123456,stroke:#654321
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);

    const keep = optimizeFlowchartStyles(ir, { preset: 'semantic', respectExplicitStyles: true });
    expect(keep.nodeStyles.get('A')?.color).toBe('#123456');
    expect(keep.nodeStyles.get('A')?.borderColor).toBe('#654321');
    expect(keep.warnings).toHaveLength(0);

    const drop = optimizeFlowchartStyles(ir, { preset: 'semantic', respectExplicitStyles: false });
    expect(drop.nodeStyles.get('A')?.color).toBe('#e8f0fb');
    expect(drop.warnings.some((w) => w.code === 'EXPLICIT_STYLE_IGNORED')).toBe(true);
  });
});

describe('mermaid/layout/sequenceLayout & mapper', () => {
  it('maps sequence diagram to LIFELINE, ACTIVATION, and LINE with valid ports', () => {
    const src = `
      sequenceDiagram
        actor U as 用户
        participant S as 服务端
        U->>+S: 登录
        S-->>-U: Token
    `;
    const detected = detectMermaidDiagram(src);
    const ir = parseSequence(detected.bodyLines);
    const layout = layoutSequence(ir);
    expect(layout.lifelines.get('U')!.axisX).toBeLessThan(layout.lifelines.get('S')!.axisX);

    // 验证 actor (80px) 与 box (36px) 头高不同，但首条消息两端端口反算出的世界 Y 严格水平一致
    const lifeU = layout.lifelines.get('U')!;
    const lifeS = layout.lifelines.get('S')!;
    const msg0 = layout.messages[0]!;
    const worldYStart = lifeU.headHeight + msg0.startPort * (lifeU.rect.height - lifeU.headHeight);
    const worldYEnd = lifeS.headHeight + msg0.endPort * (lifeS.rect.height - lifeS.headHeight);
    expect(Math.abs(worldYStart - worldYEnd)).toBeLessThan(0.5);

    const mapped = mapIrToWidgets(ir, zSeq(), { x: 100, y: 50 });
    const types = mapped.widgets.map((w) => w.type);
    expect(types).toEqual(['LIFELINE', 'LIFELINE', 'ACTIVATION', 'LINE', 'LINE']);
  });

  it('escapes XSS payloads when mapping flowchart widgets', () => {
    const src = 'flowchart LR\n  A[<script>alert(1)</script>] -->|<img onerror=x>| B[安全]';
    const detected = detectMermaidDiagram(src);
    const ir = parseFlowchart(detected.direction!, detected.bodyLines);
    const mapped = mapIrToWidgets(ir, zSeq());

    const shapeA = mapped.widgets.find((w) => w.type === 'SHAPE');
    const line = mapped.widgets.find((w) => w.type === 'LINE');
    expect(String((shapeA as { text?: string }).text)).not.toContain('<script>');
    expect(String((line as { text?: string }).text)).not.toContain('<img');
  });

  it('maps mindmap to native MIND_MAP widget', () => {
    const detected = detectMermaidDiagram('mindmap\n  根主题\n    分支一\n    分支二');
    const ir = parseMindmap(detected.bodyLines);
    const mapped = mapIrToWidgets(ir, zSeq());
    expect(mapped.widgets).toHaveLength(1);
    expect(mapped.widgets[0]?.type).toBe('MIND_MAP');
  });

  it('maps classDiagram and erDiagram to COMPARTMENT + LINE with non-overlapping layout', async () => {
    const { parseClassDiagram } = await import('../../mermaid/parsers/classParser');
    const { parseErDiagram } = await import('../../mermaid/parsers/erParser');

    const clsDetected = detectMermaidDiagram(
      'classDiagram\n  class IRepo {\n    <<interface>>\n    +find() void\n  }\n  class UserRepo {\n    +find() void\n  }\n  IRepo <|.. UserRepo : 实现',
    );
    const clsMapped = mapIrToWidgets(parseClassDiagram(clsDetected.bodyLines), zSeq());
    const clsBoxes = clsMapped.widgets.filter((w) => w.type === 'COMPARTMENT');
    expect(clsBoxes).toHaveLength(2);
    expect(rectsOverlap(clsBoxes[0]!, clsBoxes[1]!)).toBe(false);
    expect((clsBoxes[0] as { headerBg?: string }).headerBg).toBe('#f5f3ff');

    const erDetected = detectMermaidDiagram(
      'erDiagram\n  USER {\n    int id PK\n  }\n  ORDER {\n    int id PK\n    int user_id FK\n  }\n  USER ||--o{ ORDER : places',
    );
    const erMapped = mapIrToWidgets(parseErDiagram(erDetected.bodyLines), zSeq());
    const erBoxes = erMapped.widgets.filter((w) => w.type === 'COMPARTMENT');
    const erLines = erMapped.widgets.filter((w) => w.type === 'LINE');
    expect(erBoxes).toHaveLength(2);
    expect(rectsOverlap(erBoxes[0]!, erBoxes[1]!)).toBe(false);
    expect((erLines[0] as { endArrow?: string }).endArrow).toBe('er-zero-many');
  });
});
