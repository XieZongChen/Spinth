/** UML / ER 工具与双样本 E2E（docs/04-widgets-and-diagrams/uml-class-and-er.md）。 */
import { expect, test, type Page } from '@playwright/test';
import { openBoardDoc } from './helpers/boardE2e';
import {
  cleanupDoc,
  exportViaMenu,
  importViaInput,
  modelCount,
  persisted,
  ready,
  waitForImportedNav,
} from './helpers/projectFileE2e';
import {
  ER_SAMPLE_IDS,
  UML_CLASS_IDS,
  buildErSample,
  buildUmlClassSample,
} from './helpers/umlErE2e';

const TOP_BAR = 44;

interface W {
  id: string;
  type: string;
  variant?: string;
  stereotype?: string;
  header?: string;
  sections?: string[];
  parentId?: string;
  startArrow?: string;
  endArrow?: string;
  dashed?: boolean;
  startLabel?: string;
  endLabel?: string;
  startNodeId?: string;
  endNodeId?: string;
  title?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function modelOf(page: Page, id: string): Promise<W | null> {
  return page.evaluate((wid) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { getModelById(id: string): { toJSON(): unknown } | undefined } };
        };
      }
    ).__spinthDebug.__debug.engine;
    return (eng.getModelById(wid)?.toJSON() as W | undefined) ?? null;
  }, id);
}

async function allModels(page: Page): Promise<W[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { vmStates: W[] } } }).__spinthDebug.__debug
        .vmStates,
  );
}

async function modeOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { cursorMode$: { getValue(): string } } }
    ).__spinth.cursorMode$.getValue(),
  );
}

async function clickOption(page: Page, label: string): Promise<void> {
  const flyout = page.locator('[data-spinth-tool-flyout]');
  await expect(flyout).toBeVisible();
  await flyout.getByRole('menuitemradio', { name: label, exact: true }).click();
}

async function clickWorld(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(x, y + TOP_BAR);
  await page.waitForTimeout(250);
}

async function dragWorld(
  page: Page,
  a: { x: number; y: number },
  b: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(a.x, a.y + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y + TOP_BAR, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

test('U-6：U 快捷键 / 三组菜单 / 图元与包创建 / FRAME 预设清理 / 关系拉线 / 只读', async ({
  page,
}) => {
  const docId = `e2e-uml-tool-${Date.now()}`;
  await openBoardDoc(page, docId);
  await page.keyboard.press('u');
  await expect.poll(() => modeOf(page)).toBe('uml');
  const flyout = page.locator('[data-spinth-tool-flyout]');
  await expect(flyout).toBeVisible();
  await expect(flyout.locator('button[aria-checked="true"]')).toHaveAttribute('aria-label', '类');

  // 类 / 接口 / 实体：单击创建（默认尺寸按下点居中）
  await clickWorld(page, 300, 220);
  await clickOption(page, '接口');
  await clickWorld(page, 620, 220);
  await clickOption(page, '实体表');
  await clickWorld(page, 300, 470);
  await clickWorld(page, 620, 470);
  await expect.poll(() => modelCount(page)).toBe(4);
  const comps = (await allModels(page)).filter((v) => v.type === 'COMPARTMENT');
  expect(comps.map((c) => c.variant).sort()).toEqual(['class', 'class', 'entity', 'entity']);
  expect(comps.find((c) => c.stereotype === 'interface')).toBeTruthy();

  // 包 → FRAME 预设；切回类后包内创建归属
  await clickOption(page, '包');
  await clickWorld(page, 900, 300);
  await expect.poll(async () => (await allModels(page)).some((v) => v.type === 'FRAME')).toBe(true);
  const frame = (await allModels(page)).find((v) => v.type === 'FRAME')!;
  expect(frame.title).toBe('package');
  await clickOption(page, '类');
  await clickWorld(page, frame.x + frame.width / 2, frame.y + frame.height / 2);
  await expect
    .poll(async () => {
      const inside = (await allModels(page)).find(
        (v) => v.type === 'COMPARTMENT' && v.x > frame.x && v.x < frame.x + frame.width,
      );
      return inside?.parentId;
    })
    .toBe(frame.id);

  // FRAME 预设已清：C 工具画普通包不应再得到 package 预设
  await page.keyboard.press('c');
  await dragWorld(page, { x: 980, y: 430 }, { x: 1180, y: 590 });
  await expect.poll(() => modelCount(page)).toBeGreaterThan(6);

  // 关系：继承
  await page.keyboard.press('u');
  await clickOption(page, '继承');
  const classes = (await allModels(page)).filter(
    (v) => v.type === 'COMPARTMENT' && v.variant === 'class',
  );
  const a = classes[0]!;
  const b = classes.find((c) => c.id !== a.id)!;
  await dragWorld(
    page,
    { x: a.x + a.width / 2, y: a.y + a.height / 2 },
    { x: b.x + b.width / 2, y: b.y + b.height / 2 },
  );
  const line = (await allModels(page)).find((v) => v.type === 'LINE')!;
  expect(line).toMatchObject({ endArrow: 'hollow-triangle', dashed: false });
  expect(line.startNodeId).toBeTruthy();
  expect(line.endNodeId).toBeTruthy();

  // 撤销/重做这条关系
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await allModels(page)).filter((v) => v.type === 'LINE').length)
    .toBe(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect
    .poll(async () => (await allModels(page)).filter((v) => v.type === 'LINE').length)
    .toBe(1);

  // ER 1:N（Escape 后重新激活 uml）
  await page.keyboard.press('u');
  await clickOption(page, '1:N');
  const entities = (await allModels(page)).filter((v) => v.variant === 'entity');
  await dragWorld(
    page,
    { x: entities[0]!.x + entities[0]!.width / 2, y: entities[0]!.y + entities[0]!.height / 2 },
    { x: entities[1]!.x + entities[1]!.width / 2, y: entities[1]!.y + entities[1]!.height / 2 },
  );
  await expect
    .poll(async () => (await allModels(page)).filter((v) => v.type === 'LINE').length)
    .toBe(2);
  const erLine = (await allModels(page)).find((v) => v.type === 'LINE' && v.endArrow === 'er-many');
  expect(erLine).toMatchObject({ startArrow: 'er-one', endArrow: 'er-many' });

  // 只读：U 被钳制、工具钮禁用
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(false);
  });
  await page.keyboard.press('u');
  await expect.poll(() => modeOf(page)).toBe('cursor');
  const umlBtn = page.getByRole('toolbar', { name: '画板工具' }).getByRole('button', {
    name: '类图 / ER (U)',
  });
  await expect(umlBtn).toBeDisabled();
  await cleanupDoc(page, docId);
});

