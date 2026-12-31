import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IWidgetData } from '../../types';
import { MermaidError } from '../../mermaid/mermaidError';
import type { IBoardMermaidHost } from '../../board/api/boardHost';
import { exportMermaid, importMermaid, previewMermaid } from '../../board/api/boardMermaid';
import { BoardSDK } from '../../board/boardSdk';

function createStubHost(opts: { editable?: boolean; existing?: IWidgetData[] } = {}) {
  const store = new Map<string, IWidgetData>();
  for (const w of opts.existing ?? []) store.set(w.id, w);

  let zCount = 0;
  let transactCount = 0;
  const editable$ = new BehaviorSubject(opts.editable ?? true);
  const selected$ = new BehaviorSubject<string[]>([]);
  const zoomToFit = vi.fn();
  const panToWorld = vi.fn();
  const stopCapturing = vi.fn();
  const refreshLine = vi.fn();

  const host = {
    engine: {
      genInitialOrder: () => `a${String(++zCount).padStart(4, '0')}`,
      transact: <T>(fn: () => T) => {
        transactCount++;
        return fn();
      },
      add: (data: IWidgetData) => {
        store.set(data.id, data);
        return { toJSON: () => data };
      },
      getModelById: (id: string) => {
        const w = store.get(id);
        return w ? { toJSON: () => w } : undefined;
      },
      yWidgets: {
        toArray: () =>
          Array.from(store.values()).map((w) => ({
            get: (k: string) => (k === 'id' ? w.id : undefined),
          })),
      },
    },
    vmEngine: {
      getAllVms: () => Array.from(store.keys()).map((id) => ({ id })),
    },
    viewport: {
      editable$,
      zoomToFit,
      panToWorld,
    },
    selector: {
      selected$,
      setSelected: (ids: string[]) => selected$.next(ids),
    },
    history: {
      stopCapturing,
    },
    editingService: {
      exitActive: vi.fn(),
    },
    lineService: {
      refreshLine,
    },
    duplicate: {
      reset: vi.fn(),
    },
  } as unknown as IBoardMermaidHost;

  return {
    host,
    store,
    editable$,
    selected$,
    zoomToFit,
    panToWorld,
    stopCapturing,
    refreshLine,
    getTransactCount: () => transactCount,
  };
}

describe('board/api/boardMermaid', () => {
  it('imports flowchart in a single transaction, selects created widgets, and zooms to fit on empty canvas', async () => {
    const stub = createStubHost();
    const res = await importMermaid(stub.host, 'flowchart TD\n  A([开始]) --> B[处理]');

    expect(res.diagramType).toBe('flowchart');
    expect(res.nodeCount).toBe(2);
    expect(res.edgeCount).toBe(1);
    expect(res.createdIds).toHaveLength(3);
    expect(stub.getTransactCount()).toBe(2);
    expect(stub.store.size).toBe(3);
    expect(stub.selected$.value).toEqual(res.createdIds);
    expect(stub.zoomToFit).toHaveBeenCalledTimes(1);
    expect(stub.refreshLine).toHaveBeenCalledTimes(1);
    expect(stub.stopCapturing).toHaveBeenCalledTimes(2);
  });

  it('places imported diagram to the right of existing widgets without overlapping', async () => {
    const existing = {
      id: 'old-1',
      type: 'SHAPE',
      zOrder: 'a0',
      shapeType: 'rect',
      x: 100,
      y: 200,
      width: 300,
      height: 120,
      text: '已有',
      color: '#ffffff',
      borderStyle: 'solid',
    } as IWidgetData;

    const stub = createStubHost({ existing: [existing] });
    const res = await importMermaid(stub.host, 'flowchart LR\n  X[新节点]');

    const created = stub.store.get(res.createdIds[0]!)!;
    expect(created.x).toBeGreaterThanOrEqual(100 + 300 + 120);
    expect(stub.panToWorld).toHaveBeenCalledTimes(1);
    expect(stub.zoomToFit).not.toHaveBeenCalled();
  });

  it('blocks import in readonly mode with MERMAID_READONLY and still allows export', async () => {
    const existing = {
      id: 'old-1',
      type: 'SHAPE',
      zOrder: 'a0',
      shapeType: 'round-rect',
      x: 0,
      y: 0,
      width: 120,
      height: 60,
      text: '只读节点',
      color: '#e8f0fb',
      borderStyle: 'solid',
    } as IWidgetData;

    const stub = createStubHost({ editable: false, existing: [existing] });

    await expect(importMermaid(stub.host, 'flowchart TD\n  A --> B')).rejects.toMatchObject({
      code: 'MERMAID_READONLY',
    });

    const exported = await exportMermaid(stub.host, { scope: 'all' });
    expect(exported.diagramType).toBe('flowchart');
    expect(exported.code).toContain('只读节点');
  });

  it('previews source without writing to engine', async () => {
    const preview = await previewMermaid('sequenceDiagram\n  A->>B: ping');
    expect(preview).toEqual({
      diagramType: 'sequence',
      nodeCount: 2,
      edgeCount: 1,
      warnings: [],
    });
  });

  it('rechecks disposal after lazy import and aborts before writing', async () => {
    const stub = createStubHost();
    let disposed = false;
    const pending = importMermaid(stub.host, 'flowchart TD\n  A', {}, () => disposed);
    disposed = true;
    await expect(pending).rejects.toBeInstanceOf(MermaidError);
    await expect(pending).rejects.toMatchObject({ code: 'MERMAID_NOT_READY' });
    expect(stub.store.size).toBe(0);
  });

  it('BoardSDK 未初始化时 Mermaid 门面统一抛 MERMAID_NOT_READY', async () => {
    const sdk = new BoardSDK();
    await expect(sdk.previewMermaid('flowchart TD\n  A')).rejects.toMatchObject({
      code: 'MERMAID_NOT_READY',
    });
    await expect(sdk.importMermaid('flowchart TD\n  A')).rejects.toMatchObject({
      code: 'MERMAID_NOT_READY',
    });
    await expect(sdk.exportMermaid()).rejects.toMatchObject({ code: 'MERMAID_NOT_READY' });
  });
});
