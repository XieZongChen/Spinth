import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardCommands } from '../../board/api/boardCommands';
import type { IBoardCommandHost } from '../../board/api/boardHost';
import { currentTextTheme, setTextTheme } from '../../platform/textEngine/theme';

describe('BoardCommands.setTheme', () => {
  afterEach(() => setTextTheme('light'));

  it('同步文字主题并刷新 vm 与泳道浮层', () => {
    const refreshAll = vi.fn();
    const refreshLaneOverlay = vi.fn();
    const commands = new BoardCommands({
      vmEngine: { refreshAll },
      frame: { refreshLaneOverlay },
    } as unknown as IBoardCommandHost);

    commands.setTheme('dark');

    expect(currentTextTheme()).toBe('dark');
    expect(refreshAll).toHaveBeenCalledTimes(1);
    expect(refreshLaneOverlay).toHaveBeenCalledTimes(1);
  });
});
