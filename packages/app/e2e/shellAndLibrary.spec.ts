import { expect, test } from '@playwright/test';
import { openBoard } from './helpers/layoutE2e';

/** 壳层交互：全屏画布、行内标题、D 图表库、缩放预设、? 快捷键速查。 */

async function debugState(page: Parameters<typeof openBoard>[0]) {
  return page.evaluate(() => ({
    cursorMode: (
      window as unknown as { __spinth: { cursorMode$: { getValue(): string } } }
    ).__spinth.cursorMode$.getValue(),
    modelCount: (window as unknown as { __spinthDebug: { __debug: { modelCount: number } } })
      .__spinthDebug.__debug.modelCount,
  }));
}

test('全屏画布与行内画布标题持久化', async ({ page }) => {
  const docId = 'e2e-shell-title-' + Date.now();
  await openBoard(page, docId);
  const canvas = page.locator('canvas').first();
  expect((await canvas.boundingBox())!.y).toBe(0);

  await page.locator('header button[aria-label="编辑画布标题"]').click();
  const input = page.locator('input[aria-label="画布标题"]');
  await input.fill('设计评审');
  await input.press('Enter');
  await expect(page.locator('header button[aria-label="编辑画布标题"]')).toHaveText('设计评审');
  expect(
    await page.evaluate((id) => {
      const raw = localStorage.getItem('spinth.boards.v1');
      const list = raw ? (JSON.parse(raw) as Array<{ docId: string; title: string }>) : [];
      return list.find((b) => b.docId === id)?.title ?? null;
    }, docId),
  ).toBe('设计评审');
  await expect(page).toHaveTitle('设计评审 · spinth');

  await page.reload();
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __spinth?: { docState$: { getValue(): string } } };
      return !!w.__spinth && w.__spinth.docState$.getValue() === 'synced';
    },
    undefined,
    { timeout: 20_000 },
  );
  await expect(page.locator('header button[aria-label="编辑画布标题"]')).toHaveText('设计评审');

  await page.locator('header button[aria-label="编辑画布标题"]').click();
  const input2 = page.locator('input[aria-label="画布标题"]');
  await input2.fill('草稿');
  await input2.press('Escape');
  await expect(page.locator('header button[aria-label="编辑画布标题"]')).toHaveText('设计评审');
});

