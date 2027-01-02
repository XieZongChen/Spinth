import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';

/**
 * 损坏 LINE 记录隔离回归（docs/02-data-and-storage/data-engine.md §3.1）：
 * points 被 schema 清洗删除后不再保留该 LINE（不做修补/兼容转换），由 DataEngine 记入隔离区
 * 并跳过，不得阻塞同文档其余控件加载或拖垮画布初始化。
 * 夹具 = 单条 Yjs update：合法 SHAPE + points 为字符串的 LINE + points 混入 NaN/垃圾元素的 LINE。
 */
const CORRUPT_LINE_DOC_B64 =
  'ASnk2PjDBwAHAQd3aWRnZXRzASgA5Nj4wwcAAmlkAXcIc2hhcGUtb2soAOTY+MMHAAR0eXBlAXcFU0hBUEUoAOTY+MMHAAZ6T3JkZXIBdwJhMCgA5Nj4wwcACXNoYXBlVHlwZQF3BHJlY3QoAOTY+MMHAAVjb2xvcgF3ByNlOGYwZmIoAOTY+MMHAAtib3JkZXJTdHlsZQF3BXNvbGlkKADk2PjDBwAEdGV4dAF3ACEA5Nj4wwcABHJlY3QBp+TY+MMHCAAIAOTY+MMHCQR2AgNrZXl3AXgDdmFsfawEdgIDa2V5dwF5A3ZhbH2kAXYCA2tleXcFd2lkdGgDdmFsfaACdgIDa2V5dwZoZWlnaHQDdmFsfZABh+TY+MMHAAEoAOTY+MMHDgJpZAF3CGxpbmUtYmFkKADk2PjDBw4EdHlwZQF3BExJTkUoAOTY+MMHDgZ6T3JkZXIBdwJhMSgA5Nj4wwcOBWNvbG9yAXcHIzRiNTU2MygA5Nj4wwcOC3N0cm9rZVdpZHRoAX0CKADk2PjDBw4IbGluZVR5cGUBdwhTVFJBSUdIVCgA5Nj4wwcOCnN0YXJ0QXJyb3cBdwRub25lKADk2PjDBw4IZW5kQXJyb3cBdwVhcnJvdygA5Nj4wwcOBHRleHQBdwAoAOTY+MMHDgl0ZXh0UmF0aW8BfD8AAAAoAOTY+MMHDgZwb2ludHMBdwRvb3BzIQDk2PjDBw4EcmVjdAGn5Nj4wwcaAAgA5Nj4wwcbBHYCA2tleXcBeAN2YWx9pAF2AgNrZXl3AXkDdmFsfaQBdgIDa2V5dwV3aWR0aAN2YWx9oAJ2AgNrZXl3BmhlaWdodAN2YWx9kAGH5Nj4wwcOASgA5Nj4wwcgAmlkAXcKbGluZS1taXhlZCgA5Nj4wwcgBHR5cGUBdwRMSU5FKADk2PjDByAGek9yZGVyAXcCYTIoAOTY+MMHIAVjb2xvcgF3ByM0YjU1NjMoAOTY+MMHIAtzdHJva2VXaWR0aAF9AigA5Nj4wwcgCGxpbmVUeXBlAXcIU1RSQUlHSFQoAOTY+MMHIApzdGFydEFycm93AXcEbm9uZSgA5Nj4wwcgCGVuZEFycm93AXcFYXJyb3coAOTY+MMHIAR0ZXh0AXcAKADk2PjDByAJdGV4dFJhdGlvAXw/AAAAKADk2PjDByAGcG9pbnRzAXUFdQJ9AH0AdQJ7f/gAAAAAAAB9CnUCfQp9FHcDYmFkdQJ9Hn0oIQDk2PjDByAEcmVjdAGn5Nj4wwcsAAgA5Nj4wwctBHYCA2tleXcBeAN2YWx9pAF2AgNrZXl3AXkDdmFsfZwDdgIDa2V5dwV3aWR0aAN2YWx9oAJ2AgNrZXl3BmhlaWdodAN2YWx9kAEB5Nj4wwcDCAEaASwB';

async function seedCorruptDoc(page: Page, docId: string): Promise<void> {
  await page.goto(`/?doc=seed-${Date.now()}`);
  await page.evaluate(
    async ({ docId, b64 }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(`spinth-doc:${docId}`);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(`spinth-doc:${docId}`, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('updates'))
            db.createObjectStore('updates', { autoIncrement: true });
          if (!db.objectStoreNames.contains('allupdates'))
            db.createObjectStore('allupdates', { autoIncrement: true });
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['updates'], 'readwrite');
          tx.objectStore('updates').add(bytes);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    { docId, b64: CORRUPT_LINE_DOC_B64 },
  );
}

async function boardSummary(
  page: Page,
): Promise<{ modelCount: number; vmTypes: string[]; quarantined: string[] }> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            modelCount: number;
            vmStates: Array<{ type: string }>;
            engine: { quarantinedIds: Set<string> };
          };
        };
      }
    ).__spinthDebug.__debug;
    return {
      modelCount: d.modelCount,
      vmTypes: d.vmStates.map((s) => s.type),
      quarantined: [...d.engine.quarantinedIds].sort(),
    };
  });
}

test('损坏 LINE 条目隔离：缺/非法 points 跳过，不阻塞画布初始化', async ({ page }) => {
  const docId = `e2e-corrupt-line-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await seedCorruptDoc(page, docId);
  await page.goto(`/?doc=${docId}`);
  await waitForSynced(page);

  await expect(page.getByText('画布初始化失败')).toHaveCount(0);
  await expect.poll(async () => (await boardSummary(page)).modelCount).toBe(1);
  const info = await boardSummary(page);
  expect(info.vmTypes).toEqual(['SHAPE']);
  expect(info.quarantined).toEqual(['line-bad', 'line-mixed']);
  expect(errors).toEqual([]);

  // 二次刷新仍稳定：隔离结果一致，不因坏条目反复失败
  await page.reload();
  await waitForSynced(page);
  await expect(page.getByText('画布初始化失败')).toHaveCount(0);
  const reloaded = await boardSummary(page);
  expect(reloaded.modelCount).toBe(1);
  expect(reloaded.quarantined).toEqual(['line-bad', 'line-mixed']);
  expect(errors).toEqual([]);

  await page.evaluate((id) => indexedDB.deleteDatabase(`spinth-doc:${id}`), docId);
});
