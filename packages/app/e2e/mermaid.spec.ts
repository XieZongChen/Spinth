import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __spinth?: { docState$: { getValue(): string } } };
      return !!w.__spinth && w.__spinth.docState$.getValue() === 'synced';
    },
    undefined,
    { timeout: 20_000 },
  );
}

async function getModelCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as { __spinth?: { modelCount: number } };
    return w.__spinth?.modelCount ?? 0;
  });
}

async function openProjectMenu(page: Page): Promise<void> {
  await page.locator('[data-spinth-project-menu]').click();
  await expect(page.locator('#spinth-project-menu-panel')).toBeVisible();
}

test('Mermaid 流程图导入、一步撤销重做与反向导出', async ({ page }) => {
  await page.goto(`/?doc=e2e-mermaid-flow-${Date.now()}`);
  await ready(page);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导入 Mermaid…' }).click();

  const dialog = page.getByRole('dialog', { name: '导入 Mermaid' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('status')).toContainText('流程图');

  await dialog.getByRole('button', { name: '导入到画布' }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => getModelCount(page)).toBeGreaterThan(8);
  const importedCount = await getModelCount(page);

  // 单事务落库：一次 undo 清空
  await page.evaluate(() => {
    const w = window as unknown as { __spinth?: { undo(): void } };
    w.__spinth?.undo();
  });
  await expect.poll(() => getModelCount(page)).toBe(0);

  // redo 完整还原
  await page.evaluate(() => {
    const w = window as unknown as { __spinth?: { redo(): void } };
    w.__spinth?.redo();
  });
  await expect.poll(() => getModelCount(page)).toBe(importedCount);

  // 反向导出为 Mermaid
  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导出 Mermaid…' }).click();
  const exportDialog = page.getByRole('dialog', { name: '导出 Mermaid' });
  await expect(exportDialog).toBeVisible();

  const codeBox = exportDialog.getByLabel('导出的 Mermaid 代码');
  await expect(codeBox).toHaveValue(/flowchart /);
  await expect(codeBox).toHaveValue(/subgraph /);
});

test('Mermaid 时序图与思维导图导入与导出', async ({ page }) => {
  await page.goto(`/?doc=e2e-mermaid-seq-${Date.now()}`);
  await ready(page);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导入 Mermaid…' }).click();
  const dialog = page.getByRole('dialog', { name: '导入 Mermaid' });
  await dialog.getByRole('button', { name: '时序图示例' }).click();
  await expect(dialog.getByRole('status')).toContainText('时序图');
  await dialog.getByRole('button', { name: '导入到画布' }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => getModelCount(page)).toBeGreaterThan(5);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导出 Mermaid…' }).click();
  const exportDialog = page.getByRole('dialog', { name: '导出 Mermaid' });
  await expect(exportDialog.getByLabel('导出的 Mermaid 代码')).toHaveValue(/sequenceDiagram/);
  await exportDialog.getByRole('button', { name: '关闭', exact: true }).click();

  // 新画布测试思维导图
  await page.goto(`/?doc=e2e-mermaid-mind-${Date.now()}`);
  await ready(page);
  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导入 Mermaid…' }).click();
  const mindDialog = page.getByRole('dialog', { name: '导入 Mermaid' });
  await mindDialog.getByRole('button', { name: '思维导图示例' }).click();
  await expect(mindDialog.getByRole('status')).toContainText('思维导图');
  await mindDialog.getByRole('button', { name: '导入到画布' }).click();
  await expect(mindDialog).toBeHidden();

  await expect.poll(() => getModelCount(page)).toBe(1);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导出 Mermaid…' }).click();
  await expect(
    page.getByRole('dialog', { name: '导出 Mermaid' }).getByLabel('导出的 Mermaid 代码'),
  ).toHaveValue(/mindmap/);
});

test('Mermaid 类图与 ER 图导入与导出', async ({ page }) => {
  await page.goto(`/?doc=e2e-mermaid-class-${Date.now()}`);
  await ready(page);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导入 Mermaid…' }).click();
  const classDialog = page.getByRole('dialog', { name: '导入 Mermaid' });
  await classDialog.getByRole('button', { name: '类图示例' }).click();
  await expect(classDialog.getByRole('status')).toContainText('类图');
  await classDialog.getByRole('button', { name: '导入到画布' }).click();
  await expect(classDialog).toBeHidden();

  await expect.poll(() => getModelCount(page)).toBe(5);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导出 Mermaid…' }).click();
  await expect(
    page.getByRole('dialog', { name: '导出 Mermaid' }).getByLabel('导出的 Mermaid 代码'),
  ).toHaveValue(/classDiagram/);

  await page.goto(`/?doc=e2e-mermaid-er-${Date.now()}`);
  await ready(page);
  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导入 Mermaid…' }).click();
  const erDialog = page.getByRole('dialog', { name: '导入 Mermaid' });
  await erDialog.getByRole('button', { name: 'ER 图示例' }).click();
  await expect(erDialog.getByRole('status')).toContainText('ER 图');
  await erDialog.getByRole('button', { name: '导入到画布' }).click();
  await expect(erDialog).toBeHidden();

  await expect.poll(() => getModelCount(page)).toBe(5);

  await openProjectMenu(page);
  await page.getByRole('menuitem', { name: '导出 Mermaid…' }).click();
  await expect(
    page.getByRole('dialog', { name: '导出 Mermaid' }).getByLabel('导出的 Mermaid 代码'),
  ).toHaveValue(/erDiagram/);
});
