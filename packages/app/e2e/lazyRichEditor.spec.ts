import { expect, test, type Page } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';
import {
  cursorMode,
  holdRichEditorModule,
  modelCount,
  targetId,
} from './helpers/lazyEditorE2e';

/**
 * 富文本内核加载窗口（R1）：路由扣住模块，begin 已登记但编辑器未 attach。
 * 窗口内输入必须被闸门拦住；放行后要么正常 attach，要么按退出语义收口。
 */
async function createPendingText(page: Page) {
  const hold = await holdRichEditorModule(page);
  await page.goto('/?doc=e2e-lazy-' + Date.now());
  await waitForSynced(page);
  await page.keyboard.press('t');
  const canvas = page.locator('canvas').first();
  await canvas.click({ position: { x: 560, y: 300 } });
  await hold.waitForRequest();
  await expect.poll(() => modelCount(page)).toBe(1);
  await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toHaveCount(0);
  return hold;
}

test('加载窗口：Backspace/Delete 不删目标，放行后编辑器正常出现', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect.poll(() => modelCount(page)).toBe(1);
    await hold.release();
    await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toHaveCSS(
      'opacity',
      '1',
    );
    await expect.poll(() => modelCount(page)).toBe(1);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});

test('加载窗口：工具字母键不切工具', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    const before = await cursorMode(page);
    await page.keyboard.press('r');
    await page.keyboard.press('v');
    expect(await cursorMode(page)).toBe(before);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});

test('加载窗口：Cmd/Ctrl+V 不粘贴建件', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'lazy-paste-should-not-create');
      document.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
      );
    });
    await expect.poll(() => modelCount(page)).toBe(1);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});

test('加载窗口：Esc 退出会话，空 TEXT 按空文本策略删除', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    await page.keyboard.press('Escape');
    await expect.poll(() => modelCount(page)).toBe(0);
    await hold.release();
    await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toHaveCount(0);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});

test('加载窗口：点空白退出，放行后不 attach、不抢焦点', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    const canvas = page.locator('canvas').first();
    await canvas.click({ position: { x: 300, y: 520 } });
    await expect.poll(() => modelCount(page)).toBe(0);
    await hold.release();
    await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toHaveCount(0);
    const activeEditable = await page.evaluate(
      () => (document.activeElement as HTMLElement | null)?.isContentEditable ?? false,
    );
    expect(activeEditable).toBe(false);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});

test('加载窗口：API 删除目标后放行不 attach、无残留 DOM', async ({ page }) => {
  const hold = await createPendingText(page);
  try {
    const id = await targetId(page);
    await page.evaluate((target) => {
      (
        window as unknown as {
          __spinthDebug: { __debug: { engine: { removeByIds(ids: string[]): void } } };
        }
      ).__spinthDebug.__debug.engine.removeByIds([target]);
    }, id);
    await expect.poll(() => modelCount(page)).toBe(0);
    await hold.release();
    await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toHaveCount(0);
  } finally {
    await hold.release();
    await hold.unroute();
  }
});
