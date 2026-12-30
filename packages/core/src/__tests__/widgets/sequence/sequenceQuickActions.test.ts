import { describe, expect, it, vi } from 'vitest';
import type { IRect } from '../../../common/geometry';
import {
  PARALLEL_LIFELINE_GAP,
  PARALLEL_LIFELINE_SHIFT,
  RETURN_MESSAGE_EXTEND,
  RETURN_MESSAGE_GAP,
  parallelLifelineRect,
  returnMessageLayout,
} from '../../../widgets/sequence/sequenceOps';
import { SequenceService } from '../../../widgets/sequence/sequenceService';
import { axisAnchorWithInset, axisPortFor } from '../../../widgets/line/anchor/lineAxisAnchor';
import { lifelineAxis, lifelineAxisOf } from '../../../widgets/sequence/lifelineGeometry';

/** 时序图快捷动作（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9 / §3.10）：
 *  并行生命线（等高同头零重叠）与返回消息（反向、+36px、轴底不足自动延长）。 */

describe('parallelLifelineRect（纯函数）', () => {
  it('默认右移 max(宽+60, 180)，y/宽/高与源一致', () => {
    const src: IRect = { x: 100, y: 50, width: 120, height: 520 };
    expect(parallelLifelineRect(src, [])).toEqual({
      x: 100 + Math.max(120 + PARALLEL_LIFELINE_GAP, PARALLEL_LIFELINE_SHIFT),
      y: 50,
      width: 120,
      height: 520,
    });
    expect(parallelLifelineRect({ ...src, width: 60 }, []).x).toBe(100 + PARALLEL_LIFELINE_SHIFT);
  });

  it('右侧已有同带生命线：顺延到其右缘 + 180，零重叠', () => {
    const src: IRect = { x: 100, y: 50, width: 120, height: 520 };
    const occupied: IRect = { x: 300, y: 100, width: 120, height: 300 };
    expect(parallelLifelineRect(src, [occupied]).x).toBe(300 + 120 + PARALLEL_LIFELINE_SHIFT);
  });

  it('纵带不重叠的生命线不影响落点', () => {
    const src: IRect = { x: 100, y: 50, width: 120, height: 200 };
    const far: IRect = { x: 300, y: 400, width: 120, height: 200 };
    expect(parallelLifelineRect(src, [far]).x).toBe(280);
  });
});

describe('returnMessageLayout（纯函数）', () => {
  it('空间充足：y0 + 36，不延长', () => {
    expect(returnMessageLayout(200, [500, 520])).toEqual({
      y: 200 + RETURN_MESSAGE_GAP,
      extend: false,
    });
  });

  it('轴底贴近：钳到轴底 -4 且标记延长', () => {
    const layout = returnMessageLayout(500, [505, 520]);
    expect(layout.y).toBe(501);
    expect(layout.extend).toBe(true);
  });

  it('剩余空间恰好 20px 不延长；不足 20 延长', () => {
    expect(returnMessageLayout(400, [456, 460])).toEqual({ y: 436, extend: false }); // 436-400=36
    expect(returnMessageLayout(400, [451, 460]).extend).toBe(false); // y=min(436,447)=436 → 36
    expect(returnMessageLayout(430, [440, 460]).extend).toBe(true); // y=436 → 6px
  });
});

// —— SequenceService 集成（桩：模型 JSON + 轴宿主 VM） ——

type Model = Record<string, unknown>;

