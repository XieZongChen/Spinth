import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BoardCommands } from '../../board/api/boardCommands';
import { createEngineForTest } from '../helpers/createEngineForTest';
import { createBoardCommandHost } from '../helpers/boardHostStub';

async function makeEnv(editable = true) {
  const env = await createEngineForTest(
    'e2e-template-cmd-' + Math.random().toString(36).slice(2, 8),
  );
  const refreshLine = vi.fn();
  const stopCapturing = vi.spyOn(env.history, 'stopCapturing');
  const commands = new BoardCommands(
    createBoardCommandHost({
      engine: env.engine,
      history: env.history,
      viewport: { editable$: new BehaviorSubject(editable), zoomToFit: vi.fn() },
      lineService: { refreshLine },
      editingService: { exitActive: vi.fn() },
      duplicate: { reset: vi.fn() },
    }),
  );
  return { ...env, commands, refreshLine, stopCapturing };
}

describe('applyTemplate 编排', () => {
  it('flowchart 单事务落库、刷新全部线、一步 undo 清空', async () => {
    const t = await makeEnv();
    try {
      await t.commands.applyTemplate('flowchart');
      expect(t.engine.yWidgets.length).toBeGreaterThan(0);
      const lineCount = t.engine.yWidgets
        .toArray()
        .filter((w) => (w as { get(k: string): unknown }).get('type') === 'LINE').length;
      expect(t.refreshLine).toHaveBeenCalledTimes(lineCount);
      expect(t.stopCapturing).toHaveBeenCalled();
      await Promise.resolve();
      t.history.undo();
      expect(t.engine.yWidgets.length).toBe(0);
    } finally {
      t.dispose();
    }
  });

  it('只读 applyTemplate 为 no-op，不写引擎也不刷新线', async () => {
    const t = await makeEnv(false);
    try {
      await t.commands.applyTemplate('flowchart');
      expect(t.engine.yWidgets.length).toBe(0);
      expect(t.refreshLine).not.toHaveBeenCalled();
    } finally {
      t.dispose();
    }
  });
});
