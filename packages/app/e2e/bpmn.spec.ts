/** BPMN 订单审批工具 / 校验 / 平台闭环 E2E（docs/04-widgets-and-diagrams/bpmn.md–§9）。 */
import { expect, test, type Page } from '@playwright/test';
import { openBoardDoc } from './helpers/boardE2e';
import { engineAdd } from './helpers/sequenceE2e';
import {
  BPMN_SAMPLE_IDS,
  BPMN_SAMPLE_MODEL_COUNT,
  buildBpmnSample,
  expectBpmnSample,
} from './helpers/bpmnE2e';
import {
  cleanupDoc,
  exportViaMenu,
  importViaInput,
  modelCount,
  persisted,
  ready,
  waitForImportedNav,
} from './helpers/projectFileE2e';

const TOP_BAR = 0;

interface W {
  id: string;
  type: string;
  symbol?: string;
  label?: string;
  badge?: string;
  parentId?: string;
  lanes?: string[];
  headerSide?: string;
  title?: string;
  fill?: string;
  startArrow?: string;
  endArrow?: string;
  dashed?: boolean;
  points?: Array<[number, number]>;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function allModels(page: Page): Promise<W[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { vmStates: W[] } } }).__spinthDebug.__debug
        .vmStates,
  );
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

async function modeOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { cursorMode$: { getValue(): string } } }
    ).__spinth.cursorMode$.getValue(),
  );
}

async function selectedIds(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { selectedIds: string[] } } }).__spinthDebug
        .__debug.selectedIds,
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
  await page.waitForTimeout(350);
}

async function bpmnMode(page: Page): Promise<void> {
  await page.keyboard.press('b');
  await expect.poll(() => modeOf(page)).toBe('bpmn');
}

test('B-5：BPMN 工具 / 预设隔离 / 只读', async ({ page }) => {
  const docId = 'e2e-bpmn-tool-' + Date.now();
  await openBoardDoc(page, docId);
  await bpmnMode(page);
  const flyout = page.locator('[data-spinth-tool-flyout]');
  await expect(flyout).toBeVisible();
  await expect(flyout.locator('button[aria-checked="true"]')).toHaveAttribute(
    'aria-label',
    '开始事件',
  );

  // 事件 / 网关 / 人工任务：单一 BPMN 模式内逐项单击创建
  await clickWorld(page, 300, 220);
  await clickOption(page, '排他网关');
  await clickWorld(page, 520, 220);
  await clickOption(page, '人工任务');
  await clickWorld(page, 760, 220);
  let models = await allModels(page);
  expect(models.filter((m) => m.symbol === 'bpmn-start-event')).toHaveLength(1);
  expect(models.filter((m) => m.symbol === 'bpmn-gateway-exclusive')).toHaveLength(1);
  expect(models.find((m) => m.badge === 'bpmn-user')).toBeTruthy();

  // 双泳道池：拖拽创建后工具回 cursor，再回 BPMN 接流
  await clickOption(page, '双泳道池');
  await dragWorld(page, { x: 300, y: 400 }, { x: 760, y: 680 });
  await expect.poll(() => modeOf(page)).toBe('cursor');
  const pool = (await allModels(page)).find((m) => m.type === 'FRAME' && m.lanes?.length === 2);
  expect(pool?.lanes).toEqual(['泳道 1', '泳道 2']);

  await bpmnMode(page);
  await clickOption(page, '顺序流');
  await dragWorld(page, { x: 760, y: 220 }, { x: 300, y: 220 });
  await bpmnMode(page);
  await clickOption(page, '消息流');
  await dragWorld(page, { x: 300, y: 220 }, { x: 760, y: 220 });
  models = await allModels(page);
  const lines = models.filter((m) => m.type === 'LINE');
  expect(lines.some((m) => m.endArrow === 'solid' && m.dashed === false)).toBe(true);
  expect(
    lines.some(
      (m) =>
        m.startArrow === 'hollow-circle' && m.endArrow === 'hollow-triangle' && m.dashed === true,
    ),
  ).toBe(true);

  // frame：BPMN 池预设已随 mode 清空，普通容器不带 lanes/headerSide
  await page.keyboard.press('c');
  await dragWorld(page, { x: 1000, y: 400 }, { x: 1200, y: 600 });
  const plainFrame = (await allModels(page))
    .filter((m) => m.type === 'FRAME' && m.id !== pool!.id)
    .at(-1)!;
  expect(plainFrame.lanes).toBeUndefined();
  expect(plainFrame.headerSide).not.toBe('left');

  // uml 包：不复用 BPMN 池预设
  await page.keyboard.press('u');
  await clickOption(page, '包');
  await dragWorld(page, { x: 1000, y: 680 }, { x: 1200, y: 820 });
  await expect
    .poll(async () => (await allModels(page)).some((m) => m.title === 'package'))
    .toBe(true);

  // sequence alt：同样不残留
  await page.keyboard.press('q');
  await clickOption(page, 'alt');
  await dragWorld(page, { x: 1000, y: 100 }, { x: 1200, y: 260 });
  const alt = (await allModels(page)).find((m) => m.title === 'alt');
  expect(alt?.fill).toBe('none');

  // 再建 BPMN 单泳道池，切 c 建普通容器仍无 lanes
  await bpmnMode(page);
  await clickOption(page, '单泳道池');
  await dragWorld(page, { x: 100, y: 700 }, { x: 300, y: 840 });
  await page.keyboard.press('c');
  await dragWorld(page, { x: 400, y: 700 }, { x: 600, y: 840 });
  const latest = (await allModels(page)).filter((m) => m.type === 'FRAME').at(-1)!;
  expect(latest.lanes).toBeUndefined();

  // 只读：B 钳制、按钮禁用
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(false);
  });
  await page.keyboard.press('b');
  await expect.poll(() => modeOf(page)).toBe('cursor');
  await expect(page.locator('[data-spinth-library-toggle]')).toBeDisabled();
  await expect(page.locator('[data-spinth-tool-flyout]')).toHaveCount(0);
  await cleanupDoc(page, docId);
});

