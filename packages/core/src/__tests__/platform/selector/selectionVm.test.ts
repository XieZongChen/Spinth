import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { SelectionVm } from '../../../platform/selection/selectionVm';
import type { IPoint, IRect } from '../../../common/geometry';
import { SELECTION_LINE_WIDTH } from '../../../common/selectionStyle';

/**
 * SelectionVm 选中轮廓（docs/04-widgets-and-diagrams/sequence-diagram.md）：单选件给出轮廓时蒙层画
 * 多边形而不是 bbox 圆角框；拖拽 / 缩放跟随时按目标矩形现算（轮廓不是 bbox 的平移关系
 * ——生命线缩放时轴恒在中线、头区高固定）。画了什么用 Graphics 原型 spy 读回。
 */

/** ┬ 形轮廓：头区 (0,0,100,36) ∪ 轴带 x 44…56、y 36…200 */
const T_OUTLINE: IPoint[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 36 },
  { x: 56, y: 36 },
  { x: 56, y: 200 },
  { x: 44, y: 200 },
  { x: 44, y: 36 },
  { x: 0, y: 36 },
];
const T_FLAT = [0, 0, 100, 0, 100, 36, 56, 36, 56, 200, 44, 200, 44, 36, 0, 36];

/** 目标矩形 → 以该矩形为外接的三角形（随矩形尺寸变形，不是平移） */
const triangleOf = (): ((r: IRect) => IPoint[]) => (r) => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width / 2, y: r.y + r.height },
];

describe('SelectionVm 选中轮廓（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('showOutline 画多边形、不画圆角框；bounds = 点列并集', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new SelectionVm(new Container());
    vm.showOutline(T_OUTLINE, () => T_OUTLINE);
    expect(vm.graphics.visible).toBe(true);
    expect(roundRect).not.toHaveBeenCalled();
    expect(poly).toHaveBeenCalledTimes(1);
    expect(poly.mock.calls[0]![0]).toEqual(T_FLAT);
    expect(vm.bounds).toEqual({ x: 0, y: 0, width: 100, height: 200 });
    expect(vm.outline).toEqual(T_OUTLINE);
  });

  it('样式与圆角框同源：选中蓝、8% 填充、线宽按视口缩放补偿', () => {
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const vm = new SelectionVm(new Container(), () => 2);
    vm.showOutline(T_OUTLINE, () => T_OUTLINE);
    expect(fill).toHaveBeenCalledWith({ color: 0x2878ff, alpha: 0.08 });
    expect(stroke).toHaveBeenCalledWith({ width: SELECTION_LINE_WIDTH / 2, color: 0x2878ff });
  });

  it('moveTo 有投影器时按目标矩形现算轮廓（不是平移旧点列）', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new SelectionVm(new Container());
    const project = vi.fn(triangleOf());
    vm.showOutline(T_OUTLINE, project);
    const target: IRect = { x: 10, y: 20, width: 100, height: 50 };
    vm.moveTo(target);
    expect(project).toHaveBeenCalledTimes(1);
    expect(project).toHaveBeenCalledWith(target);
    expect(poly).toHaveBeenCalledTimes(2);
    expect(poly.mock.calls[1]![0]).toEqual([10, 20, 110, 20, 60, 70]);
    expect(roundRect).not.toHaveBeenCalled();
    expect(vm.bounds).toEqual({ x: 10, y: 20, width: 100, height: 50 });
    expect(vm.outline).toEqual(triangleOf()(target));
  });

  it('投影器返回 null → 回落 bbox 圆角框，之后的 moveTo 不再走投影器', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new SelectionVm(new Container());
    let alive = true;
    const project = vi.fn((r: IRect): IPoint[] | null => (alive ? triangleOf()(r) : null));
    vm.showOutline(T_OUTLINE, project);
    alive = false;
    vm.moveTo({ x: 0, y: 0, width: 100, height: 20 });
    expect(roundRect).toHaveBeenCalledTimes(1);
    expect(roundRect.mock.calls[0]![0]).toBe(0);
    expect(vm.outline).toBeNull();
    vm.moveTo({ x: 5, y: 5, width: 100, height: 20 });
    expect(project).toHaveBeenCalledTimes(1);
    expect(roundRect).toHaveBeenCalledTimes(2);
    expect(poly).toHaveBeenCalledTimes(1); // 回落后不再画多边形
  });

  it('showBounds / hide 清掉投影器', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = new SelectionVm(new Container());
    const project = vi.fn(triangleOf());
    vm.showOutline(T_OUTLINE, project);
    vm.showBounds([{ x: 0, y: 0, width: 100, height: 200 }]);
    expect(vm.outline).toBeNull();
    vm.moveTo({ x: 1, y: 1, width: 100, height: 200 });
    expect(project).not.toHaveBeenCalled();
    expect(roundRect).toHaveBeenCalledTimes(2);

    vm.showOutline(T_OUTLINE, project);
    vm.hide();
    expect(vm.outline).toBeNull();
    expect(vm.bounds).toBeNull();
  });

  it('空点列 = 隐藏；轮廓态下隐藏后的 moveTo 仍不动', () => {
    const vm = new SelectionVm(new Container());
    vm.showOutline([], () => []);
    expect(vm.graphics.visible).toBe(false);
    expect(vm.bounds).toBeNull();
    vm.showOutline(T_OUTLINE, triangleOf());
    vm.hide();
    vm.moveTo({ x: 9, y: 9, width: 1, height: 1 });
    expect(vm.bounds).toBeNull();
  });
});
