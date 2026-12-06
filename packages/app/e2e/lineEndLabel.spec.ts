/** 两端多重性标签 E2E（docs/04-widgets-and-diagrams/uml-class-and-er.md / docs/03-render-and-interaction/connectors-and-routing.md）：添加/编辑/清空/
 *  跟随/撤销/复制粘贴/刷新/只读。断言以模型真值 + lineEndLabels 探针为准。 */
import { expect, test, type Page } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';
import { barPick, createTwoRects } from './helpers/widgetProbeE2e';

type Pt = [number, number];
interface LineSnapshot {
  id: string;
  points: Pt[];
  startLabel?: string;
  endLabel?: string;
}

async function lineData(page: Page): Promise<LineSnapshot> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            vmStates: Array<Record<string, unknown>>;
            engine: { getModelById(id: string): { toJSON(): unknown } | undefined };
          };
        };
      }
    ).__spinthDebug.__debug;
    const line = d.vmStates.find((s) => s.type === 'LINE')!;
    const raw = d.engine.getModelById(String(line.id))!.toJSON() as {
      points: Pt[];
      startLabel?: string;
      endLabel?: string;
    };
    return {
      id: String(line.id),
      points: raw.points,
      startLabel: raw.startLabel,
      endLabel: raw.endLabel,
    };
  });
}

async function lineCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
        }
      ).__spinthDebug.__debug.vmStates.filter((s) => s.type === 'LINE').length,
  );
}

async function labelAnchors(
  page: Page,
): Promise<{ start: { x: number; y: number } | null; end: { x: number; y: number } | null }> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              lineEndLabels: {
                start: { x: number; y: number } | null;
                end: { x: number; y: number } | null;
              } | null;
            };
          };
        }
      ).__spinthDebug.__debug.lineEndLabels ?? { start: null, end: null },
  );
}

async function canvasOffset(page: Page): Promise<{ left: number; top: number }> {
  const r = await page.evaluate(() => document.querySelector('canvas')!.getBoundingClientRect());
  return { left: r.left, top: r.top };
}

async function selectLine(page: Page): Promise<void> {
  const { points } = await lineData(page);
  const c = await canvasOffset(page);
  const midI = Math.floor(points.length / 2);
  await page.mouse.click(
    (points[midI - 1]![0] + points[midI]![0]) / 2 + c.left,
    (points[midI - 1]![1] + points[midI]![1]) / 2 + c.top,
  );
  await page.waitForTimeout(250);
}

async function createLineScene(page: Page, docId: string): Promise<void> {
  await page.goto(`/?doc=${docId}`);
  await waitForSynced(page);
  const { a, b } = await createTwoRects(page);
  await page.getByRole('button', { name: /连线/ }).click();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await selectLine(page);
}

async function addLabelViaBar(page: Page, trigger: string, value: string): Promise<void> {
  await barPick(page, '文字与标签', trigger);
  const ta = page.locator('textarea');
  await expect(ta).toBeVisible();
  await ta.fill(value);
  await ta.press('Enter');
  await expect(ta).toHaveCount(0);
}

async function dblClickLabel(page: Page, end: 'start' | 'end'): Promise<void> {
  const anchors = await labelAnchors(page);
  const a = anchors[end];
  expect(a, `${end} 标签锚点缺失`).not.toBeNull();
  const c = await canvasOffset(page);
  await page.mouse.dblclick(a!.x + c.left, a!.y + c.top);
  await expect(page.locator('textarea')).toBeVisible();
}

test('两端标签：添加/双击修改/清空/撤销重做/刷新持久化/拖动跟随', async ({ page }) => {
  const docId = `e2e-end-label-${Date.now()}`;
  await createLineScene(page, docId);

  await addLabelViaBar(page, '起点标签', '1');
  await expect.poll(async () => (await lineData(page)).startLabel).toBe('1');
  await addLabelViaBar(page, '终点标签', '0..*');
  await expect.poll(async () => (await lineData(page)).endLabel).toBe('0..*');
  expect((await labelAnchors(page)).start).not.toBeNull();

  // 刷新恢复：两个字段逐值保真（DOM 标签由 vm 数据重绘）
  await page.waitForTimeout(300);
  await page.reload();
  await waitForSynced(page);
  expect(await lineData(page)).toMatchObject({ startLabel: '1', endLabel: '0..*' });

  // 双击起点标签改值；双击终点标签清空（空串写 undefined）
  await selectLine(page);
  await dblClickLabel(page, 'start');
  await page.locator('textarea').fill('0..1');
  await page.locator('textarea').press('Enter');
  await expect.poll(async () => (await lineData(page)).startLabel).toBe('0..1');
  await dblClickLabel(page, 'end');
  await page.locator('textarea').fill('');
  await page.locator('textarea').press('Enter');
  await expect.poll(async () => (await lineData(page)).endLabel).toBeUndefined();

  // undo 恢复终点标签；redo 再清空
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await lineData(page)).endLabel).toBe('0..*');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => (await lineData(page)).endLabel).toBeUndefined();

  // 拖动起点宿主下移：起点标签锚点跟随（重路由后由 lineEndLabels 探针读）
  await selectLine(page);
  const before = (await labelAnchors(page)).start!.y;
  const { points } = await lineData(page);
  const c = await canvasOffset(page);
  const hostX = points[0]![0] + c.left - 20; // 锚点附近左侧宿主
  const hostY = points[0]![1] + c.top;
  await page.mouse.move(hostX, hostY);
  await page.mouse.down();
  await page.mouse.move(hostX, hostY + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  await selectLine(page);
  const after = (await labelAnchors(page)).start!.y;
  expect(after - before).toBeGreaterThan(10);

  await page.evaluate((id) => indexedDB.deleteDatabase(`spinth-doc:${id}`), docId);
});

test('两端标签：复制粘贴保留字段；只读态双击/操作栏不进编辑', async ({ page }) => {
  const docId = `e2e-end-label-copy-${Date.now()}`;
  await createLineScene(page, docId);
  await addLabelViaBar(page, '起点标签', '1');
  await addLabelViaBar(page, '终点标签', '0..*');
  await expect.poll(async () => (await lineData(page)).endLabel).toBe('0..*');

  // 选中线复制粘贴：新线保留两端字段；撤销一步回退
  await selectLine(page);
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await page.waitForTimeout(350);
  expect(await lineCount(page)).toBe(2);
  const copied = await page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            vmStates: Array<Record<string, unknown>>;
            engine: { getModelById(id: string): { toJSON(): unknown } | undefined };
          };
        };
      }
    ).__spinthDebug.__debug;
    return d.vmStates
      .filter((s) => s.type === 'LINE')
      .map((s) => d.engine.getModelById(String(s.id))!.toJSON() as Record<string, unknown>);
  });
  expect(copied.some((l) => l.startLabel === '1' && l.endLabel === '0..*')).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => lineCount(page)).toBe(1);

  // 只读：操作栏不出现；双击标签不出 textarea
  await selectLine(page);
  const anchors = await labelAnchors(page);
  const c = await canvasOffset(page);
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(false);
  });
  await page.waitForTimeout(250);
  await expect(page.locator('[data-spinth-action-bar]')).toHaveCount(0);
  await page.mouse.dblclick(anchors.start!.x + c.left, anchors.start!.y + c.top);
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(true);
  });

  await page.evaluate((id) => indexedDB.deleteDatabase(`spinth-doc:${id}`), docId);
});