test('B-6：BPMN 校验 UI 正负闭环', async ({ page }) => {
  const docId = 'e2e-bpmn-validate-' + Date.now();
  await openBoardDoc(page, docId);
  await buildBpmnSample(page);
  await bpmnMode(page);
  await clickOption(page, '校验流程');
  const panel = page.locator('[data-spinth-bpmn-validation]');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('status')).toContainText('BPMN 校验通过（0 条提示）');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // 跨池消息流改实线顺序流 → 规则 1
  await page.evaluate((id) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            engine: { getModelById(id: string): { update(p: unknown): void } | undefined };
          };
        };
      }
    ).__spinthDebug.__debug.engine;
    eng.getModelById(id)?.update({ dashed: false, startArrow: 'none', endArrow: 'solid' });
  }, BPMN_SAMPLE_IDS.msgSubmit);
  await bpmnMode(page);
  await clickOption(page, '校验流程');
  await expect(panel).toBeVisible();
  const issue = panel.locator('[data-spinth-bpmn-validation-issue]').first();
  await expect(issue).toContainText('跨池连线应使用消息流（虚线）');
  await issue.click();
  await expect.poll(() => selectedIds(page)).toContain(BPMN_SAMPLE_IDS.msgSubmit);

  // 删除全部结束事件 → 规则 3 静态文本，不可点
  await page.evaluate(
    (ids) => {
      const eng = (
        window as unknown as {
          __spinthDebug: { __debug: { engine: { removeByIds(ids: string[]): void } } };
        }
      ).__spinthDebug.__debug.engine;
      eng.removeByIds(ids);
    },
    [BPMN_SAMPLE_IDS.doneEnd, BPMN_SAMPLE_IDS.rejectEnd, BPMN_SAMPLE_IDS.archiveEnd],
  );
  await page.waitForTimeout(200);
  await bpmnMode(page);
  await clickOption(page, '校验流程');
  const staticIssue = panel.locator('[data-spinth-bpmn-validation-static]');
  await expect(staticIssue).toContainText('流程缺少开始或结束事件');
  await expect(staticIssue).toHaveCount(1);
  const before = await selectedIds(page);
  await staticIssue.click();
  expect(await selectedIds(page)).toEqual(before);
  await cleanupDoc(page, docId);
});

