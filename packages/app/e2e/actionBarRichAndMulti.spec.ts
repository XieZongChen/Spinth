import { expect, test, type Page } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';
import { centerOf, textOf } from './helpers/textProbeE2e';

/** 列表项几何：li 与首段 p 必须同一行盒（::before 前缀，而不是独立 marker 行） */
async function listGeometry(page: Page, listSelector: string, index = 0) {
  return page
    .locator(`${listSelector} > li`)
    .nth(index)
    .evaluate((li) => {
      const p = li.querySelector(':scope > p') as HTMLElement | null;
      const lr = li.getBoundingClientRect();
      const pr = p?.getBoundingClientRect() ?? lr;
      return {
        liTop: lr.top,
        liHeight: lr.height,
        pTop: pr.top,
        pHeight: pr.height,
        listStyle: getComputedStyle(li.parentElement!).listStyleType,
        pMargin: p ? getComputedStyle(p).marginTop : 'missing',
        before: p ? getComputedStyle(p, '::before').content : 'missing',
      };
    });
}

function expectSameLine(g: Awaited<ReturnType<typeof listGeometry>>): void {
  expect(Math.abs(g.pTop - g.liTop)).toBeLessThanOrEqual(2);
  expect(g.liHeight).toBeLessThanOrEqual(g.pHeight + 2);
  expect(g.listStyle).toBe('none');
  expect(g.pMargin).toBe('0px');
}

/** Batch 5：ActionBar 内联富文本格式条 + 多选公共样式批量写回/一步撤销。 */

test('内联富文本：点格式条不退出编辑，B/I/U/S/列表落 HTML 并保留选区', async ({ page }) => {
  await page.goto(`/?doc=e2e-rich-${Date.now()}`);
  await waitForSynced(page);
  await page.keyboard.press('t');
  const canvas = page.locator('canvas').first();
  await canvas.click({ position: { x: 620, y: 320 } });
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(editor).toHaveCSS('opacity', '1');
  await editor.focus();
  await page.keyboard.type('格式测试');
  await editor.press('ControlOrMeta+a');
  const rich = page.locator('[data-spinth-rich-controls]');
  await expect(rich).toBeVisible();
  const bar = page.locator('[data-spinth-action-bar]');
  const barBox = (await bar.boundingBox())!;
  expect(barBox.x).toBeGreaterThanOrEqual(0);
  expect(barBox.x + barBox.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await rich.getByRole('button', { name: '加粗' }).click();
  await expect(editor).toHaveCSS('opacity', '1');
  await expect(rich.getByRole('button', { name: '加粗' })).toHaveAttribute('aria-pressed', 'true');
  await rich.getByRole('button', { name: '斜体' }).click();
  await rich.getByRole('button', { name: '下划线' }).click();
  await rich.getByRole('button', { name: '删除线' }).click();
  const html = await editor.innerHTML();
  expect(html).toContain('<strong>');
  expect(html).toContain('<em>');
  expect(html).toContain('<u>');
  expect(html).toContain('<s>');
  await rich.getByRole('button', { name: '无序列表' }).click();
  expect(await editor.innerHTML()).toContain('<ul>');
  // 编辑态列表与 PIXI 行内 '• ' 前缀对齐：::before 与首行同一行盒
  const bulletGeom = await listGeometry(page, '#spinth-text-layer ul');
  expectSameLine(bulletGeom);
  expect(bulletGeom.before).toContain('•');

  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  const persisted = () => textOf(page, 'TEXT');
  await expect
    .poll(async () => (await persisted()) ?? '', { timeout: 5_000 })
    .toContain('<strong>');
  const savedHtml = (await persisted()) ?? '';
  expect(savedHtml).toContain('<strong>');
  expect(savedHtml).toContain('<em>');
  expect(savedHtml).toContain('<u>');
  expect(savedHtml).toContain('<s>');
  expect(savedHtml).toContain('<ul>');

  // 列表是最后一笔，等防抖持久化落盘再 reload，避免只恢复早先 marks
  await page.waitForTimeout(500);
  await page.waitForFunction(
    () =>
      (
        window as unknown as { __spinth: { persistState$: { getValue(): string } } }
      ).__spinth.persistState$.getValue() === 'saved',
    undefined,
    { timeout: 10_000 },
  );
  await page.reload();
  await waitForSynced(page);
  await expect.poll(async () => (await persisted()) ?? '', { timeout: 5_000 }).toContain('<ul>');
});

test('编辑态点 ActionBar 删除：图元、编辑器与格式条全部清场', async ({ page }) => {
  await page.goto(`/?doc=e2e-rich-delete-${Date.now()}`);
  await waitForSynced(page);
  await page.keyboard.press('t');
  const canvas = page.locator('canvas').first();
  await canvas.click({ position: { x: 620, y: 320 } });
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(editor).toHaveCSS('opacity', '1');
  await page.keyboard.type('待删除');
  await page.locator('[data-spinth-action-bar] button[aria-label="删除"]').click();
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            (window as unknown as { __spinthDebug: { __debug: { modelCount: number } } })
              .__spinthDebug.__debug.modelCount,
        ),
      { timeout: 5_000 },
    )
    .toBe(0);
  await expect(editor).toHaveCount(0);
  await expect(page.locator('[data-spinth-rich-controls]')).toHaveCount(0);
});

