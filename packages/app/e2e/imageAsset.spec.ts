/** 资产服务 E2E（docs/02-data-and-storage/assets.md）：引用入库/objectURL 配平/GC */
import { expect, test } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';
import { imageState, persisted, PNG_B64 } from './helpers/imageProbeE2e';

test('资产服务：贴图入资产库——src 是 spinth-asset 引用非 data URL，文档体积塌缩', async ({
  page,
}) => {
  const docId = `e2e-asset-${Date.now()}`;
  await page.goto(`/?doc=${docId}`);
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __spinth?: { docState$: { getValue(): string } } };
      return !!w.__spinth && w.__spinth.docState$.getValue() === 'synced';
    },
    undefined,
    { timeout: 20_000 },
  );

  // 驱动 = 合成 paste 事件（与既有粘贴例同款——pasteImage 是组合根回调非 SDK 命令）
  await page.evaluate((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'asset-test.png', { type: 'image/png' }));
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { __spinthDebug: { __debug: { modelCount: number } } })
              .__spinthDebug.__debug.modelCount,
        ),
      { timeout: 15_000 },
    )
    .toBe(1);

  const src = await page.evaluate(() =>
    String(
      (
        window as unknown as {
          __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
        }
      ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.src ?? '',
    ),
  );
  expect(src).toMatch(/^spinth-asset:[0-9a-f]{64}$/); // 引用格式（sha256 hex）
  expect(src.length).toBeLessThan(100); // 文档内体积塌缩（短引用替代 KB 级内联 data URL）
  await persisted(page); // reload 前先落盘（写聚合窗口竞态，见 persisted 注释）

  // 刷新恢复：资产库持久（IndexedDB spinth-assets）+ 渲染命中（sprite 出现）
  await page.reload();
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __spinth?: { docState$: { getValue(): string } } };
      return !!w.__spinth && w.__spinth.docState$.getValue() === 'synced';
    },
    undefined,
    { timeout: 20_000 },
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
              }
            ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.src ?? '',
        ),
      { timeout: 15_000 },
    )
    .toMatch(/^spinth-asset:/);
  // 真渲染断言：sprite 已建非占位——只查 vmStates.length 会漏检图片链整体不可用
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
              }
            ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.hasSprite ?? false,
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  // e2e 卫生：清本例 doc 库（GC 全库扫描，防库数随回归次数累积）
  await page.evaluate((id) => {
    void indexedDB.deleteDatabase(`spinth-doc:${id}`);
  }, docId);
});

test('objectURL 配平回归：删图进保活持 1/1、到期归零 revoke；undo 恢复计数=1', async ({ page }) => {
  const docId = `e2e-refbal-${Date.now()}`;
  await page.goto(`/?doc=${docId}`);
  await waitForSynced(page);

  // 唯一 hash（尾部盐）——防共用 PNG 跨 doc 共享 blob 干扰计数判读
  const uniqueB64 = await page.evaluate((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length + 4);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    new DataView(bytes.buffer).setUint32(bin.length, Date.now() % 0xffffffff);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }, PNG_B64);
  await page.evaluate((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'refbal.png', { type: 'image/png' }));
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, uniqueB64);
  await expect.poll(async () => (await imageState(page)).count, { timeout: 8_000 }).toBe(1);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
              }
            ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.hasSprite ?? false,
        ),
      { timeout: 8_000 },
    )
    .toBe(true);

  const refs = (): Promise<{ refs: number; urls: number }> =>
    page.evaluate(() => {
      const store = (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              assetStore: {
                objectUrlRefs: Map<string, number>;
                objectUrls: Map<string, string>;
              };
            };
          };
        }
      ).__spinthDebug.__debug.assetStore;
      let refs = 0;
      for (const v of store.objectUrlRefs.values()) refs += v;
      return { refs, urls: store.objectUrls.size };
    });

  // 贴图渲染后：恰一组 URL 持有（该 hash 计数 1）
  let r = await refs();
  expect(r.refs).toBe(1);
  expect(r.urls).toBe(1);

  // 删除：纹理进入保活窗口——URL 仍被空闲条目持有（1/1，GC 持活闸门）
  await page.evaluate(() => {
    const w = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            selectedIds: string[];
            engine: { removeByIds(ids: string[]): void };
          };
        };
      }
    ).__spinthDebug;
    w.__debug.engine.removeByIds(w.__debug.selectedIds);
  });
  // 删除生效 + 保活持有（docs/02-data-and-storage/assets.md D1：租约随窗口）在同一次轮询内
  // 判定——拆两次往返时，CI 停顿跨过 5s 窗口会让 1/1 断言在到期后假红；
  // count 条件保留（未删除的 1/1 不得通过）
  await expect
    .poll(
      async () => {
        if ((await imageState(page)).count !== 0) return false;
        const r = await refs();
        return r.refs === 1 && r.urls === 1;
      },
      { timeout: 5_000 },
    )
    .toBe(true);
  // 窗口到期（5s + 余量）：计数归零且 URL revoke（不变式）
  await expect.poll(async () => (await refs()).refs, { timeout: 9_000 }).toBe(0);
  r = await refs();
  expect(r.urls).toBe(0);

  // undo 恢复：新 vm 重新持有（恰 1，非累加为 2）
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await imageState(page)).count, { timeout: 5_000 }).toBe(1);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
              }
            ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.hasSprite ?? false,
        ),
      { timeout: 8_000 },
    )
    .toBe(true);
  r = await refs();
  expect(r.refs).toBe(1);
  expect(r.urls).toBe(1);
  // e2e 卫生：清本例 doc 库
  await page.evaluate((id) => {
    void indexedDB.deleteDatabase(`spinth-doc:${id}`);
  }, docId);
});

