import { describe, expect, it } from 'vitest';
import { buildTemplateWidgets } from '../../board/templates';
import { WIDGET_REGISTRY, type IWidgetData } from '../../types';
import type { ITreeNodeSpec } from '../../types/tree';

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
});
