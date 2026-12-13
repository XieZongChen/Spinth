import { describe, expect, it } from 'vitest';
import type { FrameData } from '../../../types';
import type { IRect } from '../../../common/geometry';
import {
  FRAME_LANE_BUTTON_GAP,
  FRAME_LANE_BUTTON_SIZE,
  FRAME_MAX_LANES,
  FRAME_MIN_LANE_SPAN,
  FRAME_SIBLING_GAP,
  appendLanePatch,
  contentRectOf,
  dragLaneDivider,
  equalizePatch,
  expandFrameToFit,
  frameLaneOverlayLayout,
  hitLaneOverlay,
  laneSpansOf,
  nextLaneSpan,
  ratiosFromSpans,
  resizeLaneCountPatch,
  siblingFrameAddPayload,
  siblingFrameData,
  siblingFrameRect,
} from '../../../widgets/frame/frameLaneOps';

/** 泳道纯逻辑（docs/04-widgets-and-diagrams/containers-and-frames.md、docs/04-widgets-and-diagrams/bpmn.md）：
 *  无损增删、比例归一、分隔线拖拽、自动扩容与浮层几何 */

type FrameState = FrameData & IRect;

const frame = (over: Partial<FrameState> = {}): FrameState => ({
  id: 'f1',
  type: 'FRAME',
  zOrder: 'a0',
  title: '池',
  color: '#ffffff',
  borderStyle: 'solid',
  x: 0,
  y: 0,
  width: 320,
  height: 220,
  ...over,
});

describe('laneSpansOf / nextLaneSpan', () => {
  it('双态跨度：无比例等分、比例按权重', () => {
    expect(laneSpansOf(frame({ headerSide: 'left' }))).toEqual([220]);
    expect(laneSpansOf(frame({ headerSide: 'left', lanes: ['A', 'B'] }))).toEqual([110, 110]);
    expect(laneSpansOf(frame({ headerSide: 'top', lanes: ['A', 'B'] }))).toEqual([160, 160]);
    expect(
      laneSpansOf(frame({ headerSide: 'top', lanes: ['A', 'B'], laneRatios: [1, 3] })),
    ).toEqual([80, 240]);
    expect(
      laneSpansOf(
        frame({ headerSide: 'left', height: 300, lanes: ['A', 'B'], laneRatios: [2, 1] }),
      ),
    ).toEqual([200, 100]);
  });

  it('新道跨度：无泳道 left=max(120, 高/2) / top=220；已有道取最后一道（下限 120）', () => {
    expect(nextLaneSpan(frame({ headerSide: 'left' }))).toBe(120); // max(120, 110)
    expect(nextLaneSpan(frame({ headerSide: 'left', height: 400 }))).toBe(200);
    expect(nextLaneSpan(frame({ headerSide: 'top' }))).toBe(220);
    expect(nextLaneSpan(frame({ headerSide: 'left', lanes: ['A', 'B'] }))).toBe(120);
    expect(
      nextLaneSpan(
        frame({ headerSide: 'left', height: 300, lanes: ['A', 'B'], laneRatios: [2, 1] }),
      ),
    ).toBe(120); // 最后一道 100 → 下限 120
    expect(nextLaneSpan(frame({ headerSide: 'top', width: 500, lanes: ['A', 'B'] }))).toBe(250);
  });
});

describe('appendLanePatch（无损追加）', () => {
  it('单容器 → 双泳道：原容器区为第 1 道，容器沿生长轴 +新跨度', () => {
    expect(appendLanePatch(frame({ headerSide: 'left' }))).toEqual({
      lanes: ['泳道 1', '泳道 2'],
      laneRatios: [220, 120],
      height: 340,
    });
    expect(appendLanePatch(frame({ headerSide: 'top' }))).toEqual({
      lanes: ['泳道 1', '泳道 2'],
      laneRatios: [320, 220],
      width: 540,
    });
  });

  it('已有 k 道 → k+1：既有各道像素跨度逐值保留、容器只增新 span', () => {
    const two = frame({ headerSide: 'left', lanes: ['销售', '财务'] });
    const patch = appendLanePatch(two)!;
    expect(patch.lanes).toEqual(['销售', '财务', '泳道 3']);
    expect(patch.laneRatios).toEqual([110, 110, 120]);
    expect(patch.height).toBe(340);
    const three = frame({
      headerSide: 'left',
      height: 400,
      lanes: ['A', 'B', 'C'],
      laneRatios: [2, 1, 1],
    });
    const grown = appendLanePatch(three)!;
    expect(grown.laneRatios).toEqual([200, 100, 100, 120]);
    expect(grown.height).toBe(520);
    // 无损：既有三道跨度不变（前 3 项逐一相等）
    expect(laneSpansOf(three)).toEqual([200, 100, 100]);
    expect((grown.laneRatios as number[]).slice(0, 3)).toEqual([200, 100, 100]);
  });

  it('到达 8 道 / 结构异常 → null', () => {
    const eight = frame({
      headerSide: 'left',
      lanes: Array.from({ length: FRAME_MAX_LANES }, (_, i) => `泳道 ${i + 1}`),
    });
    expect(appendLanePatch(eight)).toBeNull();
  });
});

