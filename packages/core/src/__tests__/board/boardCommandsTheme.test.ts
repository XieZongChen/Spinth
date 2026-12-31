import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardCommands } from '../../board/api/boardCommands';
import { currentTextTheme, setTextTheme } from '../../common/theme';
import { createBoardCommandHost } from '../helpers/boardHostStub';

describe('BoardCommands.setTheme', () => {
  afterEach(() => setTextTheme('light'));

  it('同步文字主题并刷新 vm 与泳道浮层', () => {
    const refreshAll = vi.fn();
    const refreshLaneOverlay = vi.fn();
    const commands = new BoardCommands(
      createBoardCommandHost({
        vmEngine: { refreshAll },
        frame: { refreshLaneOverlay },
      }),
    );

    commands.setTheme('dark');

    expect(currentTextTheme()).toBe('dark');
    expect(refreshAll).toHaveBeenCalledTimes(1);
    expect(refreshLaneOverlay).toHaveBeenCalledTimes(1);
  });
});
