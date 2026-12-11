import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createDocFromSnapshot,
  deletePersistedDoc,
  listPersistedDocIds,
} from '../../../platform/dataEngine/dbMaintenance';

describe('deletePersistedDoc（本地画布管理器）', () => {
  it('删除已有库后 list 不再包含；非法 docId 抛错', async () => {
    const id = 'e2e-del-' + Math.random().toString(36).slice(2, 8);
    await createDocFromSnapshot(id, new Uint8Array([0, 0]));
    expect(await listPersistedDocIds()).toContain(id);
    await deletePersistedDoc(id);
    expect(await listPersistedDocIds()).not.toContain(id);
    await expect(deletePersistedDoc('../bad')).rejects.toThrow('非法 docId');
  });
});
