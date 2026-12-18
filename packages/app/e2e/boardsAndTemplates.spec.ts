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
  await expect(hint).toContainText('D 图表库');
  await expect(hint).not.toContainText('M 脑图');
  const panelBox = await hint.locator('div').first().boundingBox();
  const toolbarBox = await page.locator('[role="toolbar"]').first().boundingBox();
  expect(panelBox).not.toBeNull();
  expect(toolbarBox).not.toBeNull();
  expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(toolbarBox!.y + 0.5);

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

  const drawer = page.locator('[data-spinth-boards-drawer]');
  await expect(drawer).toHaveCount(0);
  await page.locator('button[aria-label="我的画布"]').click();
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('画布一');

  const titleButton = page.locator('header button[aria-label="编辑画布标题"]');
  await drawer.locator('li', { hasText: id }).getByRole('button', { name: '重命名' }).click();
  const rename = drawer.getByRole('textbox', { name: '重命名画布' });
  await rename.fill('临时标题');
  await rename.press('Escape');
  await expect(drawer).toBeVisible();
  await expect(rename).toHaveCount(0);
  await expect(titleButton).toHaveText('画布一');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('button[aria-label="我的画布"]')).toBeFocused();
  await page.locator('button[aria-label="我的画布"]').click();
  await expect(drawer).toBeVisible();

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

test('刷新画布保持内容居中（恢复视口 + 无记录首次打开自动居中，不落回左上角）', async ({
  page,
}) => {
  const id = 'e2e-vp-center-' + Date.now();
  await openBoardDoc(page, id);

  // 应用流程图模板（原始世界坐标左上在 x=80, y=140；applyTemplate 会 zoomToFit 居中）
  await page.locator('[data-spinth-template="flowchart"]').click();
  await expect.poll(async () => modelCount(page), { timeout: 15_000 }).toBeGreaterThan(0);

  // 读取内容屏幕中心与视口中心的偏差（等 zoomToFit 200ms 动画 + 防抖落盘收尾）
  const contentCenterDelta = () =>
    page.evaluate(() => {
      const pub = (
        window as unknown as {
          __spinth: {
            toScreenPoint(p: { x: number; y: number }): { x: number; y: number };
          };
        }
      ).__spinth;
      const dbg = (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              vmStates: Array<{
                type: string;
                x?: number;
                y?: number;
                width?: number;
                height?: number;
              }>;
            };
          };
        }
      ).__spinthDebug.__debug;
      const boxes = dbg.vmStates.filter(
        (v) =>
          typeof v.x === 'number' &&
          typeof v.y === 'number' &&
          typeof v.width === 'number' &&
          typeof v.height === 'number' &&
          v.width > 0 &&
          v.height > 0,
      );
      const minX = Math.min(...boxes.map((b) => b.x!));
      const minY = Math.min(...boxes.map((b) => b.y!));
      const maxX = Math.max(...boxes.map((b) => b.x! + b.width!));
      const maxY = Math.max(...boxes.map((b) => b.y! + b.height!));
      const screenCenter = pub.toScreenPoint({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
      const stage = document.getElementById('stage-container')!.getBoundingClientRect();
      return {
        dx: Math.abs(screenCenter.x - stage.width / 2),
        dy: Math.abs(screenCenter.y - stage.height / 2),
      };
    });

  await expect
    .poll(async () => (await contentCenterDelta()).dx, { timeout: 5_000 })
    .toBeLessThan(60);
  await expect
    .poll(async () => (await contentCenterDelta()).dy, { timeout: 5_000 })
    .toBeLessThan(60);

  // 1. 刷新页面：恢复持久化的居中视口，不掉回左上角
  await page.waitForTimeout(350);
  await page.reload();
  await waitForSynced(page);
  const afterReload = await contentCenterDelta();
  expect(afterReload.dx).toBeLessThan(60);
  expect(afterReload.dy).toBeLessThan(60);

  // 2. 清除本地视口记录再刷新（模拟存量旧画布 / 导入新画布首次打开）：自动居中
  await page.evaluate((docId) => localStorage.removeItem('spinth:vp:' + docId), id);
  await page.reload();
  await waitForSynced(page);
  const afterFallback = await contentCenterDelta();
  expect(afterFallback.dx).toBeLessThan(60);
  expect(afterFallback.dy).toBeLessThan(60);

  // 3. 把视口拖到远离全部内容的空白区 (9000, 9000) 后刷新：发现视口里没东西，自动定位到最大内容并居中
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { panToWorld(x: number, y: number): void } }
    ).__spinth.panToWorld(9000, 9000);
  });
  await page.waitForTimeout(250);
  await page.reload();
  await waitForSynced(page);
  const afterVoidReload = await contentCenterDelta();
  expect(afterVoidReload.dx).toBeLessThan(60);
  expect(afterVoidReload.dy).toBeLessThan(60);
});
