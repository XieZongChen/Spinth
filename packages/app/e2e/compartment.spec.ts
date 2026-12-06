/** COMPARTMENT E2E（docs/04-widgets-and-diagrams/uml-class-and-er.md）：无工具坞入口，经 dev engine.add 造件；
 *  逐栏 plain 编辑 / autoHeight / ActionBar / 容器归属 / 编组 / 复制 / 只读 /
 *  连线锚定 / 项目文件往返。 */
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
import { barPick } from './helpers/widgetProbeE2e';

const TOP_BAR = 44;

interface Cpt {
  id: string;
  type: string;
  variant?: string;
  stereotype?: string;
  header?: string;
  sections?: string[];
  color?: string;
  borderColor?: string;
  borderWidth?: number;
  autoHeight?: boolean;
  groupId?: string;
  parentId?: string;
  startNodeId?: string | null;
  endNodeId?: string | null;
  points?: Array<{ x: number; y: number }>;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Layout {
  headerRect: { x: number; y: number; width: number; height: number };
  headerTextRect: { x: number; y: number; width: number; height: number };
  stereotypeRect: { x: number; y: number; width: number; height: number } | null;
  sectionRects: Array<{ x: number; y: number; width: number; height: number }>;
  dividerYs: number[];
  contentHeight: number;
}

async function modelOf(page: Page, id: string): Promise<Cpt | null> {
  return page.evaluate((widgetId) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { getModelById(id: string): { toJSON(): unknown } | undefined } };
        };
      }
    ).__spinthDebug.__debug.engine;
    return (eng.getModelById(widgetId)?.toJSON() as Cpt | undefined) ?? null;
  }, id);
}

async function selectedIds(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { selectedIds: string[] } } }).__spinthDebug
        .__debug.selectedIds,
  );
}

async function layoutOf(page: Page): Promise<Layout | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { compartmentLayout: Layout | null } };
        }
      ).__spinthDebug.__debug.compartmentLayout,
  );
}

async function worldToClient(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ x, y }) => {
      const vp = (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              viewport: { worldToClient(p: { x: number; y: number }): { x: number; y: number } };
            };
          };
        }
      ).__spinthDebug.__debug.viewport;
      return vp.worldToClient({ x, y });
    },
    { x, y },
  );
}

async function engineAdd(page: Page, widgets: Array<Record<string, unknown>>): Promise<string[]> {
  const ids = await page.evaluate((ws) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug.engine;
    const out: string[] = [];
    for (const w of ws) {
      const id = `e2e-${Math.random().toString(36).slice(2, 10)}`;
      out.push(id);
      eng.add({ id, zOrder: eng.genInitialOrder(), ...w });
    }
    return out;
  }, widgets);
  await page.waitForTimeout(350);
  return ids;
}

async function addCompartment(page: Page, extra: Record<string, unknown>): Promise<string> {
  const [id] = await engineAdd(page, [
    {
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'User',
      sections: ['', ''],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      width: 200,
      height: 132,
      ...extra,
    },
  ]);
  return id!;
}

async function addShape(page: Page, x: number, y: number): Promise<string> {
  const [id] = await engineAdd(page, [
    {
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x,
      y,
      width: 120,
      height: 80,
    },
  ]);
  return id!;
}

async function dblWorld(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.dblclick(x, y + TOP_BAR, { delay: 40 });
}

async function selectAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(x, y + TOP_BAR);
  await page.waitForTimeout(120);
}

async function fireClipboard(page: Page, kind: 'copy' | 'paste', plain?: string): Promise<string> {
  return page.evaluate(
    ({ kind, plain }) => {
      const dt = new DataTransfer();
      if (plain !== undefined) dt.setData('text/plain', plain);
      document.dispatchEvent(
        new ClipboardEvent(kind, { clipboardData: dt, bubbles: true, cancelable: true }),
      );
      return dt.getData('text/plain');
    },
    { kind, plain },
  );
}

