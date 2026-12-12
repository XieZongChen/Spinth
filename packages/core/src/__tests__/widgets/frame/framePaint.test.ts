import { describe, expect, it } from 'vitest';
import { drawFrameBorder } from '../../../widgets/frame/framePaint';

/** FRAME 边框缺省口径（FrameSchema 默认 solid）：engine.add 直写不会补 schema 缺省，
 *  旧实现 undefined 落虚线分支——新建容器缺键时必须是实线。 */

function stubG() {
  const calls: string[] = [];
  const g = {
    roundRect: () => {
      calls.push('roundRect');
      return g;
    },
    moveTo: () => {
      calls.push('moveTo');
      return g;
    },
    lineTo: () => {
      calls.push('lineTo');
      return g;
    },
    stroke: () => {
      calls.push('stroke');
      return g;
    },
    setStrokeStyle: () => {
      calls.push('setStrokeStyle');
      return g;
    },
  };
  return { g, calls };
}

describe('drawFrameBorder 缺省样式兜底', () => {
  it('undefined / solid → 圆角实线；dashed → 手工虚线；none → 不画', () => {
    const a = stubG();
    drawFrameBorder(a.g as never, 100, 60, undefined, 1.5, 0, 8);
    expect(a.calls).toEqual(['roundRect', 'stroke']);

    const b = stubG();
    drawFrameBorder(b.g as never, 100, 60, 'solid', 1.5, 0, 8);
    expect(b.calls).toEqual(['roundRect', 'stroke']);

    const c = stubG();
    drawFrameBorder(c.g as never, 100, 60, 'dashed', 1.5, 0, 8);
    expect(c.calls).toContain('setStrokeStyle');
    expect(c.calls).toContain('moveTo');
    expect(c.calls).not.toContain('roundRect');

    const d = stubG();
    drawFrameBorder(d.g as never, 100, 60, 'none', 1.5, 0, 8);
    expect(d.calls).toEqual([]);
  });
});