describe('resizeLaneCountPatch（数字切换无损失衡）', () => {
  it('增长：与逐道 append 等价（保留旧名 + 无损撑大）', () => {
    const grown = resizeLaneCountPatch(frame({ headerSide: 'left' }), 2)!;
    expect(grown).toEqual({ lanes: ['泳道 1', '泳道 2'], laneRatios: [220, 120], height: 340 });
    const four = resizeLaneCountPatch(frame({ headerSide: 'left', lanes: ['销售', '财务'] }), 4)!;
    expect(four.lanes).toEqual(['销售', '财务', '泳道 3', '泳道 4']);
    expect(four.laneRatios).toEqual([110, 110, 120, 120]);
    expect(four.height).toBe(460);
  });

  it('同值 null / 缩减截断并清比例 / ≤1 清空', () => {
    expect(resizeLaneCountPatch(frame({ headerSide: 'left', lanes: ['A', 'B'] }), 2)).toBeNull();
    expect(resizeLaneCountPatch(frame({ headerSide: 'left' }), 1)).toBeNull();
    const shrink = resizeLaneCountPatch(
      frame({ headerSide: 'left', lanes: ['A', 'B', 'C'], laneRatios: [1, 1, 1] }),
      2,
    )!;
    expect(shrink).toEqual({ lanes: ['A', 'B'], laneRatios: undefined });
    expect(resizeLaneCountPatch(frame({ headerSide: 'left', lanes: ['A', 'B'] }), 1)).toEqual({
      lanes: undefined,
    });
    expect(
      resizeLaneCountPatch(frame({ headerSide: 'left', lanes: ['A', 'B'], laneRatios: [1, 1] }), 1),
    ).toEqual({ lanes: undefined, laneRatios: undefined });
    expect(resizeLaneCountPatch(frame({ headerSide: 'left' }), Number.NaN)).toBeNull();
    expect(resizeLaneCountPatch(frame({ headerSide: 'left' }), 99)!.lanes).toHaveLength(8);
  });
});

describe('equalizePatch / ratiosFromSpans', () => {
  it('有比例才清、否则零写；比例写入下限 1', () => {
    expect(equalizePatch(frame({ headerSide: 'left' }))).toBeNull();
    expect(equalizePatch(frame({ headerSide: 'left', laneRatios: [2, 1] }))).toEqual({
      laneRatios: undefined,
    });
    expect(ratiosFromSpans([0, 110, 100.126])).toEqual([1, 110, 100.13]);
  });
});

describe('dragLaneDivider（只调相邻两道）', () => {
  it('正向/反向位移只改相邻两道，其余道原样', () => {
    expect(dragLaneDivider([110, 110], 1, 30)).toEqual([140, 80]);
    expect(dragLaneDivider([110, 110], 1, -30)).toEqual([80, 140]);
    expect(dragLaneDivider([100, 100, 100], 2, 10)).toEqual([100, 110, 90]);
  });

  it('两侧 48px 下限钳制；放不下/零位移/越界索引 → null', () => {
    expect(dragLaneDivider([110, 110], 1, 999)).toEqual([172, 48]);
    expect(dragLaneDivider([110, 110], 1, -999)).toEqual([48, 172]);
    expect(dragLaneDivider([60, 60], 1, 999)).toEqual([72, 48]);
    expect(dragLaneDivider([40, 40], 1, 10)).toBeNull(); // 两道放不下各 48
    expect(dragLaneDivider([110, 110], 1, 0)).toBeNull();
    expect(dragLaneDivider([110, 110], 0, 10)).toBeNull();
    expect(dragLaneDivider([110, 110], 2, 10)).toBeNull();
    expect(FRAME_MIN_LANE_SPAN).toBe(48);
  });
});

