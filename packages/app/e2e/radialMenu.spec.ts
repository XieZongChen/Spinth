import { expect, test } from '@playwright/test';
import { openBoard } from './helpers/layoutE2e';

/** 同心圆组件轮盘端到端链路：单按 W 原地唤起 → 跨圈选定第 2/3 圈子项 → 原地左键点击创建落库。 */

async function readBoardSummary(page: Parameters<typeof openBoard>[0]) {
  return page.evaluate(() => {
    const w = window as unknown as {
      __spinth: { cursorMode$: { getValue(): string } };
      __spinthDebug: { __debug: { modelCount: number } };
    };
    return {
      cursorMode: w.__spinth.cursorMode$.getValue(),
      modelCount: w.__spinthDebug.__debug.modelCount,
    };
  });
}

test('单按 W 在指针处唤起轮盘，切至基础形状第 3 圈激活并原地点击创建', async ({ page }) => {
  await openBoard(page, 'e2e-radial-create-' + Date.now());
  await page.locator('#stage-container').focus();

  // 指针移至目标位置，单按 W 原地弹出轮盘
  await page.mouse.move(620, 420);
  await page.keyboard.press('KeyW');

  const dialog = page.locator('[data-spinth-radial-menu]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-radial-ring="ring2"]')).toHaveCount(9);
  await expect(dialog.locator('[data-radial-ring="ring3"]')).toHaveCount(0);

  // 指针移入第 1 圈 45°（基础形状），首次从中心跨入即展开 10 + 10 双外圈
  await page.mouse.move(620 + 35, 420 - 35);
  await expect(dialog.locator('[data-radial-ring="ring2"]')).toHaveCount(10);
  await expect(dialog.locator('[data-radial-ring="ring3"]')).toHaveCount(10);

  // 点击第 3 圈溢出项（上三角），激活 shape:triangle-up 并关闭轮盘
  await dialog.locator('[data-radial-btn="shape:type:triangle-up"]').click();
  await expect(dialog).toHaveCount(0);

  const afterPick = await readBoardSummary(page);
  expect(afterPick.cursorMode).toBe('shape');
  expect(afterPick.modelCount).toBe(0);

  // 原地左键点击画布创建出刚才激活的图形
  await page.mouse.click(620, 420);
  await expect.poll(async () => (await readBoardSummary(page)).modelCount).toBe(1);
});

test('再按 W 与点击 2 圈外围空白均可关闭轮盘，且 ? 速查展示 W 快捷键', async ({ page }) => {
  await openBoard(page, 'e2e-radial-dismiss-' + Date.now());
  await page.locator('#stage-container').focus();

  // 1. 单按 W 唤起 → 再按 W 关闭
  await page.mouse.move(560, 400);
  await page.keyboard.press('KeyW');
  const dialog = page.locator('[data-spinth-radial-menu]');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('KeyW');
  await expect(dialog).toHaveCount(0);

  // 2. 唤起 2 圈常用白板（外径 116px），点击 320×320 SVG 内部空白角区（距圆心 ~145px）应穿透关闭
  await page.mouse.move(560, 400);
  await page.keyboard.press('KeyW');
  await expect(dialog).toBeVisible();
  await page.mouse.click(560 + 105, 400 + 105);
  await expect(dialog).toHaveCount(0);

  const afterDismiss = await readBoardSummary(page);
  expect(afterDismiss.cursorMode).toBe('cursor');
  expect(afterDismiss.modelCount).toBe(0);

  // 3. 快捷键速查包含 W 词条
  await page.keyboard.press('?');
  const modal = page.locator('[data-spinth-shortcut-modal]');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('组件轮盘菜单');
});
