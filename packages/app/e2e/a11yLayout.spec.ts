import { expect, test, type Page } from '@playwright/test';
import {
  ZOOM_200,
  assertNoTextClip,
  boxWithin,
  minTarget,
  noDocHScroll,
  openBoard,
} from './helpers/layoutE2e';

/**
 * WCAG 1.4.4 桌面缩放布局矩阵（docs/05-ui-and-platform/typography-and-a11y.md）。
 * 断言纪律：data-spinth-* 定位、boundingBox 实测、独立 test.use 视口。
 * 工具坞内部横向滚动属于工具栏自身的可滚动区域——页面级仍断言无二维滚动；
 * #stage-container 豁免（白板内容必须二维布局才有意义）。
 */

async function drawShape(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.keyboard.press('r');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press('v'); // 回选择工具：保持选中 + 右键菜单 modeGuard 放行
  await page.waitForTimeout(200);
}

test.describe('Z1 720×450（页面缩放 200% 代理，WCAG 1.4.4）', () => {
  test.use({ viewport: ZOOM_200 });

  test('Z1-a 壳层与面板：四角悬浮岛/工具坞/项目菜单/存储面板四边在视口', async ({ page }) => {
    await openBoard(page, `e2e-z1a-${Date.now()}`);
    const header = page.locator('header');
    await expect(header.locator('[data-spinth-island="top-left"]')).toBeVisible();
    await expect(header.locator('[data-spinth-island="top-right"]')).toBeVisible();
    // 顶部岛按钮 ≥24×24 且在视口内（钳制后不越界）
    const btns = header.locator('button');
    const n = await btns.count();
    for (let i = 0; i < n; i++) {
      await boxWithin(btns.nth(i), ZOOM_200, 0);
      await minTarget(btns.nth(i));
    }
    await boxWithin(page.locator('[data-spinth-island="top-left"]'), ZOOM_200, 0);
    await boxWithin(page.locator('[data-spinth-island="top-right"]'), ZOOM_200, 0);
    const toolbar = page.locator('[data-spinth-toolbar]');
    await boxWithin(toolbar, ZOOM_200, 0);
    const toolbarOverflow = await toolbar.evaluate((el) => ({
      overflowY: getComputedStyle(el).overflowY,
      scrollH: el.scrollHeight,
      clientH: el.clientHeight,
    }));
    expect(toolbarOverflow.overflowY).toBe('hidden');
    expect(toolbarOverflow.scrollH).toBeLessThanOrEqual(toolbarOverflow.clientH + 1);
    await boxWithin(page.locator('[data-spinth-history]'), ZOOM_200, 0);
    await boxWithin(page.locator('[data-spinth-zoom]'), ZOOM_200, 0);
    await noDocHScroll(page);
    // 项目菜单：打开后四边在视口（pad 8）、面板可滚
    await page.click('[data-spinth-project-menu]');
    const pm = page.locator('[data-spinth-project-menu-panel]');
    await expect(pm).toBeVisible();
    await boxWithin(pm, ZOOM_200, 8);
    await page.click('[data-spinth-project-menu]');
    // 存储面板同口径
    await page.click('[data-spinth-storage-button]');
    const sp = page.locator('#spinth-storage-panel');
    await expect(sp).toBeVisible();
    await boxWithin(sp, ZOOM_200, 8);
  });

  test('Z1-b 二级菜单/右键菜单/操作栏/空画布提示不越界', async ({ page }) => {
    await openBoard(page, `e2e-z1b-${Date.now()}`);
    // 空画布提示（450 高下的回归面）
    await boxWithin(page.locator('[data-spinth-empty-hint]'), ZOOM_200, 0);
    // 二级菜单（r 激活形状）：面板四边在视口（pad 8）、顶边不低于顶栏下缘
    await page.keyboard.press('r');
    const flyout = page.locator('[data-spinth-tool-flyout]');
    await expect(flyout).toBeVisible();
    await boxWithin(flyout, ZOOM_200, 8);
    // 右键菜单只在 cursor 模式开（core modeGuard）——先切回选择工具；
    // 右下角开（翻转 + clamp 生效面）
    await page.keyboard.press('v');
    await page.mouse.click(ZOOM_200.width - 12, ZOOM_200.height - 12, { button: 'right' });
    await boxWithin(page.locator('[data-spinth-context-menu]'), ZOOM_200, 8);
    await page.keyboard.press('Escape');
    // 操作栏：画一个形状（选中保持；drawShape 自带 r/v 切换）
    await drawShape(page, { x: 200, y: 150 }, { x: 360, y: 260 });
    await boxWithin(page.locator('[data-spinth-action-bar]'), ZOOM_200, 0);
  });
});

test.describe('Z2 1440×900 + html font-size 200%（纯文本缩放补充护栏）', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Z2 rem 文本放大：可访问名非空、提示不裁字、坞不出视口', async ({ page }) => {
    await openBoard(page, `e2e-z2-${Date.now()}`);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(100);
    // 顶栏按钮可访问名非空（px/rem 混用下名称不依赖字号）
    const btns = page.locator('header button');
    const n = await btns.count();
    expect(n).toBeGreaterThan(3);
    for (let i = 0; i < n; i++) {
      await expect(btns.nth(i)).toHaveAccessibleName(/\S/);
    }
    // 空画布提示（text-sm/text-xs 均 rem）：放大后不裁字
    const hint = page.locator('[data-spinth-empty-hint]');
    await assertNoTextClip(hint.locator('p').first());
    await assertNoTextClip(hint.locator('p').nth(1));
    // 工具坞仍不压出视口、页面无横滚
    await boxWithin(page.locator('[data-spinth-toolbar]'), { width: 1440, height: 900 }, 0);
    await noDocHScroll(page);
  });
});