test('B-7：订单池拖动 / 撤销 / 刷新保真', async ({ page }) => {
  const docId = 'e2e-bpmn-drag-' + Date.now();
  await openBoardDoc(page, docId);
  await buildBpmnSample(page);
  const ids = BPMN_SAMPLE_IDS;
  const before = await allModels(page);
  const orderBefore = before.find((m) => m.id === ids.orderPool)!;
  const customerBefore = before.find((m) => m.id === ids.customerPool)!;
  const orderNodes = before.filter((m) => m.parentId === ids.orderPool);
  const msgBefore = (await modelOf(page, ids.msgSubmit))!.points!;

  await dragWorld(page, { x: 860, y: 120 }, { x: 960, y: 180 });
  const after = await allModels(page);
  const orderAfter = after.find((m) => m.id === ids.orderPool)!;
  expect(orderAfter.x).toBe(orderBefore.x + 100);
  expect(orderAfter.y).toBe(orderBefore.y + 60);
  for (const node of orderNodes) {
    const moved = after.find((m) => m.id === node.id)!;
    expect([moved.x, moved.y]).toEqual([node.x + 100, node.y + 60]);
  }
  const customerAfter = after.find((m) => m.id === ids.customerPool)!;
  expect([customerAfter.x, customerAfter.y]).toEqual([customerBefore.x, customerBefore.y]);
  expect((await modelOf(page, ids.msgSubmit))!.points).not.toEqual(msgBefore);

  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => {
      const restored = await allModels(page);
      return restored.find((m) => m.id === ids.orderPool)?.x;
    })
    .toBe(orderBefore.x);
  expect((await modelOf(page, ids.msgSubmit))!.points).toEqual(msgBefore);

  await page.reload();
  await ready(page);
  await expectBpmnSample(page);
  expect((await modelOf(page, ids.orderPool))?.lanes).toEqual(['销售', '财务']);
  expect((await modelOf(page, ids.fillTask))?.badge).toBe('bpmn-user');
  expect(await modelOf(page, ids.msgSubmit)).toMatchObject({
    startArrow: 'hollow-circle',
    endArrow: 'hollow-triangle',
    dashed: true,
  });
  expect((await modelOf(page, ids.startSubmit))?.symbol).toBe('bpmn-start-event');
  expect((await modelOf(page, ids.reviewTask))?.parentId).toBe(ids.orderPool);
  await cleanupDoc(page, docId);
});

test('B-7：.spinth.zip 往返与 PNG', async ({ page }) => {
  const docId = 'e2e-bpmn-project-' + Date.now();
  await openBoardDoc(page, docId);
  await buildBpmnSample(page);
  await persisted(page);
  const { path } = await exportViaMenu(page);
  await importViaInput(page, path);
  const imported = await waitForImportedNav(page, docId);
  await ready(page);
  await expect.poll(() => modelCount(page)).toBe(BPMN_SAMPLE_MODEL_COUNT);
  expect((await modelOf(page, BPMN_SAMPLE_IDS.orderPool))?.lanes).toEqual(['销售', '财务']);
  expect((await modelOf(page, BPMN_SAMPLE_IDS.shipTask))?.badge).toBe('bpmn-subprocess');
  expect(await modelOf(page, BPMN_SAMPLE_IDS.msgNotify)).toMatchObject({
    startArrow: 'hollow-circle',
    endArrow: 'hollow-triangle',
    dashed: true,
  });
  expect((await modelOf(page, BPMN_SAMPLE_IDS.startSubmit))?.symbol).toBe('bpmn-start-event');
  expect((await modelOf(page, BPMN_SAMPLE_IDS.reviewTask))?.parentId).toBe(
    BPMN_SAMPLE_IDS.orderPool,
  );

  await page.mouse.click(1220, 700, { button: 'right' });
  const menu = page.locator('[data-spinth-context-menu]');
  await expect(menu).toBeVisible();
  const dl = page.waitForEvent('download', { timeout: 10_000 });
  await menu.getByRole('menuitem', { name: '导出画布 PNG' }).click();
  const download = await dl;
  expect(download.suggestedFilename()).toBe('spinth-board.png');
  expect((await import('node:fs')).statSync((await download.path())!).size).toBeGreaterThan(1000);
  await cleanupDoc(page, imported);
});