function makeHarness(initial: Model[]) {
  const models = new Map<string, Model>();
  for (const m of initial) models.set(String(m.id), { ...m });
  const added: Model[] = [];
  let transactCount = 0;
  const engine = {
    add: vi.fn((data: Model) => {
      models.set(String(data.id), { ...data });
      added.push(data);
      return { id: String(data.id) };
    }),
    genInitialOrder: () => 'a9',
    transact: (fn: () => void) => {
      transactCount++;
      fn();
    },
    getModelById: (id: string) => {
      const data = models.get(id);
      if (!data) return undefined;
      return {
        toJSON: () => data,
        update: (patch: Model) => Object.assign(data, patch),
        updateRect: (patch: Model) => Object.assign(data, patch),
      };
    },
  };
  const rectOf = (d: Model): IRect => ({
    x: Number(d.x ?? 0),
    y: Number(d.y ?? 0),
    width: Number(d.width ?? 0),
    height: Number(d.height ?? 0),
  });
  const vmOf = (id: string) => {
    const d = models.get(id);
    if (!d) return undefined;
    return {
      id,
      type: String(d.type),
      onStateChanged$: { subscribe: () => ({ unsubscribe: () => {} }) },
      getBounds: () => rectOf(d),
      getAxisAnchor: (geom?: { rect: IRect }) =>
        lifelineAxis(geom ? geom.rect : rectOf(d), d.head as 'box' | 'actor' | undefined),
      getAnchorPoint: (
        join: 'top' | 'right' | 'bottom' | 'left',
        t: number,
        geom?: { rect: IRect },
      ) => {
        const axis = lifelineAxis(
          geom ? geom.rect : rectOf(d),
          d.head as 'box' | 'actor' | undefined,
        );
        return axis ? axisAnchorWithInset(axis, join, t, 0) : { x: rectOf(d).x, y: rectOf(d).y };
      },
    };
  };
  const vmEngine = {
    getVmById: (id: string) => vmOf(id),
    getAllVms: () => [...models.keys()].map((id) => ({ id, type: String(models.get(id)?.type) })),
  };
  const stopCapturing = vi.fn();
  const setSelected = vi.fn();
  const reattach = vi.fn();
  const enterLabelEdit = vi.fn(() => true);
  const viewport = {
    registerGlobalEventListener: vi.fn(),
    cursorMode$: { value: 'sequence' },
    editable$: { value: true },
  };
  const svc = new SequenceService(
    viewport as never,
    vmEngine as never,
    { handlers: {}, enterLabelEdit } as never,
    { drawHandlers: {}, registerDrawPolicy: () => ({ dispose: () => {} }), reattach } as never,
    {
      engine: engine as never,
      history: { stopCapturing } as never,
      selector: { setSelected } as never,
    },
  );
  return {
    svc,
    models,
    added,
    engine,
    stopCapturing,
    setSelected,
    reattach,
    enterLabelEdit,
    transactCount: () => transactCount,
  };
}

const lifeline = (
  id: string,
  x: number,
  y = 100,
  width = 120,
  height = 520,
  head = 'box',
): Model => ({
  id,
  type: 'LIFELINE',
  zOrder: 'a0',
  label: id,
  head,
  x,
  y,
  width,
  height,
});

describe('SequenceService.addParallelLifeline', () => {
  it('等高同头、零重叠、单事务收口、选中并进标签编辑', async () => {
    const h = makeHarness([lifeline('L1', 100, 100, 120, 520, 'actor'), lifeline('L2', 300)]);
    h.svc.addParallelLifeline('L1');
    expect(h.added).toHaveLength(1);
    expect(h.added[0]).toMatchObject({
      type: 'LIFELINE',
      label: 'Participant',
      head: 'actor',
      x: 600, // 300 + 120 + 180
      y: 100,
      width: 120,
      height: 520,
    });
    expect(h.transactCount()).toBe(1);
    expect(h.stopCapturing).toHaveBeenCalledTimes(1);
    expect(h.setSelected).toHaveBeenCalledWith([h.added[0]!.id]);
    // 标签编辑推迟到下一帧（手势 up 之后再开）
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.enterLabelEdit).toHaveBeenCalledWith(h.added[0]!.id, undefined, {
      selectAll: true,
    });
  });

  it('锁定源 / 非生命线 → 零写', () => {
    const h = makeHarness([{ ...lifeline('L1', 100), locked: true }, lifeline('S1', 500)]);
    h.models.set('S1', { id: 'S1', type: 'SHAPE', x: 500, y: 100, width: 100, height: 100 });
    h.svc.addParallelLifeline('L1');
    h.svc.addParallelLifeline('S1');
    expect(h.added).toEqual([]);
    expect(h.transactCount()).toBe(0);
  });
});

