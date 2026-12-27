import 'fake-indexeddb/auto';
import { createModelFactory } from '../../board/assembly/widgetRuntime';
import { DataEngineService } from '../../platform/dataEngine/dataEngineService';
import { HistoryService } from '../../platform/history/historyService';

/**
 * 测试工厂（docs/01-architecture/collaboration-boundary.md）：进程内组装 DataEngineService + HistoryService
 * （纯数据层，无 viewport/BoardSDK）。使用与组合根同源的 createModelFactory()，
 * 只建 model，不引入 Vm（数据层测试不涉渲染）。不进运行时代码。
 */
export async function createEngineForTest(docId: string, wsUrl?: string) {
  const engine = new DataEngineService(createModelFactory());

  await engine.initialize({ docId, wsUrl });
  const history = new HistoryService(engine);
  history.initialize();

  return {
    engine,
    history,
    dispose: (): void => {
      history.dispose();
      engine.dispose();
    },
  };
}
