import { describe, expect, it, vi } from 'vitest';
import { Graphics } from 'pixi.js';
import { STICKY_CORNER_RADIUS, StickyVm } from '../../../widgets/sticky/stickyVm';

/** 便签编辑期节能早退（docs/03-render-and-interaction/text-and-editing.md——编辑器 DOM 独占视觉，与 SHAPE 同模式） */

const state = {
  id: 'k1',
  type: 'STICKY' as const,
  zOrder: 'a0',
  color: '#fff3b0',
  text: '<p>便签文字</p>',
  x: 0,
  y: 0,
  width: 180,
  height: 180,
};
const state2 = { ...state, text: '<p>便签文字加长</p>', x: 10 };

/** docDisplay 是 root 上唯一非 Graphics 子节点（bg 常驻首位） */
const docOf = (vm: StickyVm): { visible: boolean } | undefined =>
  vm.root.children.find((c) => !(c instanceof Graphics)) as { visible: boolean } | undefined;

describe('stickyVm setTextEditing 编辑期节能早退', () => {
  it('进编辑即清出画布文字；编辑期 render 不重建、只挪位置', () => {
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    expect(docOf(vm)).toBeDefined();
    vm.setTextEditing(true);
    expect(docOf(vm)).toBeUndefined();
    vm.setState({ ...state2 });
    vm.flushUpdate(); // 编辑期落库重绘 → 早退
    expect(docOf(vm)).toBeUndefined();
    expect(vm.root.x - vm.root.pivot.x).toBe(10);
  });

  it('退出编辑：refresh 强制全量恢复', () => {
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    vm.setTextEditing(true);
    vm.setState({ ...state2 });
    vm.flushUpdate();
    vm.setTextEditing(false);
    const doc = docOf(vm);
    expect(doc).toBeDefined();
    expect(doc!.visible).toBe(true);
  });
});

describe('便签纸感阴影与几何', () => {
  it('先画远/近两层柔影再画本体；圆角 8；几何盒不变', () => {
    const rr = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    const calls = rr.mock.calls;
    expect(calls[0]?.[1]).toBe(4);
    expect(calls[1]?.[1]).toBe(1.5);
    for (const c of calls) expect(c[4]).toBe(STICKY_CORNER_RADIUS);
    expect(vm.getBounds()).toEqual({ x: 0, y: 0, width: 180, height: 180 });
    rr.mockRestore();
  });
});

describe('stickyVm 纯平移快速路径（docs/03-render-and-interaction/performance.md——此前便签连拖动都全量重画）', () => {
  it('纯平移：docDisplay 引用不变（复用不重建）+ 位置更新', () => {
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    const doc = docOf(vm);
    expect(doc).toBeDefined();
    vm.setState({ x: 77, y: 5 }); // 仅几何平移
    vm.flushUpdate();
    expect(docOf(vm)).toBe(doc); // 同一引用
    expect(vm.root.x - vm.root.pivot.x).toBe(77);
  });

  it('fontFamily 切换必触发重建；同字族纯平移复用', () => {
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    const doc = docOf(vm);
    vm.setState({ fontFamily: 'hand' });
    vm.flushUpdate();
    expect(docOf(vm)).not.toBe(doc);
    const handDoc = docOf(vm);
    vm.setState({ x: 21 });
    vm.flushUpdate();
    expect(docOf(vm)).toBe(handDoc);
  });

  it('改底色/改字号必触发重建（守卫键防漏双向锁）', () => {
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.flushUpdate();
    const doc = docOf(vm);
    vm.setState({ color: '#c8ecd0' }); // 换便签色
    vm.flushUpdate();
    expect(docOf(vm)).not.toBe(doc);
    const doc2 = docOf(vm);
    vm.setState({ fontSize: 24 }); // 排版 override
    vm.flushUpdate();
    expect(docOf(vm)).not.toBe(doc2);
  });
});
describe('编辑首帧底板保活（docs/03-render-and-interaction/text-and-editing.md）', () => {
  it('创建即进编辑：首帧仍画底板；编辑期改色重绘但文字保持隐藏；纯文字更新不重画', () => {
    const clear = vi.spyOn(Graphics.prototype, 'clear');
    const vm = new StickyVm(null);
    vm.setState({ ...state });
    vm.setTextEditing(true);
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(1); // 首帧底板已画（此前编辑早退 → 只有蓝框）
    expect(docOf(vm)).toBeUndefined();
    vm.setState({ color: '#c8ecd0' });
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(2); // 编辑期改色仍重绘底板
    expect(docOf(vm)).toBeUndefined();
    vm.setState({ text: '<p>编辑期文字</p>' });
    vm.flushUpdate();
    expect(clear).toHaveBeenCalledTimes(2); // 纯文字更新零 Graphics 重画
    expect(docOf(vm)).toBeUndefined();
    clear.mockRestore();
  });
});