test('U-7：类图双样本字段 / 刷新 / 项目文件往返 / PNG', async ({ page }) => {
  const docId = `e2e-uml-class-sample-${Date.now()}`;
  await openBoardDoc(page, docId);
  await buildUmlClassSample(page);
  await persisted(page);
  const frame = (await modelOf(page, UML_CLASS_IDS.frame))!;
  const user = (await modelOf(page, UML_CLASS_IDS.user))!;
  const token = (await modelOf(page, UML_CLASS_IDS.token))!;
  expect(user.parentId).toBe(frame.id);
  expect(token.stereotype).toBe('interface');
  const compose = (await modelOf(page, UML_CLASS_IDS.compose))!;
  expect(compose).toMatchObject({
    startArrow: 'diamond',
    endArrow: 'none',
    startLabel: '1',
    endLabel: '1..*',
  });
  expect((await modelOf(page, UML_CLASS_IDS.implement))!.dashed).toBe(true);
  expect((await modelOf(page, UML_CLASS_IDS.aggregate))!.startArrow).toBe('hollow-diamond');
  expect((await modelOf(page, UML_CLASS_IDS.depend))!.dashed).toBe(true);

  // PNG（空白画布右键）
  await page.mouse.click(1220, 700, { button: 'right' });
  const menu = page.locator('[data-spinth-context-menu]');
  await expect(menu).toBeVisible();
  const dl = page.waitForEvent('download', { timeout: 10_000 });
  await menu.getByRole('menuitem', { name: '导出画布 PNG' }).click();
  const download = await dl;
  expect(download.suggestedFilename()).toBe('spinth-board.png');
  expect((await import('node:fs')).statSync((await download.path())!).size).toBeGreaterThan(1000);

  // 刷新恢复
  await page.reload();
  await ready(page);
  expect((await modelOf(page, UML_CLASS_IDS.user))?.parentId).toBe(frame.id);
  expect((await modelOf(page, UML_CLASS_IDS.compose))?.endLabel).toBe('1..*');

  // 项目文件往返
  await persisted(page);
  const { path } = await exportViaMenu(page);
  await importViaInput(page, path);
  const imported = await waitForImportedNav(page, docId);
  await ready(page);
  await expect.poll(() => modelCount(page)).toBe(9);
  expect((await modelOf(page, UML_CLASS_IDS.token))?.stereotype).toBe('interface');
  expect((await modelOf(page, UML_CLASS_IDS.compose))?.startLabel).toBe('1');
  expect((await modelOf(page, UML_CLASS_IDS.user))?.parentId).toBe(UML_CLASS_IDS.frame);
  await cleanupDoc(page, imported);
});

test('U-7：ER 双样本字段 + 关系箭头/标签', async ({ page }) => {
  const docId = `e2e-uml-er-sample-${Date.now()}`;
  await openBoardDoc(page, docId);
  await buildErSample(page);
  expect((await modelOf(page, ER_SAMPLE_IDS.users))?.sections?.[0]).toContain('PK id uuid');
  expect((await modelOf(page, ER_SAMPLE_IDS.orders))?.sections?.[0]).toContain('FK user_id uuid');
  const oneN = (await modelOf(page, ER_SAMPLE_IDS.oneN))!;
  expect(oneN).toMatchObject({
    startArrow: 'er-one',
    endArrow: 'er-many',
    startLabel: '1',
    endLabel: 'N',
  });
  const manyM = (await modelOf(page, ER_SAMPLE_IDS.manyM))!;
  expect(manyM).toMatchObject({
    startArrow: 'er-many',
    endArrow: 'er-zero-many',
    startLabel: '1..*',
    endLabel: '0..*',
  });
  await page.reload();
  await ready(page);
  expect((await modelOf(page, ER_SAMPLE_IDS.orders))?.header).toBe('orders');
  await cleanupDoc(page, docId);
});

test.describe('390px UML 菜单', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('菜单四边在视口且可点选三组选项', async ({ page }) => {
    await openBoardDoc(page, `e2e-uml-mobile-${Date.now()}`);
    await page.keyboard.press('u');
    const flyout = page.locator('[data-spinth-tool-flyout]');
    await expect(flyout).toBeVisible();
    const box = await flyout.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    await flyout.getByRole('menuitemradio', { name: '接口', exact: true }).click();
    await flyout.getByRole('menuitemradio', { name: '继承', exact: true }).click();
    await flyout.getByRole('menuitemradio', { name: '1:N', exact: true }).click();
  });
});