test('多选 3 便签统一改色 + 一次 undo 全部还原', async ({ page }) => {
  await page.goto(`/?doc=e2e-multi-style-${Date.now()}`);
  await waitForSynced(page);
  const canvas = page.locator('canvas').first();
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  for (const x of [420, 600, 780]) {
    await page.keyboard.press('s');
    await canvas.click({ position: { x, y: 300 } });
    await expect(editor).toHaveCSS('opacity', '1');
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('v');
  await page.locator('#stage-container').click();
  await page.keyboard.press('ControlOrMeta+a');
  const bar = page.locator('[data-spinth-action-bar]');
  await expect(bar).toBeVisible();
  const trigger = bar.getByRole('button', { name: '便签色' });
  await trigger.click();
  const panel = page.locator('[data-spinth-popover-panel]');
  await expect(panel).toBeVisible();
  const option = panel.locator('button[role="menuitemradio"]').nth(1);
  const chosen = await option.locator('span').getAttribute('style');
  await option.click();

  const colors = () =>
    page.evaluate(() =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
        }
      ).__spinthDebug.__debug.vmStates
        .filter((v) => v.type === 'STICKY')
        .map((v) => String(v.color)),
    );
  await expect.poll(async () => (await colors()).length).toBe(3);
  const afterColors = await colors();
  expect(new Set(afterColors).size).toBe(1);
  expect(afterColors[0]).not.toBe('#fff3b0');
  expect(chosen).toBeTruthy();

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => new Set(await colors())).toEqual(new Set(['#fff3b0']));
});
test('居中图形内的无序列表：编辑态 marker 随 text-align、与 PIXI 前缀对齐', async ({ page }) => {
  await page.goto(`/?doc=e2e-rich-shape-list-${Date.now()}`);
  await waitForSynced(page);
  await page.keyboard.press('r');
  await page.mouse.move(560, 300);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 4 });
  await page.mouse.up();
  const c = await centerOf(page, 'SHAPE');
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(editor).toHaveCSS('opacity', '1');
  await page.keyboard.type('居中列表');
  await editor.press('ControlOrMeta+a');
  await page
    .locator('[data-spinth-rich-controls]')
    .getByRole('button', { name: '无序列表' })
    .click();
  const centeredGeom = await listGeometry(page, '#spinth-text-layer ul');
  expectSameLine(centeredGeom);
  expect(centeredGeom.before).toContain('•');
  const align = await page
    .locator('#spinth-text-layer ul')
    .evaluate((el) => getComputedStyle(el).textAlign);
  expect(align).toBe('center');
  await page.keyboard.press('Escape');
});
test('列表编辑：Enter 建第二项、Home/Backspace 合并或退出，行盒保持不退化为两行', async ({
  page,
}) => {
  await page.goto(`/?doc=e2e-list-keys-${Date.now()}`);
  await waitForSynced(page);
  await page.keyboard.press('t');
  const canvas = page.locator('canvas').first();
  await canvas.click({ position: { x: 620, y: 320 } });
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(editor).toHaveCSS('opacity', '1');
  await page.keyboard.type('A');
  await editor.press('ControlOrMeta+a');
  await page
    .locator('[data-spinth-rich-controls]')
    .getByRole('button', { name: '无序列表' })
    .click();
  await expect(page.locator('#spinth-text-layer ul > li')).toHaveCount(1);

  // 列表转换后选区可能落在列表后的空段；上移进入列表项再回车建第二项
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('B');
  await expect(page.locator('#spinth-text-layer ul > li')).toHaveCount(2);
  for (const i of [0, 1]) expectSameLine(await listGeometry(page, '#spinth-text-layer ul', i));

  await editor.press('Home');
  await editor.press('Backspace');
  await page.waitForTimeout(150);
  const after = await page.locator('#spinth-text-layer .ProseMirror').evaluate((el) => ({
    liCount: el.querySelectorAll('ul > li').length,
    text: el.textContent ?? '',
  }));
  expect(after.liCount).toBeLessThanOrEqual(1);
  expect(after.text).toContain('A');
  await expect(editor).toHaveCSS('opacity', '1');
  await page.keyboard.type('C');
  expect(await editor.textContent()).toContain('C');
  await page.keyboard.press('Escape');
});

test('有序列表：粘贴 <ol> 后编号前缀与首行同一行盒', async ({ page }) => {
  await page.goto(`/?doc=e2e-ol-list-${Date.now()}`);
  await waitForSynced(page);
  await page.keyboard.press('t');
  const canvas = page.locator('canvas').first();
  await canvas.click({ position: { x: 620, y: 320 } });
  const editor = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(editor).toHaveCSS('opacity', '1');
  await editor.press('ControlOrMeta+a');
  await editor.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/html', '<ol><li><p>甲</p></li><li><p>乙</p></li></ol>');
    el.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }),
    );
  });
  await expect(page.locator('#spinth-text-layer ol > li')).toHaveCount(2);
  for (const i of [0, 1]) {
    const g = await listGeometry(page, '#spinth-text-layer ol', i);
    expectSameLine(g);
    expect(g.before === 'none' ? '' : g.before).toMatch(/1\.|2\.|counter/);
  }
  await page.keyboard.press('Escape');
});