test('Tooltip Portal：底坞上方、顶部岛下方且不撑滚动条', async ({ page }) => {
  await openBoard(page, 'e2e-shell-tip-' + Date.now());
  const dock = page.locator('[data-spinth-toolbar]');
  const dockBtn = dock.getByRole('button', { name: '选择 (V)' });
  await dockBtn.hover();
  const tip = page.locator('[data-spinth-tooltip]');
  await expect(tip).toBeVisible();
  const dBox = (await dock.boundingBox())!;
  const tBox = (await tip.boundingBox())!;
  expect(tBox.y + tBox.height).toBeLessThanOrEqual(dBox.y);
  expect(tBox.x).toBeGreaterThanOrEqual(0);
  expect(tBox.y).toBeGreaterThanOrEqual(0);
  expect(tBox.x + tBox.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  const scroll = await dock.evaluate((el) => ({
    sh: el.scrollHeight,
    ch: el.clientHeight,
    sw: el.scrollWidth,
    cw: el.clientWidth,
  }));
  expect(scroll.sh).toBeLessThanOrEqual(scroll.ch + 1);
  expect(scroll.sw).toBeLessThanOrEqual(scroll.cw + 1);

  const theme = page.locator('header button[aria-label^="切换到"]');
  await theme.hover();
  const topTip = page.locator('[data-spinth-tooltip]');
  await expect(topTip).toBeVisible();
  const bBox = (await theme.boundingBox())!;
  const topBox = (await topTip.boundingBox())!;
  expect(topBox.y).toBeGreaterThanOrEqual(bBox.y + bBox.height);
  expect(topBox.y).toBeGreaterThanOrEqual(0);
  expect(topBox.x + topBox.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('D / 图表库搜索 → BPMN 网关并可创建', async ({ page }) => {
  await openBoard(page, 'e2e-shell-library-' + Date.now());
  await page.locator('#stage-container').focus();
  await page.keyboard.press('d');
  const panel = page.locator('#spinth-diagram-library');
  await expect(panel).toBeVisible();
  const groups = panel.locator('button[aria-expanded]');
  await expect(groups).toHaveCount(7);
  for (const expanded of await groups.evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-expanded')),
  )) {
    expect(expanded).toBe('false');
  }
  const search = panel.locator('input[aria-label="搜索图元"]');
  await search.fill('网关');
  await expect(panel.getByRole('button', { name: /BPMN 2\.0/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(panel.getByRole('button', { name: '排他网关' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '并行网关' })).toBeVisible();
  await panel.getByRole('button', { name: '排他网关' }).click();
  expect((await debugState(page)).cursorMode).toBe('bpmn');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('[data-spinth-library-toggle]')).toBeFocused();

  await page.mouse.click(760, 320);
  await expect.poll(async () => (await debugState(page)).modelCount).toBeGreaterThan(0);
});

test('图表库不抢搜索焦点；Esc 分层关闭', async ({ page }) => {
  await openBoard(page, 'e2e-shell-library-focus-' + Date.now());
  await page.locator('#stage-container').focus();
  await page.keyboard.press('d');
  const panel = page.locator('#spinth-diagram-library');
  await expect(panel).toBeVisible();
  const search = panel.locator('input[aria-label="搜索图元"]');
  await panel.getByRole('button', { name: /BPMN 2\.0/ }).click();
  await panel.getByRole('button', { name: '排他网关' }).click();
  await page.mouse.click(760, 320);
  await expect.poll(async () => (await debugState(page)).modelCount).toBeGreaterThan(0);
  expect(await search.evaluate((el) => el === document.activeElement)).toBe(false);
  await page.keyboard.press('r');
  expect((await debugState(page)).cursorMode).toBe('shape');

  await panel.getByRole('button', { name: '排他网关' }).click();
  await page.keyboard.press('Shift+Slash');
  const modal = page.locator('[data-spinth-shortcut-modal]');
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(panel).toBeVisible();
  // 模态关闭后焦点回缩放岛按钮；回画布后第一次 Esc 先退 bpmn 工具，抽屉仍保持
  await page.locator('#stage-container').focus();
  await page.keyboard.press('Escape');
  expect((await debugState(page)).cursorMode).toBe('cursor');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('缩放预设菜单 200% / 100% / 网格吸附', async ({ page }) => {
  await openBoard(page, 'e2e-shell-zoom-' + Date.now());
  const percent = page.locator('[data-spinth-zoom] button[aria-haspopup="menu"]');
  await percent.click();
  const menu = page.locator('[data-spinth-zoom-menu]');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: '200%' }).click();
  await expect(percent).toHaveText('200%');

  await percent.click();
  await menu.getByRole('menuitem', { name: '100%' }).click();
  await expect(percent).toHaveText('100%');

  await percent.click();
  const grid = menu.getByRole('menuitemcheckbox', { name: /网格吸附/ });
  await expect(grid).toHaveAttribute('aria-checked', 'false');
  await grid.click();
  await expect(menu).toBeVisible();
  await expect(grid).toHaveAttribute('aria-checked', 'true');
});

test('? 快捷键弹窗阻断画布热键，Escape 关闭回焦', async ({ page }) => {
  await openBoard(page, 'e2e-shell-help-' + Date.now());
  await page.locator('#stage-container').focus();
  await page.keyboard.press('Shift+Slash');
  const modal = page.locator('[data-spinth-shortcut-modal]');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('快捷键速查');
  await page.keyboard.press('r');
  expect((await debugState(page)).cursorMode).toBe('cursor');
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(page.locator('[data-spinth-help-toggle]')).toBeFocused();
});