test('类框：标题/两栏逐栏编辑、autoHeight、手动缩放锁定、刷新持久化', async ({ page }) => {
  const docId = `e2e-compartment-class-${Date.now()}`;
  await openBoardDoc(page, docId);
  const id = await addCompartment(page, { x: 300, y: 200 });
  await selectAt(page, 400, 266);
  await expect.poll(() => selectedIds(page)).toContain(id);

  await dblWorld(page, 400, 216);
  const ta = page.locator('textarea');
  await expect(ta).toBeVisible();
  // 编辑框必须落在类框世界坐标内（漏加 d.x/d.y 会飞到画布原点）
  const cptAtEdit = (await modelOf(page, id))!;
  const origin = await worldToClient(page, cptAtEdit.x, cptAtEdit.y);
  const box = (await ta.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(origin.x - 2);
  expect(box.y).toBeGreaterThanOrEqual(origin.y - 2);
  expect(box.x + box.width).toBeLessThanOrEqual(origin.x + cptAtEdit.width + 2);
  expect(box.y + box.height).toBeLessThanOrEqual(origin.y + cptAtEdit.height + 2);
  await ta.fill('Account');
  await page.keyboard.press('Enter');
  await expect(ta).toHaveCount(0);
  await expect.poll(async () => (await modelOf(page, id))?.header).toBe('Account');

  let layout = (await layoutOf(page))!;
  await dblWorld(page, 400, 200 + layout.sectionRects[0]!.y + 13);
  await ta.fill('- id\n- name');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(ta).toHaveCount(0);
  await expect.poll(async () => (await modelOf(page, id))?.sections?.[0]).toBe('- id\n- name');
  await expect
    .poll(async () => (await modelOf(page, id))?.height)
    .toBe((await layoutOf(page))!.contentHeight);

  layout = (await layoutOf(page))!;
  await dblWorld(page, 400, 200 + layout.sectionRects[1]!.y + 13);
  await ta.fill('+ save()\n+ load()');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(ta).toHaveCount(0);
  await expect
    .poll(async () => (await modelOf(page, id))?.sections?.[1])
    .toBe('+ save()\n+ load()');

  // 手动拉大右下角 → autoHeight:false；再编辑不再回缩
  const beforeResize = (await modelOf(page, id))!;
  await page.keyboard.press('Escape');
  await selectAt(
    page,
    beforeResize.x + beforeResize.width / 2,
    beforeResize.y + beforeResize.height / 2,
  );
  await page.mouse.move(
    beforeResize.x + beforeResize.width,
    beforeResize.y + beforeResize.height + TOP_BAR,
  );
  await page.mouse.down();
  await page.mouse.move(
    beforeResize.x + beforeResize.width + 40,
    beforeResize.y + beforeResize.height + 40 + TOP_BAR,
    { steps: 5 },
  );
  await page.mouse.up();
  await page.waitForTimeout(200);
  const resized = (await modelOf(page, id))!;
  expect(resized.autoHeight).toBe(false);
  expect(resized.height).toBeGreaterThan(beforeResize.height);

  layout = (await layoutOf(page))!;
  await dblWorld(page, 400, resized.y + layout.sectionRects[0]!.y + 13);
  await ta.fill('- id\n- name\n- email');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(ta).toHaveCount(0);
  await expect
    .poll(async () => (await modelOf(page, id))?.sections?.[0])
    .toBe('- id\n- name\n- email');
  await expect.poll(async () => (await modelOf(page, id))?.height).toBe(resized.height);
  await persisted(page);

  await page.reload();
  await ready(page);
  const afterReload = (await modelOf(page, id))!;
  expect(afterReload).toMatchObject({
    header: 'Account',
    sections: ['- id\n- name\n- email', '+ save()\n+ load()'],
    autoHeight: false,
  });
  await cleanupDoc(page, docId);
});

test('实体表：ER 行回显、变体/构造型/分栏 ActionBar、只读双击不编辑', async ({ page }) => {
  const docId = `e2e-compartment-entity-${Date.now()}`;
  await openBoardDoc(page, docId);
  const id = await addCompartment(page, {
    variant: 'entity',
    header: 'Order',
    sections: ['PK id uuid'],
    x: 300,
    y: 200,
    width: 220,
    height: 120,
  });
  await selectAt(page, 410, 260);
  await expect.poll(() => selectedIds(page)).toContain(id);

  const layout = (await layoutOf(page))!;
  await dblWorld(page, 410, 200 + layout.sectionRects[0]!.y + 13);
  const ta = page.locator('textarea');
  await expect(ta).toBeVisible();
  expect(await ta.inputValue()).toBe('PK id uuid');
  await ta.fill('PK id uuid\nFK user_id uuid\nemail varchar');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(ta).toHaveCount(0);
  await expect
    .poll(async () => (await modelOf(page, id))?.sections?.[0])
    .toBe('PK id uuid\nFK user_id uuid\nemail varchar');

  await barPick(page, '变体', '类');
  await expect.poll(async () => (await modelOf(page, id))?.variant).toBe('class');
  await expect.poll(async () => (await modelOf(page, id))?.sections?.length).toBe(2);
  await barPick(page, '构造型', 'interface');
  await expect.poll(async () => (await modelOf(page, id))?.stereotype).toBe('interface');
  await barPick(page, '分栏', '三栏');
  await expect.poll(async () => (await modelOf(page, id))?.sections?.length).toBe(3);
  await barPick(page, '变体', '实体');
  await expect.poll(async () => (await modelOf(page, id))?.variant).toBe('entity');
  await expect
    .poll(async () => (await modelOf(page, id))?.sections?.[0])
    .toBe('PK id uuid\nFK user_id uuid\nemail varchar');

  // 项 0.1：颜色/边框色必须走通用通道落库
  await barPick(page, '背景色', '#d1fae5');
  await expect.poll(async () => (await modelOf(page, id))?.color).toBe('#d1fae5');
  await barPick(page, '边框色', '#2563eb');
  await expect.poll(async () => (await modelOf(page, id))?.borderColor).toBe('#2563eb');

  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(false);
  });
  await expect(page.locator('[data-spinth-action-bar]')).toHaveCount(0);
  const before = (await modelOf(page, id))!;
  const afterLayout = (await layoutOf(page))!;
  await dblWorld(page, before.x + 100, before.y + afterLayout.headerTextRect.y + 10);
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(true);
  });
  await cleanupDoc(page, docId);
});