describe('contentRectOf（扣表头区）', () => {
  it('单道 112/28；多泳道 176/56', () => {
    expect(contentRectOf(frame({ headerSide: 'left' }))).toEqual({
      x: 112,
      y: 0,
      width: 208,
      height: 220,
    });
    expect(contentRectOf(frame({ headerSide: 'top' }))).toEqual({
      x: 0,
      y: 28,
      width: 320,
      height: 192,
    });
    expect(contentRectOf(frame({ headerSide: 'left', lanes: ['A', 'B'] }))).toEqual({
      x: 176,
      y: 0,
      width: 144,
      height: 220,
    });
    expect(contentRectOf(frame({ headerSide: 'top', lanes: ['A', 'B'] }))).toEqual({
      x: 0,
      y: 56,
      width: 320,
      height: 164,
    });
  });
});

describe('expandFrameToFit（自动扩容，分隔线不漂移）', () => {
  it('向下/向右越界：容器只在该侧扩张', () => {
    const patch = expandFrameToFit(frame({ headerSide: 'top' }), {
      x: 300,
      y: 200,
      width: 60,
      height: 40,
    })!;
    expect(patch).toEqual({ width: 384, height: 264 });
  });

  it('向左/向上越界：原点外移且内容区仍装得下子件', () => {
    const patch = expandFrameToFit(frame({ headerSide: 'left' }), {
      x: -30,
      y: 100,
      width: 50,
      height: 40,
    })!;
    expect(patch.x).toBe(-166); // 内容区左边界（112）追平子件外扩后的左沿（-54）
    expect(patch.width).toBe(486);
  });

  it('横向行泳道向下扩容：只有末道变长，其余分隔线世界坐标不变', () => {
    const before = frame({ headerSide: 'left', lanes: ['A', 'B'] });
    const patch = expandFrameToFit(before, { x: 200, y: 210, width: 50, height: 40 })!;
    expect(patch.height).toBe(274);
    expect(patch.laneRatios).toEqual([110, 164]);
    const after = { ...before, ...patch };
    const dividerBefore = before.y + laneSpansOf(before)[0]!;
    const dividerAfter = after.y + laneSpansOf(after)[0]!;
    expect(dividerAfter).toBe(dividerBefore); // 分隔线不漂移
  });

  it('横向行泳道向上扩容：首道变长、其余分隔线不漂移', () => {
    const before = frame({ headerSide: 'left', lanes: ['A', 'B'] });
    const patch = expandFrameToFit(before, { x: 200, y: -30, width: 50, height: 40 })!;
    expect(patch.y).toBe(-54);
    expect(patch.height).toBe(274);
    expect(patch.laneRatios).toEqual([164, 110]);
    const after = { ...before, ...patch };
    expect(after.y + laneSpansOf(after)[0]!).toBe(before.y + laneSpansOf(before)[0]!);
  });

  it('纵向列泳道向右扩容：只有末道变宽；只横跨时不动比例', () => {
    const top = frame({ headerSide: 'top', lanes: ['A', 'B'] });
    const right = expandFrameToFit(top, { x: 300, y: 100, width: 50, height: 40 })!;
    expect(right.width).toBe(374);
    expect(right.laneRatios).toEqual([160, 214]);
    const leftLanes = frame({ headerSide: 'left', lanes: ['A', 'B'] });
    const wide = expandFrameToFit(leftLanes, { x: 400, y: 100, width: 50, height: 40 })!;
    expect(wide.width).toBe(474);
    expect(wide.laneRatios).toBeUndefined(); // 横轴扩容不影响行泳道比例
  });

  it('未越界 → null', () => {
    expect(
      expandFrameToFit(frame({ headerSide: 'left' }), { x: 200, y: 100, width: 50, height: 40 }),
    ).toBeNull();
  });
});

describe('siblingFrameRect / siblingFrameData', () => {
  it('并列池落点：left 在右侧 / top 在下方，间距 24', () => {
    expect(FRAME_SIBLING_GAP).toBe(24);
    expect(siblingFrameRect(frame({ headerSide: 'left' }))).toEqual({
      x: 320 + 24,
      y: 0,
      width: 320,
      height: 220,
    });
    expect(siblingFrameRect(frame({ headerSide: 'top' }))).toEqual({
      x: 0,
      y: 220 + 24,
      width: 320,
      height: 220,
    });
  });

  it('同结构：表头朝向 / 泳道 / 比例 / 样式一并复制', () => {
    const data = siblingFrameData(
      frame({
        headerSide: 'left',
        lanes: ['A', 'B'],
        laneRatios: [2, 1],
        fill: 'none',
        borderColor: '#123456',
        borderWidth: 2,
        titleColor: '#abcdef',
      }),
    );
    expect(data.headerSide).toBe('left');
    expect(data.lanes).toEqual(['A', 'B']);
    expect(data.laneRatios).toEqual([2, 1]);
    expect(data.fill).toBe('none');
    expect(data.borderColor).toBe('#123456');
    expect(data.borderWidth).toBe(2);
    expect(data.titleColor).toBe('#abcdef');
  });
});

