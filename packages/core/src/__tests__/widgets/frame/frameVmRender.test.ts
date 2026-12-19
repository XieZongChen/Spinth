// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Graphics, Text } from 'pixi.js';
import {
  FrameVm,
  resolveFrameBorderColor,
  resolveFrameFillColor,
  resolveFrameTitleColor,
} from '../../../widgets/frame/frameVm';
import { setTextTheme } from '../../../platform/textEngine/theme';
import { contrastRatio } from '../../../common/contrast';
import { hexToNum } from '../../../common/color';

afterEach(() => setTextTheme('light'));

/** FrameVm 渲染行为（docs/04-widgets-and-diagrams/containers-and-frames.md 编辑早退） */

const state = {
  id: 'f1',
  type: 'FRAME' as const,
  zOrder: 'a0',
  title: '审批泳道',
  color: '#ffffff',
  borderStyle: 'solid' as const,
  x: 100,
  y: 50,
  width: 320,
  height: 220,
};

/** titleText 是 root 上唯一非 Graphics 子节点（symbolVmRender.labelOf 同款口径） */
const titleOf = (vm: FrameVm): Text | undefined =>
  vm.root.children.find((c) => !(c instanceof Graphics)) as Text | undefined;
const textsOf = (vm: FrameVm): Text[] =>
  vm.root.children.filter((c): c is Text => c instanceof Text);

describe('标题渲染（§3.2/§3.4）', () => {
  it('有标题：root 上挂 Text；空标题不挂', () => {
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(titleOf(vm)).toBeDefined();
    expect(titleOf(vm)!.text).toBe('审批泳道');
    vm.setState({ ...state, title: '' });
    vm.flushUpdate();
    expect(titleOf(vm)).toBeUndefined();
  });

  it('退化尺寸（w/h < 24）不画标题、渲染不抛错（§3.2 退化守卫）', () => {
    const vm = new FrameVm();
    expect(() => {
      vm.setState({ ...state, width: 20, height: 220 });
      vm.flushUpdate();
      vm.setState({ ...state, width: 320, height: 18 });
      vm.flushUpdate();
    }).not.toThrow();
    expect(titleOf(vm)).toBeUndefined();
  });

  it('纯平移快速路径：只挪 root，不重建标题节点', () => {
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    const before = titleOf(vm);
    vm.setState({ ...state, x: 140 });
    vm.flushUpdate();
    expect(titleOf(vm)).toBe(before); // 同一 Text 实例（未销毁重建）
    expect(vm.root.x - vm.root.pivot.x).toBe(140);
  });

  it('headerSide 切换走全量重绘（分隔线换向）不抛错', () => {
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(() => {
      vm.setState({ ...state, headerSide: 'left' });
      vm.flushUpdate();
    }).not.toThrow();
    expect(titleOf(vm)).toBeDefined();
  });
});

describe('容器圆角与明暗边框', () => {
  it('常规容器画 10px 圆角；默认边框随明暗主题', () => {
    const rr = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(rr.mock.calls.some((c) => c[4] === 10)).toBe(true);
    expect(resolveFrameBorderColor({})).toBe('#cbd5e1');
    setTextTheme('dark');
    try {
      expect(resolveFrameBorderColor({})).toBe('#475569');
    } finally {
      setTextTheme('light');
    }
    rr.mockRestore();
  });

  it('常规顶部分隔线贯通到边框；标题带只做外侧圆角', () => {
    const rr = vi.spyOn(Graphics.prototype, 'roundRect');
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const lineTo = vi.spyOn(Graphics.prototype, 'lineTo');
    const quad = vi.spyOn(Graphics.prototype, 'quadraticCurveTo');
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(moveTo).toHaveBeenCalledWith(0, 28);
    expect(lineTo).toHaveBeenCalledWith(320, 28);
    expect(quad).toHaveBeenCalled();
    expect(rr.mock.calls.some((c) => c[2] === 320 && c[3] === 28)).toBe(false);
    vm.dispose();
    rr.mockRestore();
    moveTo.mockRestore();
    lineTo.mockRestore();
    quad.mockRestore();
  });

  it('多泳道池保持直角：不调用 roundRect', () => {
    const rr = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left', lanes: ['销售', '财务'] });
    vm.flushUpdate();
    expect(rr).not.toHaveBeenCalled();
    rr.mockRestore();
  });
});

