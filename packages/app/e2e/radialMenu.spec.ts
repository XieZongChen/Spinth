import { expect, test } from '@playwright/test';
import { openBoard } from './helpers/layoutE2e';

/** 同心圆组件轮盘端到端链路：W + 左键唤起 → 跨圈选定第 2/3 圈子项 → 松开 W 原地创建落库。 */

async function readBoardSummary(page: Parameters<typeof openBoard>[0]) {
  return page.evaluate(() => {
    const w = window as unknown as {
      __spinth: { cursorMode$: { getValue(): string } };
      __spinthDebug: {
        __debug: {
          modelCount: number;
          getAllModels?: () => Array<{ type: string; shapeType?: string }>;
        };
      };
    };
    return {
      cursorMode: w.__spinth.cursorMode$.getValue(),
      modelCount: w.__spinthDebug.__debug.modelCount,
      models: w.__spinthDebug.__debug.getAllModels?.() ?? [],
    };
  });
}

test('按住 W + 左键唤起轮盘，切至基础形状第 3 圈激活并松开 W 原地创建', async ({ page }) => {
  await openBoard(page, 'e2e-radial-create-' + Date.now());
  await page.locator('#stage-container').focus();

  // 按住 W + 画布左键点击唤起轮盘
  await page.keyboard.down('KeyW');
  await page.mouse.move(620, 420);
  await page.mouse.down({ button: 'left' });
  await page.mouse.up({ button: 'left' });

  const dialog = page.locator('[data-spinth-radial-menu]');
  await expect(dialog).toBeVisible();

  // 松开 W，轮盘保持点击展开态；默认展示常用白板（9 项仅第 2 圈）
  await page.keyboard.up('KeyW');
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

test('按住 W + 左键拖选释放与 Esc 取消，且 ? 速查展示轮盘快捷键', async ({ page }) => {
  await openBoard(page, 'e2e-radial-cancel-' + Date.now());
  await page.locator('#stage-container').focus();

  // 唤起后按 Esc 取消，不改工具且零落库
  await page.keyboard.down('KeyW');
  await page.mouse.click(560, 400);
  await page.keyboard.up('KeyW');
  const dialog = page.locator('[data-spinth-radial-menu]');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const afterEsc = await readBoardSummary(page);
  expect(afterEsc.cursorMode).toBe('cursor');
  expect(afterEsc.modelCount).toBe(0);

  // 快捷键速查包含 W + 左键词条
  await page.keyboard.press('?');
  const modal = page.locator('[data-spinth-shortcut-modal]');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('组件轮盘菜单');
});