test('资产 GC：删图 → 下会话启动清孤儿 blob', async ({ page }) => {
  const docId = `e2e-gc-${Date.now()}`;
  await page.goto(`/?doc=${docId}&assetMaint=1`); // 维护链专项开启（assetMaint 默认 DEV 关）
  await waitForSynced(page);

  // 尾部盐唯一化：内容寻址下共用 PNG 会跨 doc 共享 blob（正确行为）——
  // GC 断言须避开：PNG 解码器忽略 IEND 后字节，sha256 仍唯一
  const uniqueB64 = await page.evaluate((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length + 4);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    new DataView(bytes.buffer).setUint32(bin.length, Date.now() % 0xffffffff);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }, PNG_B64);

  await page.evaluate((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'gc-test.png', { type: 'image/png' }));
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, uniqueB64);
  await expect.poll(async () => (await imageState(page)).count, { timeout: 8_000 }).toBe(1);

  const src = await page.evaluate(() =>
    String(
      (
        window as unknown as {
          __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
        }
      ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'IMAGE')?.src ?? '',
    ),
  );
  expect(src).toMatch(/^spinth-asset:[0-9a-f]{64}$/);
  const hash = src.slice('spinth-asset:'.length);

  // 删除该图（文档引用归零；blob 仍在库——会话内 GC 已过点不跑，undo 也安全）
  await page.evaluate(() => {
    const w = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            selectedIds: string[];
            engine: { removeByIds(ids: string[]): void };
          };
        };
      }
    ).__spinthDebug;
    w.__debug.engine.removeByIds(w.__debug.selectedIds);
  });
  await expect.poll(async () => (await imageState(page)).count, { timeout: 5_000 }).toBe(0);
  await persisted(page); // 删除更新先落盘（否则 reload 后引用仍在，GC 不删）

  // reload → 启动维护链：GC 清孤儿（唯一 hash 他 doc 不引用）
  await page.reload();
  await waitForSynced(page);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __spinthDebug: { __debug: { lastAssetMaintenance: { removed: number } | null } };
              }
            ).__spinthDebug.__debug.lastAssetMaintenance?.removed ?? -1,
        ),
      { timeout: 20_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // 精确断言：该 hash 行已从 spinth-assets 消失
  const exists = await page.evaluate(async (h) => {
    const db = (await new Promise((res, rej) => {
      const r = indexedDB.open('spinth-assets');
      r.onsuccess = (): void => res(r.result);
      r.onerror = (): void => rej(r.error);
    })) as IDBDatabase;
    const got = await new Promise((res) => {
      const q = db.transaction('assets', 'readonly').objectStore('assets').getKey(h);
      q.onsuccess = (): void => res(q.result);
    });
    db.close();
    return got !== undefined;
  }, hash);
  expect(exists).toBe(false);
  // e2e 卫生：清本例 doc 库（GC 全库扫描，防库数随回归次数累积）
  await page.evaluate((id) => {
    void indexedDB.deleteDatabase(`spinth-doc:${id}`);
  }, docId);
});
