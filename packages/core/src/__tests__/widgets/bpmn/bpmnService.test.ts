// @vitest-environment jsdom
import { BehaviorSubject, Subject } from 'rxjs';
import { Point } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { BpmnService } from '../../../widgets/bpmn/bpmnService';
import {
  BPMN_DRAW_POLICIES,
  BPMN_EVENT_GATEWAY_KINDS,
  BPMN_FLOW_KINDS,
  BPMN_POOL_LANES_PRESET,
  BPMN_POOL_PRESET,
  BPMN_TASK_KINDS,
} from '../../../widgets/bpmn/bpmnOptions';
import { BoardCommands } from '../../../board/api/boardCommands';
import type { IBoardCommandHost } from '../../../board/api/boardHost';
import type { IPointerEventInfo } from '../../../types';

const evt = (x = 10, y = 20): IPointerEventInfo =>
  ({
    world: new Point(x, y),
    screen: new Point(x, y),
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    raw: { x, y },
  }) as never;

function makeHarness(seed: Record<string, Record<string, unknown>> = {}) {
  const createdSymbols: Array<{ rect: unknown; symbol: string; preset: unknown }> = [];
  const added: Array<Record<string, unknown>> = [];
  const models = new Map<string, Record<string, unknown>>(Object.entries(seed));
  const symbolService = {
    createSymbol: vi.fn((rect: unknown, symbol: string, preset: unknown) => {
      createdSymbols.push({ rect, symbol, preset });
      return 'sym-id';
    }),
  };
  const engine = {
    add: vi.fn((w: Record<string, unknown>) => {
      added.push(w);
      models.set(String(w.id), w);
      return { id: String(w.id) };
    }),
    genInitialOrder: () => 'a0',
    getModelById: (id: string) => (models.has(id) ? { toJSON: () => models.get(id) } : undefined),
  };
  const vmEngine = {
    getAllVms: () => [...models.keys()].map((id) => ({ id, type: models.get(id)?.type ?? '' })),
  };
  const frameHandlers = { onPointerDown: vi.fn() };
  let activePreset: (() => Record<string, unknown>) | null = null;
  const frame = {
    handlers: frameHandlers,
    get activeCreatePreset() {
      return activePreset;
    },
    claimCreatePreset(preset: () => Record<string, unknown>) {
      activePreset = preset;
      return {
        dispose: () => {
          if (activePreset === preset) activePreset = null;
        },
      };
    },
  };
  const lineHandlers = { onPointerDown: vi.fn() };
  const prevProbe = vi.fn(() => ({ style: { lineType: 'STRAIGHT' } }));
  const policies: Array<() => unknown> = [prevProbe];
  const line = {
    drawHandlers: lineHandlers,
    registerDrawPolicy(provider: () => unknown) {
      policies.push(provider);
      return {
        dispose: () => {
          const i = policies.lastIndexOf(provider);
          if (i !== -1) policies.splice(i, 1);
        },
      };
    },
    resolveDrawPolicy() {
      for (let i = policies.length - 1; i >= 0; i--) {
        const res = policies[i]!();
        if (res !== undefined) return res;
      }
      return undefined;
    },
  };
  const viewport = {
    cursorMode$: new BehaviorSubject('bpmn'),
    vpScale$: new BehaviorSubject(1),
    setCursorMode: vi.fn(),
    registerGlobalEventListener: vi.fn(),
  };
  const history = { stopCapturing: vi.fn() };
  const selector = { setSelected: vi.fn() };
  const widgetsChanged$ = new Subject<void>();
  const svc = new BpmnService(
    {
      viewport: viewport as never,
      engine: engine as never,
      vmEngine: vmEngine as never,
      history: history as never,
      selector: selector as never,
    },
    {
      symbolService: symbolService as never,
      frame: frame as never,
      line: line as never,
      widgetsChanged$,
    },
  );
  return {
    svc,
    viewport,
    frame,
    frameHandlers,
    line,
    lineHandlers,
    prevProbe,
    symbolService,
    createdSymbols,
    engine,
    added,
    models,
    selector,
    history,
    widgetsChanged$,
  };
}