test('容器归属 / 编组 / 复制粘贴 / 删包连子删与一步 undo', async ({ page }) => {
  const docId = `e2e-compartment-container-${Date.now()}`;
  await openBoardDoc(page, docId);
  const [frameId] = await engineAdd(page, [
    {
      type: 'FRAME',
      title: 'Package',
      color: '#ffffff',
      borderStyle: 'solid',
      x: 250,
      y: 180,
      width: 500,
      height: 400,
    },
  ]);
  const childId = await addCompartment(page, { x: 300, y: 250 });
  await expect.poll(async () => (await modelOf(page, childId!))?.parentId).toBe(frameId);
  const child = (await modelOf(page, childId!))!;

  // 拖标题带：子随容器走
  await page.mouse.move(280, 198 + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(340, 238 + TOP_BAR, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const moved = (await modelOf(page, childId!))!;
  expect(moved.x).toBe(child.x + 60);
  expect(moved.y).toBe(child.y + 40);

  // 删容器连子删；一步 undo 同恢复（先 Escape 清选中，避免第二击进标题编辑）
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const movedFrame = (await modelOf(page, frameId!))!;
  await page.mouse.click(movedFrame.x + 30, movedFrame.y + 18 + TOP_BAR);
  await expect.poll(() => selectedIds(page)).toContain(frameId);
  await page.keyboard.press('Delete');
  await expect.poll(() => modelCount(page)).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => modelCount(page)).toBe(2);
  expect((await modelOf(page, childId!))?.parentId).toBe(frameId);

  // 复制粘贴分栏（先于编组，单选）：sections 随快照走
  await page.keyboard.press('Escape');
  await selectAt(page, 400, 330);
  const plain = await fireClipboard(page, 'copy');
  await fireClipboard(page, 'paste', plain);
  await expect.poll(() => modelCount(page)).toBe(3);
  const copies = (
    await page.evaluate(
      () =>
        (window as unknown as { __spinthDebug: { __debug: { vmStates: Cpt[] } } }).__spinthDebug
          .__debug.vmStates,
    )
  ).filter((v) => v.type === 'COMPARTMENT' && v.id !== childId);
  expect(copies).toHaveLength(1);
  expect(copies[0]!.header).toBe('User');

  // 编组：分栏 + 形状；Ctrl+G 落 groupId
  const shapeId = await addShape(page, 850, 250);
  await page.keyboard.press('Escape');
  await selectAt(page, 400, 330);
  await page.keyboard.down('Shift');
  await page.mouse.click(910, 290 + TOP_BAR);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(120);
  await page.keyboard.press('ControlOrMeta+g');
  await expect.poll(async () => (await modelOf(page, childId!))?.groupId).toBeTruthy();
  expect((await modelOf(page, shapeId))?.groupId).toBe((await modelOf(page, childId!))?.groupId);
  await cleanupDoc(page, docId);
});

test('连线锚定：从分栏边拉线落 startNodeId，拖动分栏端点跟随', async ({ page }) => {
  const docId = `e2e-compartment-line-${Date.now()}`;
  await openBoardDoc(page, docId);
  const id = await addCompartment(page, { x: 300, y: 200 });
  const shapeId = await addShape(page, 700, 250);

  await page.getByRole('button', { name: /连线/ }).click();
  await page.mouse.move(400, 266 + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(760, 290 + TOP_BAR, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  const lineId = await page.evaluate(
    () =>
      (
        window as unknown as { __spinthDebug: { __debug: { vmStates: Cpt[] } } }
      ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'LINE')!.id,
  );
  const lineBefore = (await modelOf(page, lineId))!;
  expect(lineBefore.startNodeId).toBe(id);
  expect(lineBefore.endNodeId).toBe(shapeId);
  const pointsBefore = JSON.stringify(lineBefore.points);

  await selectAt(page, 400, 266);
  await page.mouse.move(400, 266 + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(460, 306 + TOP_BAR, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const lineAfter = (await modelOf(page, lineId))!;
  expect(lineAfter.startNodeId).toBe(id);
  expect(JSON.stringify(lineAfter.points)).not.toBe(pointsBefore);
  await cleanupDoc(page, docId);
});

test('项目文件往返：variant/构造型/标题/分栏字段保留', async ({ page }) => {
  const docId = `e2e-compartment-project-${Date.now()}`;
  await openBoardDoc(page, docId);
  await addCompartment(page, {
    variant: 'class',
    stereotype: 'interface',
    header: 'Repository',
    sections: ['- id', '+ find()'],
    x: 280,
    y: 200,
  });
  await addCompartment(page, {
    variant: 'entity',
    header: 'Order',
    sections: ['PK id uuid', 'FK user_id uuid'],
    x: 600,
    y: 200,
  });
  const { path } = await exportViaMenu(page);
  await importViaInput(page, path);
  const imported = await waitForImportedNav(page, docId);
  await ready(page);
  await expect.poll(() => modelCount(page)).toBe(2);
  const states = await page.evaluate(() =>
    (
      window as unknown as { __spinthDebug: { __debug: { vmStates: Cpt[] } } }
    ).__spinthDebug.__debug.vmStates.filter((v) => v.type === 'COMPARTMENT'),
  );
  const cls = states.find((v) => v.variant === 'class')!;
  const ent = states.find((v) => v.variant === 'entity')!;
  expect(cls).toMatchObject({
    stereotype: 'interface',
    header: 'Repository',
    sections: ['- id', '+ find()'],
  });
  expect(ent).toMatchObject({ header: 'Order', sections: ['PK id uuid', 'FK user_id uuid'] });
  await cleanupDoc(page, imported);
});
