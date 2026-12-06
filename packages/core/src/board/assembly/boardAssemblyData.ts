import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../../app';

/**
 * 装配阶段 2：数据恢复（docs/01-architecture/conventions.md 顺序契约步骤 3）。
 * db attach → onModelCreated$ → vmEngine.addWidget 进 widgetLayer，widgetLayer
 * 是同步字段，此时尚未挂 stage 也安全。
 */
export async function attachData(sdk: BoardSDK, config: IBoardConfig): Promise<void> {
  await sdk.engine!.initialize({
    docId: config.docId,
    wsUrl: config.wsUrl,
    syncProviderFactory: config.syncProviderFactory,
    userName: config.userName,
    // 只读标签连磁盘写入一起拒绝（docs/02-data-and-storage/multi-tab-and-readonly.md）——editable 从第一帧起就是终值
    writeEnabled: config.editable !== false,
  });
}
