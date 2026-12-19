import { describe, expect, it } from 'vitest';
import { buildTemplateWidgets } from '../../board/templates';
import { WIDGET_REGISTRY, type IWidgetData } from '../../types';
import type { ITreeNodeSpec } from '../../types/tree';
import { validateBpmnDiagram, type IBpmnWidgetSnapshot } from '../../widgets/bpmn/bpmnValidate';

const IDS = ['flowchart', 'mindmap', 'orgchart', 'sequence', 'uml-er', 'bpmn'] as const;

function z(): string {
  return 'a' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
}

function checkTree(root: unknown): void {
  const walk = (n: ITreeNodeSpec): void => {
    expect(typeof n.text).toBe('string');
    n.children?.forEach(walk);
  };
  walk(root as ITreeNodeSpec);
}

describe('6 类专业图模板', () => {
  for (const id of IDS) {
    it(id, () => {
      const widgets = buildTemplateWidgets(id, z);
      expect(widgets.length).toBeGreaterThan(0);
      const ids = new Set(widgets.map((w) => w.id));
      expect(ids.size).toBe(widgets.length);
      for (const w of widgets) {
        const schema = WIDGET_REGISTRY[w.type as keyof typeof WIDGET_REGISTRY]?.schema;
        expect(schema, w.type).toBeDefined();
        const parsed = schema.safeParse(w);
        expect(parsed.success, id + ':' + w.type + ':' + JSON.stringify(parsed.error?.issues)).toBe(
          true,
        );
        if (w.type === 'MIND_MAP' || w.type === 'ORG_CHART') {
          checkTree((w as unknown as { root: unknown }).root);
        }
        if (w.type !== 'LINE' && w.type !== 'MIND_MAP' && w.type !== 'ORG_CHART') {
          const rect = w as unknown as { x: number; y: number; width: number; height: number };
          expect(Number.isFinite(rect.x) && Number.isFinite(rect.y)).toBe(true);
          expect(rect.width).toBeGreaterThan(0);
          expect(rect.height).toBeGreaterThan(0);
        }
        if (w.type === 'LINE') {
          const line = w as unknown as IWidgetData & { startNodeId?: string; endNodeId?: string };
          if (line.startNodeId) expect(ids.has(line.startNodeId)).toBe(true);
          if (line.endNodeId) expect(ids.has(line.endNodeId)).toBe(true);
        }
      }
    });
  }

  it('sequence：激活条绑定生命线并居中，消息锚定轴端口', () => {
    const widgets = buildTemplateWidgets('sequence', z);
    const lifelines = widgets.filter((w) => w.type === 'LIFELINE') as unknown as Array<{
      id: string;
      x: number;
      width: number;
    }>;
    const byId = new Map(lifelines.map((l) => [l.id, l]));
    const activations = widgets.filter((w) => w.type === 'ACTIVATION') as unknown as Array<{
      lifelineId?: string;
      x: number;
    }>;
    expect(activations.length).toBe(2);
    for (const a of activations) {
      const line = byId.get(a.lifelineId ?? '');
      expect(line).toBeDefined();
      expect(a.x).toBeCloseTo(line!.x + line!.width / 2 - 7, 5);
    }
    const messages = widgets.filter((w) => w.type === 'LINE') as unknown as Array<{
      startNodeId?: string;
      endNodeId?: string;
      startPort?: number;
      endPort?: number;
      lineType: string;
    }>;
    expect(messages.length).toBe(4);
    for (const m of messages) {
      expect(byId.has(m.startNodeId ?? '')).toBe(true);
      expect(byId.has(m.endNodeId ?? '')).toBe(true);
      expect(m.startPort).toBeGreaterThanOrEqual(0);
      expect(m.startPort).toBeLessThanOrEqual(1);
      expect(m.endPort).toBeGreaterThanOrEqual(0);
      expect(m.endPort).toBeLessThanOrEqual(1);
      expect(m.lineType).toBe('STRAIGHT');
    }
  });

  it('uml-er：entity 单栏多行、class 双栏', () => {
    const widgets = buildTemplateWidgets('uml-er', z) as unknown as Array<{
      type: string;
      variant?: string;
      sections?: string[];
    }>;
    const entities = widgets.filter((w) => w.type === 'COMPARTMENT' && w.variant === 'entity');
    const classes = widgets.filter((w) => w.type === 'COMPARTMENT' && w.variant === 'class');
    expect(entities).toHaveLength(2);
    expect(classes).toHaveLength(1);
    for (const e of entities) {
      expect(e.sections).toHaveLength(1);
      expect(e.sections![0]).toContain('\n');
    }
    expect(classes[0]!.sections).toHaveLength(2);
  });

  it('bpmn：节点分布跨越双泳道', () => {
    const widgets = buildTemplateWidgets('bpmn', z) as unknown as Array<{
      id: string;
      type: string;
      parentId?: string;
      y: number;
      height: number;
    }>;
    const pool = widgets.find((w) => w.type === 'FRAME')!;
    const children = widgets.filter((w) => w.type !== 'FRAME' && w.type !== 'LINE');
    expect(children.every((w) => w.parentId === pool.id)).toBe(true);
    const centers = children.map((w) => w.y + w.height / 2);
    expect(centers.some((y) => y < 300)).toBe(true);
    expect(centers.some((y) => y > 300)).toBe(true);
    // SYMBOL 锚点位于图形区（高度扣除 26px 标签带）中心，须与同行 SHAPE 垂直中心严格对齐
    const bySym = (sym: string) =>
      widgets.find((w) => (w as unknown as { symbol?: string }).symbol === sym)!;
    const shapes = widgets.filter((w) => w.type === 'SHAPE');
    const glyphCenterY = (w: { y: number; height: number }) => w.y + (w.height - 26) / 2;
    expect(glyphCenterY(bySym('bpmn-start-event'))).toBe(shapes[0]!.y + shapes[0]!.height / 2);
    expect(glyphCenterY(bySym('bpmn-gateway-exclusive'))).toBe(
      shapes[1]!.y + shapes[1]!.height / 2,
    );
    expect(glyphCenterY(bySym('bpmn-end-event'))).toBe(shapes[1]!.y + shapes[1]!.height / 2);
  });

  it('bpmn：节点避开双列表头且经 BPMN 校验返回 0 告警', () => {
    const widgets = buildTemplateWidgets('bpmn', z) as unknown as Array<{
      type: string;
      x?: number;
    }>;
    const pool = widgets.find((w) => w.type === 'FRAME')!;
    const children = widgets.filter((w) => w.type !== 'FRAME' && w.type !== 'LINE');
    expect(children.every((w) => (w.x ?? 0) >= (pool.x ?? 0) + 176)).toBe(true);
    expect(validateBpmnDiagram(widgets as unknown as IBpmnWidgetSnapshot[])).toEqual([]);
  });

  it('构图与视觉契约：全模板无炭黑硬边框 #1f2937，非容器节点互不重叠', () => {
    for (const id of IDS) {
      const widgets = buildTemplateWidgets(id, z) as unknown as Array<{
        type: string;
        borderColor?: string;
        x?: number;
        y?: number;
        width?: number;
        height?: number;
      }>;
      for (const w of widgets) {
        expect(w.borderColor?.toLowerCase(), id).not.toBe('#1f2937');
      }
      const boxes = widgets.filter(
        (w) =>
          w.type === 'SHAPE' ||
          w.type === 'COMPARTMENT' ||
          w.type === 'SYMBOL' ||
          w.type === 'LIFELINE',
      );
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          const overlap =
            a.x! < b.x! + b.width! &&
            a.x! + a.width! > b.x! &&
            a.y! < b.y! + b.height! &&
            a.y! + a.height! > b.y!;
          expect(overlap, `${id}: box ${i} overlaps box ${j}`).toBe(false);
        }
      }
    }
  });
});