describe('BpmnService（docs/04-widgets-and-diagrams/bpmn.md）', () => {
  it("initialize 只注册 'bpmn' 一次；kind 记忆与同值忽略", () => {
    const h = makeHarness();
    h.svc.initialize();
    expect(h.viewport.registerGlobalEventListener).toHaveBeenCalledTimes(1);
    expect(h.viewport.registerGlobalEventListener).toHaveBeenCalledWith('bpmn', h.svc.handlers);

    const emissions: string[] = [];
    h.svc.kind$.subscribe((k) => emissions.push(k));
    expect(h.svc.currentKind).toBe('start-event');
    h.svc.setKind('user-task');
    h.svc.setKind('user-task');
    h.svc.setKind('not-a-kind');
    expect(h.svc.currentKind).toBe('user-task');
    expect(emissions[emissions.length - 1]).toBe('user-task');
  });

  it('15 种 kind 转发：6 符号 + 4 SHAPE + 2 FRAME + 3 LINE', () => {
    const h = makeHarness();
    for (const kind of BPMN_EVENT_GATEWAY_KINDS) {
      h.svc.setKind(kind);
      h.svc.handlers.onPointerDown?.(evt());
      h.svc.handlers.onPointerUp?.(evt());
    }
    expect(h.createdSymbols).toHaveLength(6);
    expect(h.createdSymbols.map((x) => x.symbol)).toEqual([
      'bpmn-start-event',
      'bpmn-intermediate-event',
      'bpmn-end-event',
      'bpmn-gateway-exclusive',
      'bpmn-gateway-parallel',
      'bpmn-gateway-inclusive',
    ]);
    expect(h.createdSymbols[0]!.preset).toEqual({ color: '#16a34a' });

    for (const kind of BPMN_TASK_KINDS) {
      h.svc.setKind(kind);
      h.svc.handlers.onPointerDown?.(evt());
      h.svc.handlers.onPointerUp?.(evt());
    }
    expect(h.added).toHaveLength(4);
    expect(h.added.map((x) => x.badge)).toEqual([
      undefined,
      'bpmn-user',
      'bpmn-service',
      'bpmn-subprocess',
    ]);
    expect(h.added[0]).toMatchObject({ shapeType: 'round-rect', borderColor: '#1f2937' });

    for (const kind of ['pool', 'pool-lanes'] as const) {
      h.svc.setKind(kind);
      h.svc.handlers.onPointerDown?.(evt());
      expect(h.frameHandlers.onPointerDown).toHaveBeenCalled();
      expect(h.frame.activeCreatePreset).toBe(
        kind === 'pool' ? BPMN_POOL_PRESET : BPMN_POOL_LANES_PRESET,
      );
    }

    for (const kind of BPMN_FLOW_KINDS) {
      h.svc.setKind(kind);
      h.svc.handlers.onPointerDown?.(evt());
      expect(h.lineHandlers.onPointerDown).toHaveBeenCalled();
      expect(h.line.resolveDrawPolicy()).toBe(BPMN_DRAW_POLICIES[kind] as never);
    }
  });

  it('池预设按引用归属：外部预设不误杀，自己的切换/离开/dispose 清掉', () => {
    const h = makeHarness();
    const external = vi.fn(() => ({ title: 'seq-fragment' }));
    h.frame.claimCreatePreset(external as never);
    h.svc.setKind('task');
    expect(h.frame.activeCreatePreset).toBe(external);
    h.svc.setKind('pool');
    expect(h.frame.activeCreatePreset).toBe(BPMN_POOL_PRESET);
    h.svc.setKind('start-event');
    expect(h.frame.activeCreatePreset).toBeNull();
    h.frame.claimCreatePreset(external as never);
    h.svc.setKind('pool-lanes');
    expect(h.frame.activeCreatePreset).toBe(BPMN_POOL_LANES_PRESET);
    h.svc.dispose();
    expect(h.frame.activeCreatePreset).toBeNull();
  });

  it('drawPolicy 栈：bpmn 流返回策略，非 bpmn 模式回落上一层，dispose 精确出栈', () => {
    const h = makeHarness();
    h.svc.setKind('msg-flow');
    expect(h.line.resolveDrawPolicy()).toBe(BPMN_DRAW_POLICIES['msg-flow']);
    h.viewport.cursorMode$.next('cursor');
    expect(h.line.resolveDrawPolicy()).toStrictEqual(h.prevProbe());
    h.svc.dispose();
    h.viewport.cursorMode$.next('bpmn');
    expect(h.line.resolveDrawPolicy()).toStrictEqual(h.prevProbe());
  });

  it('runValidation / focus / clear 与 widgetsChanged / 离开模式', () => {
    const h = makeHarness({
      p1: { id: 'p1', type: 'FRAME' },
      p2: { id: 'p2', type: 'FRAME' },
      a: { id: 'a', type: 'SHAPE', badge: 'bpmn-user', parentId: 'p1' },
      b: { id: 'b', type: 'SHAPE', badge: 'bpmn-service', parentId: 'p2' },
      s: { id: 's', type: 'SYMBOL', symbol: 'bpmn-start-event' },
      e: { id: 'e', type: 'SYMBOL', symbol: 'bpmn-end-event' },
      g: { id: 'g', type: 'SYMBOL', symbol: 'bpmn-gateway-exclusive' },
      l: {
        id: 'l',
        type: 'LINE',
        startNodeId: 'a',
        endNodeId: 'b',
        endArrow: 'solid',
        dashed: false,
      },
    });
    h.svc.initialize();
    h.svc.runValidation();
    const payload = JSON.parse(h.svc.validation$.value) as {
      issues: Array<{ rule: string; widgetIds: string[] }>;
      checkedAt: number;
    };
    expect(payload.checkedAt).toEqual(expect.any(Number));
    expect(payload.issues.map((i) => i.rule)).toEqual([
      'sequence-flow-cross-pool',
      'gateway-branch-count',
    ]);
    h.svc.focusValidationIssue(0);
    expect(h.selector.setSelected).toHaveBeenCalledWith(['l']);
    h.widgetsChanged$.next();
    expect(h.svc.validation$.value).toBe('');
    h.svc.runValidation();
    h.viewport.cursorMode$.next('cursor');
    expect(h.svc.validation$.value).toBe('');
  });

  it('focusValidationIssue 过滤已删除 id；全删不选中', () => {
    const h = makeHarness({
      p1: { id: 'p1', type: 'FRAME' },
      p2: { id: 'p2', type: 'FRAME' },
      a: { id: 'a', type: 'SHAPE', badge: 'bpmn-user', parentId: 'p1' },
      b: { id: 'b', type: 'SHAPE', badge: 'bpmn-service', parentId: 'p2' },
      s: { id: 's', type: 'SYMBOL', symbol: 'bpmn-start-event' },
      e: { id: 'e', type: 'SYMBOL', symbol: 'bpmn-end-event' },
      l: { id: 'l', type: 'LINE', startNodeId: 'a', endNodeId: 'b', endArrow: 'solid' },
    });
    h.svc.initialize();
    h.svc.runValidation();
    h.models.delete('l');
    h.svc.focusValidationIssue(0);
    expect(h.selector.setSelected).not.toHaveBeenCalled();
    h.models.set('l', { id: 'l', type: 'LINE' });
    h.svc.focusValidationIssue(0);
    expect(h.selector.setSelected).toHaveBeenCalledWith(['l']);
  });

  it('BoardCommands：kind / action / focus 分流到 BpmnService', () => {
    const setKind = vi.fn();
    const runValidation = vi.fn();
    const clearValidation = vi.fn();
    const focusValidationIssue = vi.fn();
    const host = {
      bpmn: { setKind, runValidation, clearValidation, focusValidationIssue },
    } as unknown as IBoardCommandHost;
    const cmd = new BoardCommands(host);
    cmd.setDefaultToolOption('bpmn', 'kind', 'user-task');
    cmd.setDefaultToolOption('bpmn', 'action', 'validate');
    cmd.setDefaultToolOption('bpmn', 'action', 'clear-validation');
    cmd.setDefaultToolOption('bpmn', 'focus', '2');
    expect(setKind).toHaveBeenCalledWith('user-task');
    expect(runValidation).toHaveBeenCalledTimes(1);
    expect(clearValidation).toHaveBeenCalledTimes(1);
    expect(focusValidationIssue).toHaveBeenCalledWith(2);
  });
});
