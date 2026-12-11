import { expect, test } from '@playwright/test';
import { openBoardDoc, waitForSynced } from './helpers/boardE2e';

const modelCount = (page: Parameters<typeof openBoardDoc>[0]) =>
  page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { modelCount: number } } }).__spinthDebug
        .__debug.modelCount,
  );

test('空画布 6 类模板：落库、空提示隐藏、一步撤销与工具透传', async ({ page }) => {
  await openBoardDoc(page, 'e2e-template-' + Date.now());
  const hint = page.locator('[data-spinth-empty-hint]');
  await expect(hint).toBeVisible();

  await page.locator('[data-spinth-template="flowchart"]').click();
  await expect.poll(async () => modelCount(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(hint).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => modelCount(page), { timeout: 10_000 }).toBe(0);
  await expect(hint).toBeVisible();

  await page.locator('[data-spinth-template="mindmap"]').click();
  await expect.poll(async () => modelCount(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => modelCount(page)).toBe(0);

  // 创作工具态模板卡透传：S 点击画布中心必须建便签，不被卡片吞掉
  await page.keyboard.press('s');
  await page.mouse.click(720, 450);
  await expect.poll(async () => modelCount(page), { timeout: 10_000 }).toBe(1);
});

test('我的画布：重命名/切换/非当前删除/当前删除', async ({ page }) => {
  const id = 'e2e-boards-' + Date.now();
  await openBoardDoc(page, id);
  await page.locator('header button[aria-label="编辑画布标题"]').click();
  await page.locator('input[aria-label="画布标题"]').fill('画布一');
  await page.locator('input[aria-label="画布标题"]').press('Enter');

  await page.locator('button[aria-label="我的画布"]').click();
  const drawer = page.locator('[data-spinth-boards-drawer]');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('画布一');

  await drawer.getByRole('button', { name: '新建空白画布' }).click();
  await page.waitForURL((u) => u.searchParams.get('doc') !== id);
  await waitForSynced(page);
  const second = new URL(page.url()).searchParams.get('doc')!;

  await page.locator('button[aria-label="我的画布"]').click();
  await expect(drawer).toContainText('画布一');
  await drawer.getByText('画布一', { exact: true }).click();
  await page.waitForURL((u) => u.searchParams.get('doc') === id);
  await waitForSynced(page);
  await expect(page.locator('header button[aria-label="编辑画布标题"]')).toHaveText('画布一');

  // 非当前删除：删掉刚建的空白画布
  await page.locator('button[aria-label="我的画布"]').click();
  const row = drawer.locator('li', { hasText: second });
  await row.getByRole('button', { name: '删除' }).click();
  await row.getByRole('button', { name: '确认删除' }).click();
  await expect(row).toHaveCount(0);

  // 当前删除：释放 Board 后删除并自动跳转
  const currentRow = drawer.locator('li', { hasText: id });
  await currentRow.getByRole('button', { name: '删除' }).click();
  await currentRow.getByRole('button', { name: '确认删除' }).click();
  await page.waitForURL((u) => u.searchParams.get('doc') !== id, { timeout: 15_000 });
  await waitForSynced(page);
  await page.locator('button[aria-label="我的画布"]').click();
  await expect(drawer).not.toContainText(id);
});