describe('setTitleEditing 编辑期节能早退（§4.10，SYMBOL 同模式）', () => {
  it('进编辑清出画布标题；编辑期 render 不重建、只挪位置', () => {
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(titleOf(vm)).toBeDefined();
    vm.setTitleEditing(true);
    expect(titleOf(vm)).toBeUndefined();
    vm.setState({ ...state, x: 110 });
    vm.flushUpdate();
    expect(titleOf(vm)).toBeUndefined();
    expect(vm.root.x - vm.root.pivot.x).toBe(110);
  });

  it('退出编辑：refresh 强制全量恢复（错过 state 重建出标题）', () => {
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.flushUpdate();
    vm.setTitleEditing(true);
    vm.setState({ ...state, title: '新标题' });
    vm.flushUpdate();
    vm.setTitleEditing(false);
    expect(titleOf(vm)).toBeDefined();
    expect(titleOf(vm)!.text).toBe('新标题');
  });
});

describe('多泳道渲染（docs/04-widgets-and-diagrams/bpmn.md）', () => {
  const laneState = { ...state, headerSide: 'left' as const, lanes: ['销售', '财务'] };

  it('两泳道：池标题 + 两道泳道标题共 3 个 Text', () => {
    const vm = new FrameVm();
    vm.setState({ ...laneState });
    vm.flushUpdate();
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售', '财务']);
  });

  it('空泳道编辑为新名后退出：undefined 槽位不算就绪，必须重建 Text', () => {
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left', lanes: ['销售', ''] });
    vm.flushUpdate();
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售']);
    vm.setEditingLane(1);
    vm.setState({ ...state, headerSide: 'left', lanes: ['销售', '财务'] });
    vm.flushUpdate();
    vm.setEditingLane(null);
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售', '财务']);
  });

  it('setEditingLane：只隐藏目标道，退出 refresh 全量恢复', () => {
    const vm = new FrameVm();
    vm.setState({ ...laneState });
    vm.flushUpdate();
    vm.setEditingLane(1);
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售']);
    vm.setEditingLane(null);
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售', '财务']);
  });

  it('setTitleEditing 只隐藏池标题，泳道标题保留', () => {
    const vm = new FrameVm();
    vm.setState({ ...laneState });
    vm.flushUpdate();
    vm.setTitleEditing(true);
    expect(textsOf(vm).map((t) => t.text)).toEqual(['销售', '财务']);
    vm.setTitleEditing(false);
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售', '财务']);
  });

  it('lanes 变化走全量重画；同 lanes 纯平移仍快速路径', () => {
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left' });
    vm.flushUpdate();
    vm.root.scale.set(2);
    vm.setState({ ...state, headerSide: 'left', x: 140 });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(2); // 同 lanes 纯平移
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B'] });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(1); // lanes 变化全量
    vm.root.scale.set(2);
    vm.setState({ ...state, headerSide: 'left', x: 150, lanes: ['A', 'B'] });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(2);
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B', 'C'] });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(1);
  });
});

describe('resolveFrameTitleColor（§5.4 双态护栏单源）', () => {
  it('per-实例 titleColor 优先；坏值兜底走自适应', () => {
    expect(resolveFrameTitleColor({ titleColor: '#123456', color: '#ffffff' })).toBe('#123456');
    expect(resolveFrameTitleColor({ titleColor: 'red', color: '#ffffff' })).toBe('#333333');
  });

  it('白底深字 / 深底浅字双态；无填充对画布走主题墨色', () => {
    expect(resolveFrameTitleColor({ color: '#ffffff' })).toBe('#333333');
    expect(resolveFrameTitleColor({ color: '#0f172a' })).toBe('#ffffff');
    expect(resolveFrameTitleColor({ fill: 'none', color: '#ffffff' })).toBe('#333333'); // light 主题
  });
});