describe('SequenceService.createReturnMessage', () => {
  const message = (over: Model = {}): Model => ({
    id: 'M1',
    type: 'LINE',
    zOrder: 'a5',
    points: [
      [215, 300],
      [405, 300],
    ],
    startNodeId: 'L1',
    endNodeId: 'L2',
    startJoin: 'right',
    endJoin: 'left',
    startPort: 0.3388,
    endPort: 0.3388,
    lineType: 'STRAIGHT',
    pinned: false,
    dashed: false,
    startArrow: 'none',
    endArrow: 'arrow',
    color: '#4b5563',
    strokeWidth: 2,
    ...over,
  });

  it('生成反向虚线消息：+36px、端口 4 位、激活条让位点、单事务收口', () => {
    const h = makeHarness([lifeline('L1', 100), lifeline('L2', 400), message()]);
    h.svc.createReturnMessage('M1');
    expect(h.added).toHaveLength(1);
    const created = h.added[0]!;
    expect(created).toMatchObject({
      type: 'LINE',
      startNodeId: 'L2',
      endNodeId: 'L1',
      lineType: 'STRAIGHT',
      dashed: true,
      startArrow: 'none',
      endArrow: 'arrow',
      textSide: 'above',
      color: '#4b5563',
      strokeWidth: 2,
    });
    const axisL1 = lifelineAxisOf({ x: 100, y: 100, width: 120, height: 520 }, 'box');
    const axisL2 = lifelineAxisOf({ x: 400, y: 100, width: 120, height: 520 }, 'box');
    const y = 300 + RETURN_MESSAGE_GAP;
    expect(created.startPort).toBe(axisPortFor(axisL2, y));
    expect(created.endPort).toBe(axisPortFor(axisL1, y));
    expect(String(created.startPort)).toMatch(/^\d+(\.\d{1,4})?$/);
    const pts = created.points as Array<[number, number]>;
    const p0 = axisAnchorWithInset(axisL2, 'left', axisPortFor(axisL2, y), 0);
    const p1 = axisAnchorWithInset(axisL1, 'right', axisPortFor(axisL1, y), 0);
    expect(pts[0]![1]).toBeCloseTo(p0.y, 2);
    expect(pts[1]![1]).toBeCloseTo(p1.y, 2);
    expect(pts[0]![1]).toBe(pts[1]![1]);
    expect(h.transactCount()).toBe(1);
    expect(h.stopCapturing).toHaveBeenCalledTimes(1);
    expect(h.setSelected).toHaveBeenCalledWith([created.id]);
  });

  it('轴底不足：延长端点生命线 +48、重写既有消息端口保住高度', () => {
    const h = makeHarness([
      lifeline('L1', 100, 100, 120, 340),
      lifeline('L2', 400, 100, 120, 340),
      message({
        points: [
          [215, 430],
          [405, 430],
        ],
        startPort: 0.9671,
        endPort: 0.9671,
      }),
    ]);
    h.svc.createReturnMessage('M1');
    expect(h.models.get('L1')!.height).toBe(340 + RETURN_MESSAGE_EXTEND);
    expect(h.models.get('L2')!.height).toBe(340 + RETURN_MESSAGE_EXTEND);
    const axisL1New = lifelineAxisOf({ x: 100, y: 100, width: 120, height: 388 }, 'box');
    // 原消息高度 430 不漂移：端口按新轴重写
    expect(h.models.get('M1')!.startPort).toBe(axisPortFor(axisL1New, 430));
    expect(h.reattach).toHaveBeenCalled();
    const created = h.added[0]!;
    const pts = created.points as Array<[number, number]>;
    expect(pts[0]![1]).toBe(430 + RETURN_MESSAGE_GAP);
  });

  it('非水平消息 / 已是虚线返回 / 锁定 → 零写', () => {
    const elbow = makeHarness([
      lifeline('L1', 100),
      lifeline('L2', 400),
      message({ lineType: 'ELBOWED' }),
    ]);
    elbow.svc.createReturnMessage('M1');
    expect(elbow.added).toEqual([]);
    const dashed = makeHarness([
      lifeline('L1', 100),
      lifeline('L2', 400),
      message({ dashed: true }),
    ]);
    dashed.svc.createReturnMessage('M1');
    expect(dashed.added).toEqual([]);
    const locked = makeHarness([
      lifeline('L1', 100),
      lifeline('L2', 400),
      message({ locked: true }),
    ]);
    locked.svc.createReturnMessage('M1');
    expect(locked.added).toEqual([]);
  });
});