describe('frameLaneOverlayLayout / hitLaneOverlay', () => {
  it('left：追加钮在表头列下方外侧、并列池钮在右缘中点；分隔线带避开贴边', () => {
    expect(FRAME_LANE_BUTTON_SIZE).toBe(20);
    expect(FRAME_LANE_BUTTON_GAP).toBe(12);
    const plain = frameLaneOverlayLayout(frame({ headerSide: 'left' }));
    expect(plain.appendButton).toEqual({ x: 46, y: 232, width: 20, height: 20 });
    expect(plain.siblingButton).toEqual({ x: 332, y: 100, width: 20, height: 20 });
    expect(plain.dividers).toEqual([]);
    const lanes = frameLaneOverlayLayout(frame({ headerSide: 'left', lanes: ['A', 'B'] }));
    expect(lanes.appendButton).toEqual({ x: 122, y: 232, width: 20, height: 20 });
    expect(lanes.dividers).toHaveLength(1);
    expect(lanes.dividers[0]).toMatchObject({ index: 1 });
    expect(lanes.dividers[0]!.rect).toMatchObject({ x: 88, y: 104, width: 232, height: 12 });
  });

  it('top：追加钮在泳道表头带右沿外、并列池钮在底缘中点；8 道隐藏追加钮', () => {
    const top = frameLaneOverlayLayout(frame({ headerSide: 'top', lanes: ['A', 'B'] }));
    expect(top.appendButton).toEqual({ x: 332, y: 32, width: 20, height: 20 });
    expect(top.siblingButton).toEqual({ x: 150, y: 232, width: 20, height: 20 });
    expect(top.dividers[0]!.rect).toMatchObject({ x: 154, y: 28, width: 12, height: 192 });
    const eight = frameLaneOverlayLayout(
      frame({
        headerSide: 'top',
        lanes: Array.from({ length: FRAME_MAX_LANES }, (_, i) => `泳道 ${i + 1}`),
      }),
    );
    expect(eight.appendButton).toBeNull();
  });

  it('贴边分隔线不参与命中（避开四角/边热区）', () => {
    const nearTop = frameLaneOverlayLayout(
      frame({ headerSide: 'left', lanes: ['A', 'B'], laneRatios: [1, 199] }),
    );
    expect(nearTop.dividers).toEqual([]);
    const nearBottom = frameLaneOverlayLayout(
      frame({ headerSide: 'left', lanes: ['A', 'B'], laneRatios: [199, 1] }),
    );
    expect(nearBottom.dividers).toEqual([]);
  });

  it('命中优先级：追加钮 → 并列池钮 → 分隔线；未命中 null', () => {
    const layout = frameLaneOverlayLayout(frame({ headerSide: 'left', lanes: ['A', 'B'] }));
    expect(hitLaneOverlay({ x: 132, y: 242 }, layout)).toEqual({ kind: 'append' });
    expect(hitLaneOverlay({ x: 342, y: 110 }, layout)).toEqual({ kind: 'sibling' });
    expect(hitLaneOverlay({ x: 200, y: 110 }, layout)).toEqual({ kind: 'divider', index: 1 });
    expect(hitLaneOverlay({ x: 200, y: 50 }, layout)).toBeNull();
  });
});

describe('siblingFrameAddPayload（engine.add 载荷）', () => {
  it('样式缺省兜底 + 同结构复制 + 24px 相邻几何', () => {
    const payload = siblingFrameAddPayload(
      frame({ headerSide: 'top', lanes: ['A', 'B'], laneRatios: [1, 2] }),
      'f2',
      'a9',
    );
    expect(payload).toMatchObject({
      id: 'f2',
      type: 'FRAME',
      zOrder: 'a9',
      headerSide: 'top',
      lanes: ['A', 'B'],
      laneRatios: [1, 2],
      x: 0,
      y: 244,
      width: 320,
      height: 220,
    });
    expect(payload.color).toBe('#ffffff');
    expect(payload.borderStyle).toBe('solid');
  });
});