describe('深色模式容器默认填充与标题对比（docs/04-widgets-and-diagrams/containers-and-frames.md）', () => {
  it('浅色模式原样返回 data.color', () => {
    for (const color of ['#ffffff', '#F8FAFC', '#f1f5f9', '#dbeafe']) {
      expect(resolveFrameFillColor({ color })).toBe(color);
    }
  });

  it('深色模式只把默认浅中性底映射为暗面，显式彩色保留', () => {
    setTextTheme('dark');
    for (const color of ['#ffffff', '#F8FAFC', '#F1F5F9']) {
      expect(resolveFrameFillColor({ color })).toBe('#26262f');
    }
    expect(resolveFrameFillColor({ color: '#dbeafe' })).toBe('#dbeafe');
  });

  it('深色默认底标题改用浅字，且绘制填充与标题对比都走有效填充色', () => {
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    try {
      const vm = new FrameVm();
      vm.setState({ ...state });
      vm.flushUpdate();
      fill.mockClear();

      setTextTheme('dark');
      vm.refresh();
      const fillColors = fill.mock.calls.map((c) => {
        const arg = c[0] as { color?: number } | number | undefined;
        return typeof arg === 'object' && arg ? arg.color : arg;
      });
      expect(fillColors).toContain(hexToNum('#26262f'));
      expect(titleOf(vm)?.style.fill).toBe(hexToNum('#ffffff'));
      expect(resolveFrameTitleColor({ color: '#ffffff' })).toBe('#ffffff');
      expect(contrastRatio('#ffffff', '#26262f')).toBeGreaterThanOrEqual(4.5);
      vm.dispose();
    } finally {
      fill.mockRestore();
    }
  });
});
describe('编辑首帧底板保活（docs/04-widgets-and-diagrams/containers-and-frames.md）', () => {
  it('创建即进编辑：首帧仍画容器；改高重绘但标题隐藏；纯标题更新不重画', () => {
    const clear = vi.spyOn(Graphics.prototype, 'clear');
    const vm = new FrameVm();
    vm.setState({ ...state });
    vm.setTitleEditing(true);
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(titleOf(vm)).toBeUndefined();
    vm.setState({ height: 260 });
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(2);
    expect(titleOf(vm)).toBeUndefined();
    vm.setState({ title: '编辑期标题' });
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(2);
    expect(titleOf(vm)).toBeUndefined();
    clear.mockRestore();
  });
});
describe('泳道标题逐字编辑不重画背景（sameBg 只比数量）', () => {
  it('同数量泳道改标题：Graphics 零 clear，Text 内容更新', () => {
    const clear = vi.spyOn(Graphics.prototype, 'clear');
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left', lanes: ['销售', '财务'] });
    vm.flushUpdate();
    const before = clear.mock.calls.length;
    vm.setState({ lanes: ['销售A', '财务'] });
    vm.flushUpdate();
    expect(clear.mock.calls.length).toBe(before);
    expect(textsOf(vm).map((t) => t.text)).toContain('销售A');

    // 数量变化仍重画背景
    vm.setState({ lanes: ['销售A', '财务', '法务'] });
    vm.flushUpdate();
    expect(clear.mock.calls.length).toBeGreaterThan(before);
    clear.mockRestore();
  });
});

describe('纵向列泳道（headerSide top + lanes）', () => {
  it('池带 28 + 泳道带 28：池标题 + 两道泳道标题共 3 个 Text，分隔线自 y=28 贯通', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'top', lanes: ['销售', '财务'] });
    vm.flushUpdate();
    expect(textsOf(vm).map((t) => t.text)).toEqual(['审批泳道', '销售', '财务']);
    const calls = moveTo.mock.calls.map((c) => [c[0], c[1]] as [number, number]);
    // 顶部池带底线 y=28 与泳道带底线 y=56 横贯；竖分隔线 x=160 自 y=28 起
    expect(calls.some(([x, y]) => x === 0 && y === 28)).toBe(true);
    expect(calls.some(([x, y]) => x === 0 && y === 56)).toBe(true);
    expect(calls.some(([x, y]) => x === 160 && y === 28)).toBe(true);
    moveTo.mockRestore();
    vm.dispose();
  });

  it('laneRatios 变化走全量重绘（分隔线位置变）；同比例纯平移仍快速路径', () => {
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B'] });
    vm.flushUpdate();
    vm.root.scale.set(2);
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B'], x: 140 });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(2); // 同比例纯平移
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B'], laneRatios: [2, 1] });
    vm.flushUpdate();
    expect(vm.root.scale.x).toBe(1); // 比例变化全量
    vm.dispose();
  });
});

describe('分隔线拖拽视觉预览（零模型写）', () => {
  it('previewLaneRatios 按临时比例重画分隔线；clearLanePreview 回落到落库比例', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const vm = new FrameVm();
    vm.setState({ ...state, headerSide: 'left', lanes: ['A', 'B'] });
    vm.flushUpdate();
    moveTo.mockClear();
    vm.previewLaneRatios([2, 1]);
    const preview = moveTo.mock.calls.map((c) => [c[0], c[1]] as [number, number]);
    expect(preview.some(([x, y]) => x === 88 && Math.abs(y - 146.6667) < 1e-3)).toBe(true);
    moveTo.mockClear();
    vm.clearLanePreview();
    const restored = moveTo.mock.calls.map((c) => [c[0], c[1]] as [number, number]);
    expect(restored.some(([x, y]) => x === 88 && y === 110)).toBe(true);
    moveTo.mockRestore();
    vm.dispose();
  });
});

describe('容器不出四向连线快捷点', () => {
  it('canQuickAdd 恒 false（普通拉线落点仍走 isConnectionTarget 探针）', () => {
    const vm = new FrameVm();
    expect(vm.canQuickAdd()).toBe(false);
    vm.dispose();
  });
});