test('B-8 智能流型：跨池顺序流自动消息流、同池消息流自动顺序流；普通容器连线不变', async ({
  page,
}) => {
  const docId = `e2e-bpmn-smart-${Date.now()}`;
  await openBoardDoc(page, docId);
  const task = (id: string, parentId: string, x: number, y: number) => ({
    id,
    type: 'SHAPE',
    shapeType: 'round-rect',
    badge: 'bpmn-user',
    color: '#ffffff',
    borderColor: '#1f2937',
    borderWidth: 1.5,
    borderStyle: 'solid',
    parentId,
    x,
    y,
    width: 140,
    height: 72,
  });
  await engineAdd(page, [
    {
      id: 'poolA',
      type: 'FRAME',
      headerSide: 'left',
      lanes: ['泳道 1', '泳道 2'],
      color: '#ffffff',
      borderStyle: 'solid',
      x: 100,
      y: 100,
      width: 420,
      height: 320,
    },
    {
      id: 'poolB',
      type: 'FRAME',
      headerSide: 'left',
      lanes: ['泳道 1', '泳道 2'],
      color: '#ffffff',
      borderStyle: 'solid',
      x: 600,
      y: 100,
      width: 420,
      height: 320,
    },
    task('tA', 'poolA', 260, 150),
    task('tA2', 'poolA', 260, 280),
    task('tB', 'poolB', 760, 150),
  ]);
  const lines = async (): Promise<W[]> => (await allModels(page)).filter((m) => m.type === 'LINE');

  // ① 跨池：BPMN 模式选顺序流拉线 → 自动消息流
  await bpmnMode(page);
  await clickOption(page, '顺序流');
  await dragWorld(page, { x: 330, y: 186 }, { x: 830, y: 186 });
  await expect.poll(async () => (await lines()).length).toBe(1);

  // ② 同池：选消息流拉线 → 自动纠正为顺序流
  await bpmnMode(page);
  await clickOption(page, '消息流');
  await dragWorld(page, { x: 330, y: 186 }, { x: 330, y: 316 });
  await expect.poll(async () => (await lines()).length).toBe(2);

  const [cross, same] = await lines();
  const crossDoc = (await modelOf(page, cross!.id))!;
  expect(crossDoc).toMatchObject({
    dashed: true,
    startArrow: 'hollow-circle',
    endArrow: 'hollow-triangle',
    startNodeId: 'tA',
    endNodeId: 'tB',
  });
  const sameDoc = (await modelOf(page, same!.id))!;
  expect(sameDoc).toMatchObject({
    dashed: false,
    startArrow: 'none',
    endArrow: 'solid',
    startNodeId: 'tA',
    endNodeId: 'tA2',
  });

  // ③ 普通容器（无 lanes）之间：线工具拉线保持默认实心箭头、不虚线
  await engineAdd(page, [
    { id: 'plain1', type: 'FRAME', x: 100, y: 700, width: 300, height: 200 },
    { id: 'plain2', type: 'FRAME', x: 500, y: 700, width: 300, height: 200 },
    { id: 's1', type: 'SHAPE', parentId: 'plain1', x: 150, y: 760, width: 100, height: 60 },
    { id: 's2', type: 'SHAPE', parentId: 'plain2', x: 550, y: 760, width: 100, height: 60 },
  ]);
  await page.keyboard.press('l');
  await expect.poll(() => modeOf(page)).toBe('line');
  await dragWorld(page, { x: 200, y: 790 }, { x: 600, y: 790 });
  await expect.poll(async () => (await lines()).length).toBe(3);
  const plainDoc = (await modelOf(page, (await lines())[2]!.id))!;
  expect(plainDoc.dashed).not.toBe(true);
  expect(plainDoc.endArrow).toBe('solid');
});
