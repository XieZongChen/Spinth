// @vitest-environment jsdom
import { Container, Circle, Graphics, Rectangle } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RectEditorVm } from '../../../platform/rectEditor/rectEditorVm';
import {
  HANDLE_HIT_RADIUS,
  HANDLE_HOVER_RADIUS,
  HANDLE_RADIUS,
  HANDLE_SHADOW_EXTRA,
} from '../../../common/selectionStyle';

/**
 * 四角圆形手柄视觉（docs/03-render-and-interaction/selection-and-transform.md）：
 * 纯 Graphics 底影 + 白心蓝边圆、命中区圆、hover 放大、hide 清 hover。
 * 用 Graphics 原型 spy 读回绘制参数。
 */

function makeVm(): {
  vm: RectEditorVm;
  handles: Map<string, Graphics>;
} {
  const vm = new RectEditorVm(new Container());
  vm.show({ x: 0, y: 0, width: 100, height: 50 }, 1, 0, false);
  const handles = (vm as unknown as { handles: Map<string, Graphics> }).handles;
  return { vm, handles };
}

describe('RectEditorVm 圆形手柄', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('四角各画底影圆 + 白心蓝边圆；命中区为 7px 圆形', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle');
    const { handles } = makeVm();
    const radii = circle.mock.calls.map((c) => c[2] as number);
    expect(radii.filter((r) => r === HANDLE_RADIUS)).toHaveLength(4);
    expect(radii.filter((r) => r === HANDLE_RADIUS + HANDLE_SHADOW_EXTRA)).toHaveLength(4);
    for (const h of handles.values()) {
      expect(h.hitArea).toBeInstanceOf(Circle);
      expect((h.hitArea as Circle).radius).toBe(HANDLE_HIT_RADIUS);
    }
  });

  it('pointerover/pointerout 切换角柄半径；hide 清 hover 后重显恢复小柄', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle');
    const { vm, handles } = makeVm();
    const se = handles.get('se')!;

    const emit = (event: string): void => (se as unknown as { emit(e: string): void }).emit(event);
    circle.mockClear();
    emit('pointerover');
    expect(circle.mock.calls.map((c) => c[2] as number)).toEqual(
      expect.arrayContaining([HANDLE_HOVER_RADIUS, HANDLE_HOVER_RADIUS + HANDLE_SHADOW_EXTRA]),
    );

    circle.mockClear();
    emit('pointerout');
    expect(circle.mock.calls.map((c) => c[2] as number)).toEqual(
      expect.arrayContaining([HANDLE_RADIUS, HANDLE_RADIUS + HANDLE_SHADOW_EXTRA]),
    );

    emit('pointerover');
    vm.hide();
    circle.mockClear();
    vm.show({ x: 0, y: 0, width: 100, height: 50 }, 1, 0, false);
    const radii = circle.mock.calls.map((c) => c[2] as number);
    expect(radii).not.toContain(HANDLE_HOVER_RADIUS);
    expect(radii).toEqual(
      expect.arrayContaining([HANDLE_RADIUS, HANDLE_RADIUS + HANDLE_SHADOW_EXTRA]),
    );
  });

  it('悬停/移出四边热区：不画圆点且 hitArea 仍为 Rectangle', () => {
    const circle = vi.spyOn(Graphics.prototype, 'circle');
    const { vm } = makeVm();
    const edgeZones = (vm as unknown as { edgeZones: Map<string, Graphics> }).edgeZones;
    const north = edgeZones.get('n')!;
    expect(north.hitArea).toBeInstanceOf(Rectangle);
    const emit = (event: string): void =>
      (north as unknown as { emit(e: string): void }).emit(event);

    circle.mockClear();
    emit('pointerover');
    emit('pointerout');
    expect(circle).not.toHaveBeenCalled();
    expect(north.hitArea).toBeInstanceOf(Rectangle);
    expect(north.hitArea).not.toBeInstanceOf(Circle);
  });

  it('旋转后角柄光标按 8 向准确量化（se/sw 不反转）', () => {
    const { vm, handles } = makeVm();
    // 极小角度触发 quantizedDir，四角方向仍应与未旋转完全一致
    vm.show({ x: 0, y: 0, width: 100, height: 50 }, 1, 0.01, true);
    expect(handles.get('nw')!.cursor).toBe('nwse-resize');
    expect(handles.get('se')!.cursor).toBe('nwse-resize');
    expect(handles.get('ne')!.cursor).toBe('nesw-resize');
    expect(handles.get('sw')!.cursor).toBe('nesw-resize');
    // 旋转 90° 后：nw→ne（nesw）、se→sw（nesw）、ne→se（nwse）、sw→nw（nwse）
    vm.show({ x: 0, y: 0, width: 100, height: 50 }, 1, Math.PI / 2, true);
    expect(handles.get('nw')!.cursor).toBe('nesw-resize');
    expect(handles.get('se')!.cursor).toBe('nesw-resize');
    expect(handles.get('ne')!.cursor).toBe('nwse-resize');
    expect(handles.get('sw')!.cursor).toBe('nwse-resize');
  });
});
