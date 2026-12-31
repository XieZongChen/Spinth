// @vitest-environment jsdom
import { BehaviorSubject, skip } from 'rxjs';
import { Point } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { UmlService } from '../../../widgets/uml/umlService';
import { UML_PACKAGE_PRESET } from '../../../widgets/uml/umlOptions';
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

function makeHarness() {
  const frameHandlers = { onPointerDown: vi.fn() };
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
  const createCompartment = vi.fn(() => 'new-cpt');
  const compartment = { createCompartment };
  const viewport = {
    cursorMode$: new BehaviorSubject('uml'),
    registerGlobalEventListener: vi.fn(),
  };
  const history = { stopCapturing: vi.fn() };
  const selector = { setSelected: vi.fn() };
  const svc = new UmlService(
    {
      viewport: viewport as never,
      engine: {} as never,
      history: history as never,
      selector: selector as never,
    },
    {
      compartment: compartment as never,
      frame: frame as never,
      line: line as never,
    },
  );
  return {
    svc,
    viewport,
    frame,
    line,
    frameHandlers,
    lineHandlers,
    prevProbe,
    createCompartment,
    history,
  };
}

describe('UmlService（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it("initialize 只注册 'uml' 一次，注册对象就是 handlers", () => {
    const h = makeHarness();
    h.svc.initialize();
    expect(h.viewport.registerGlobalEventListener).toHaveBeenCalledTimes(1);
    expect(h.viewport.registerGlobalEventListener).toHaveBeenCalledWith('uml', h.svc.handlers);
  });

  it('kind 记忆：合法值切换并发射；同值 / 未知值忽略', () => {
    const h = makeHarness();
    const emissions: string[] = [];
    h.svc.kind$.pipe(skip(1)).subscribe((k) => emissions.push(k));
    expect(h.svc.currentKind).toBe('class');
    h.svc.setKind('message');
    h.svc.setKind('class');
    expect(h.svc.currentKind).toBe('class');
    h.svc.setKind('inherit');
    expect(h.svc.currentKind).toBe('inherit');
    expect(emissions).toEqual(['inherit']);
  });

  it('package → FRAME handlers + 预设；class/interface/entity → COMPARTMENT 创建', () => {
    const h = makeHarness();
    h.svc.setKind('package');
    h.svc.handlers.onPointerDown?.(evt());
    expect(h.frameHandlers.onPointerDown).toHaveBeenCalled();
    expect(h.frame.activeCreatePreset).not.toBeNull();
    expect(h.frame.activeCreatePreset?.()).toEqual(UML_PACKAGE_PRESET());

    h.svc.setKind('class');
    expect(h.frame.activeCreatePreset).toBeNull();
    h.svc.handlers.onPointerDown?.(evt());
    h.svc.handlers.onPointerUp?.(evt());
    expect(h.createCompartment).toHaveBeenLastCalledWith(expect.any(Object), {
      variant: 'class',
      header: 'Class',
    });

    h.svc.setKind('interface');
    h.svc.handlers.onPointerDown?.(evt());
    h.svc.handlers.onPointerUp?.(evt());
    expect(h.createCompartment).toHaveBeenLastCalledWith(expect.any(Object), {
      variant: 'class',
      header: 'Interface',
      stereotype: 'interface',
    });

    h.svc.setKind('entity');
    h.svc.handlers.onPointerDown?.(evt());
    h.svc.handlers.onPointerUp?.(evt());
    expect(h.createCompartment).toHaveBeenLastCalledWith(expect.any(Object), {
      variant: 'entity',
      header: 'Entity',
      sections: [''],
    });
  });

  it('关系 → LINE handlers；only uml mode returns presetOnly policy', () => {
    const h = makeHarness();
    h.svc.setKind('inherit');
    h.svc.handlers.onPointerDown?.(evt());
    expect(h.lineHandlers.onPointerDown).toHaveBeenCalled();
    expect(h.line.resolveDrawPolicy()).toMatchObject({
      presetOnly: true,
      style: { endArrow: 'hollow-triangle', dashed: false },
    });
    h.viewport.cursorMode$.next('line');
    expect(h.line.resolveDrawPolicy()).toEqual({ style: { lineType: 'STRAIGHT' } });
  });

  it('命令通道：setDefaultToolOption(uml, kind) → UmlService.setKind', () => {
    const setKind = vi.fn();
    const ctx = { uml: { setKind } } as unknown as IBoardCommandHost;
    new BoardCommands(ctx).setDefaultToolOption('uml', 'kind', 'entity');
    expect(setKind).toHaveBeenCalledWith('entity');
  });

  it('离开 uml 只清自己写入的 package 预设', () => {
    const h = makeHarness();
    h.svc.setKind('package');
    h.svc.initialize();
    h.viewport.cursorMode$.next('cursor');
    expect(h.frame.activeCreatePreset).toBeNull();
    h.svc.dispose();
    expect(h.line.resolveDrawPolicy()).toEqual({ style: { lineType: 'STRAIGHT' } });
  });

  it('外部 FRAME 预设不被切种类 / 离开模式 / dispose 误清', () => {
    const h = makeHarness();
    const external = (): Record<string, unknown> => ({ title: 'alt', fill: 'none' });
    h.frame.claimCreatePreset(external);
    h.svc.setKind('class');
    expect(h.frame.activeCreatePreset).toBe(external);
    h.svc.initialize();
    h.viewport.cursorMode$.next('sequence');
    expect(h.frame.activeCreatePreset).toBe(external);
    h.svc.dispose();
    expect(h.frame.activeCreatePreset).toBe(external);
  });
});
