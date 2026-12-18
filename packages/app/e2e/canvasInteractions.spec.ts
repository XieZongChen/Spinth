import { expect, test, type Page } from '@playwright/test';
import { waitForSynced } from './helpers/boardE2e';

/**
 * Batch 1 高频白板交互 E2E（docs/03-render-and-interaction/selection-and-transform.md，
 * docs/03-render-and-interaction/clipboard-and-shortcuts.md，docs/03-render-and-interaction/render-engine.md）：
 * Hover 轮廓 / 全选 / Cmd+D 复写与智能等距 / Alt+拖拽克隆 / 中键与空格平移。
 * 断言走 __spinthDebug.__debug 与 __spinth 公开流；坐标从探针世界值 + canvas rect 反推。
 */

interface IProbe {
  modelCount: number;
  selectedIds: string[];
  vmStates: Array<Record<string, unknown>>;
  hoveredId: string | null;
  editingWidgetId: string | null;
  sizeBadge: { text: string; x: number; y: number } | null;
  refLineSegments: {
    v: Array<{ pos: number; start: number; end: number }>;
    h: Array<{ pos: number; start: number; end: number }>;
  };
}

interface ShapeSnap {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function openBoard(page: Page, docId: string): Promise<void> {
  await page.goto(`/?doc=${docId}`);
  await waitForSynced(page);
  await page.waitForFunction(
    () => !!(window as unknown as { __spinthDebug?: unknown }).__spinthDebug,
    undefined,
    { timeout: 10_000 },
  );
}

async function probe(page: Page): Promise<IProbe> {
  return page.evaluate(() => {
    const d = (window as unknown as { __spinthDebug: { __debug: IProbe } }).__spinthDebug.__debug;
    return {
      modelCount: d.modelCount,
      selectedIds: [...d.selectedIds],
      vmStates: d.vmStates,
      hoveredId: d.hoveredId ?? null,
      editingWidgetId: d.editingWidgetId ?? null,
      sizeBadge: d.sizeBadge ?? null,
      refLineSegments: d.refLineSegments ?? { v: [], h: [] },
    };
  });
}

async function vpBounds(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __spinth: {
        vpBounds$: { getValue(): { x: number; y: number; width: number; height: number } };
      };
    };
    return w.__spinth.vpBounds$.getValue();
  });
}

async function cursorMode(page: Page): Promise<string> {
  return page.evaluate(() => {
    const w = window as unknown as { __spinth: { cursorMode$: { getValue(): string } } };
    return w.__spinth.cursorMode$.getValue();
  });
}

async function canvasCursor(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector('canvas')!.style.cursor);
}

async function screenOf(page: Page, wx: number, wy: number): Promise<{ x: number; y: number }> {
  const rect = await page.evaluate(() => document.querySelector('canvas')!.getBoundingClientRect());
  return { x: wx + rect.left, y: wy + rect.top };
}

function shapesOf(p: IProbe): ShapeSnap[] {
  return p.vmStates
    .filter((s) => s.type === 'SHAPE')
    .map((s) => ({
      id: String(s.id),
      x: Number(s.x),
      y: Number(s.y),
      width: Number(s.width),
      height: Number(s.height),
    }))
    .sort((a, b) => a.x - b.x);
}

function shapeById(p: IProbe, id: string): ShapeSnap {
  const shape = shapesOf(p).find((s) => s.id === id);
  expect(shape, `缺少形状 ${id}`).toBeDefined();
  return shape!;
}

async function createRect(page: Page, cx: number, cy: number): Promise<ShapeSnap> {
  await page.getByRole('button', { name: '图形 (R)' }).click();
  await page.mouse.move(cx - 60, cy - 40);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 40, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const p = await probe(page);
  const shape = shapeById(p, p.selectedIds[0]!);
  return shape;
}

async function connectShapes(page: Page, a: ShapeSnap, b: ShapeSnap): Promise<void> {
  const p1 = await screenOf(page, a.x + a.width / 2, a.y + a.height / 2);
  const p2 = await screenOf(page, b.x + b.width / 2, b.y + b.height / 2);
  await page.getByRole('button', { name: /连线/ }).click();
  await page.mouse.move(p1.x, p1.y);
  await page.mouse.down();
  await page.mouse.move(p2.x, p2.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}

test('Hover：未选中形状出现 hover id，选中抑制，移出画布隐藏', async ({ page }) => {
  await openBoard(page, `e2e-ci-hover-${Date.now()}`);
  const shape = await createRect(page, 450, 300);
  const center = await screenOf(page, shape.x + shape.width / 2, shape.y + shape.height / 2);

  // 创建后保持选中 → 悬停轮廓抑制
  await page.mouse.move(center.x, center.y);
  await expect.poll(async () => (await probe(page)).hoveredId).toBeNull();

  // 清选区后悬停出现；移开消失；移出画布消失
  await page.mouse.click(150, 150);
  await page.waitForTimeout(200);
  await page.mouse.move(center.x, center.y);
  await expect.poll(async () => (await probe(page)).hoveredId).toBe(shape.id);

  await page.mouse.move(300, 520);
  await expect.poll(async () => (await probe(page)).hoveredId).toBeNull();

  await page.mouse.move(center.x, center.y);
  await expect.poll(async () => (await probe(page)).hoveredId).toBe(shape.id);
  await page.mouse.move(720, 20); // 顶栏（canvas 外）
  await expect.poll(async () => (await probe(page)).hoveredId).toBeNull();
});

test('全选：右键菜单空画布禁用/有件可用；Cmd+A 全选并可删除', async ({ page }) => {
  await openBoard(page, `e2e-ci-selectall-${Date.now()}`);
  const menu = page.locator('[data-spinth-context-menu]');

  await page.mouse.click(300, 300, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: '全选' })).toBeDisabled();
  await page.keyboard.press('Escape');

  await createRect(page, 450, 300);
  await createRect(page, 750, 300);
  await page.mouse.click(300, 520, { button: 'right' });
  await expect(menu.getByRole('menuitem', { name: '全选' })).toBeEnabled();
  await menu.getByRole('menuitem', { name: '全选' }).click();
  await page.waitForTimeout(200);
  expect((await probe(page)).selectedIds).toHaveLength(2);

  await page.keyboard.press('Escape'); // 清选区
  await page.keyboard.press('ControlOrMeta+a');
  await page.waitForTimeout(200);
  expect((await probe(page)).selectedIds).toHaveLength(2);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(200);
  expect((await probe(page)).modelCount).toBe(0);
});

test('Cmd+D：形状+锚定线复制后连线指向新副本，一步撤销', async ({ page }) => {
  await openBoard(page, `e2e-ci-dup-line-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  const b = await createRect(page, 800, 300);
  await connectShapes(page, a, b);
  const before = await probe(page);
  expect(before.modelCount).toBe(3);

  await page.keyboard.press('ControlOrMeta+a');
  await page.waitForTimeout(200);
  expect((await probe(page)).selectedIds).toHaveLength(3);

  await page.keyboard.press('ControlOrMeta+d');
  await page.waitForTimeout(400);
  const after = await probe(page);
  expect(after.modelCount).toBe(6);
  const oldLines = before.vmStates.filter((s) => s.type === 'LINE');
  const newLine = after.vmStates.find(
    (s) => s.type === 'LINE' && !oldLines.some((o) => o.id === s.id),
  );
  expect(newLine).toBeDefined();
  const newShapeIds = shapesOf(after)
    .filter((s) => !shapesOf(before).some((o) => o.id === s.id))
    .map((s) => s.id);
  expect(newShapeIds).toHaveLength(2);
  expect(newShapeIds).toContain(String(newLine!.startNodeId));
  expect(newShapeIds).toContain(String(newLine!.endNodeId));
  expect(String(newLine!.startNodeId)).not.toBe(a.id);
  expect(String(newLine!.endNodeId)).not.toBe(b.id);

  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(300);
  expect((await probe(page)).modelCount).toBe(3);
});

test('Cmd+D 智能等距：拖动副本后再次复写，相邻间距相等', async ({ page }) => {
  await openBoard(page, `e2e-ci-dup-step-${Date.now()}`);
  const a = await createRect(page, 450, 300);

  await page.keyboard.press('ControlOrMeta+d');
  await page.waitForTimeout(300);
  const p1 = await probe(page);
  expect(p1.modelCount).toBe(2);
  const bId = p1.selectedIds[0]!;
  const b = shapeById(p1, bId);
  expect(b.id).not.toBe(a.id);

  const bc = await screenOf(page, b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.move(bc.x, bc.y);
  await page.mouse.down();
  await page.mouse.move(bc.x + 100, bc.y, { steps: 8 });
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(350);
  const p2 = await probe(page);
  const b2 = shapeById(p2, bId);

  await page.keyboard.press('ControlOrMeta+d');
  await page.waitForTimeout(300);
  const p3 = await probe(page);
  expect(p3.modelCount).toBe(3);
  const c = shapeById(p3, p3.selectedIds[0]!);
  // 智能等距按「上一段位移向量」等距：x/y 两轴分别与 A→B 的向量一致
  const gapX1 = b2.x - a.x;
  const gapY1 = b2.y - a.y;
  expect(gapX1).toBeGreaterThan(50);
  expect(Math.abs(c.x - b2.x - gapX1)).toBeLessThan(2.5);
  expect(Math.abs(c.y - b2.y - gapY1)).toBeLessThan(2.5);
});

test('Alt+拖拽：拖拽期零写库、原件不动；松手落新副本并一步撤销', async ({ page }) => {
  await openBoard(page, `e2e-ci-alt-drag-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  await page.mouse.click(150, 150);
  await page.waitForTimeout(200);
  const before = shapeById(await probe(page), a.id);
  const center = await screenOf(page, before.x + before.width / 2, before.y + before.height / 2);

  await page.keyboard.down('Alt');
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 120, center.y + 60, { steps: 8 });
  await page.waitForTimeout(120);

  const mid = await probe(page);
  expect(mid.modelCount).toBe(1);
  const midShape = shapeById(mid, a.id);
  expect(Math.abs(midShape.x - before.x)).toBeLessThan(0.5);
  expect(Math.abs(midShape.y - before.y)).toBeLessThan(0.5);

  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.waitForTimeout(400);

  const after = await probe(page);
  expect(after.modelCount).toBe(2);
  const original = shapeById(after, a.id);
  expect(Math.abs(original.x - before.x)).toBeLessThan(0.5);
  expect(Math.abs(original.y - before.y)).toBeLessThan(0.5);
  const copy = shapesOf(after).find((s) => s.id !== a.id)!;
  expect(Math.abs(copy.x - before.x - 120)).toBeLessThan(3);
  expect(Math.abs(copy.y - before.y - 60)).toBeLessThan(3);
  expect(after.selectedIds).toEqual([copy.id]);

  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(300);
  expect((await probe(page)).modelCount).toBe(1);
});

test('空格平移先松 Space 再松左键：不卡 grabbing、不误进内联编辑', async ({ page }) => {
  await openBoard(page, `e2e-ci-space-pending-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  const before = await vpBounds(page);
  const beforeShape = shapeById(await probe(page), a.id);

  await page.locator('#stage-container').focus();
  await page.keyboard.down('Space');
  await page.waitForTimeout(80);
  const center = await screenOf(page, a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 120, center.y + 80, { steps: 8 });
  await page.waitForTimeout(80);

  // 先松 Space：延迟收口；routing 仍暂停，pointerup 不会漏进选择器
  await page.keyboard.up('Space');
  await page.waitForTimeout(50);
  await page.mouse.up();
  await page.waitForTimeout(250);

  const after = await vpBounds(page);
  expect(Math.abs(before.x - after.x - 120)).toBeLessThan(2);
  expect(Math.abs(before.y - after.y - 80)).toBeLessThan(2);
  expect(await canvasCursor(page)).not.toBe('grabbing');
  const p = await probe(page);
  expect(p.editingWidgetId).toBeNull();
  expect(p.selectedIds).toEqual([a.id]);
  const afterShape = shapeById(p, a.id);
  expect(Math.abs(afterShape.x - beforeShape.x)).toBeLessThan(0.5);
  expect(Math.abs(afterShape.y - beforeShape.y)).toBeLessThan(0.5);
});

test('无 Alt 起拖途中按 Alt 克隆，Cmd+D 沿该位移继续连拍', async ({ page }) => {
  await openBoard(page, `e2e-ci-mid-alt-clone-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  const before = shapeById(await probe(page), a.id);
  const center = await screenOf(page, before.x + before.width / 2, before.y + before.height / 2);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 40, center.y + 20, { steps: 4 }); // 无 Alt：普通移动
  await page.keyboard.down('Alt');
  await page.waitForTimeout(30);
  await page.mouse.move(center.x + 120, center.y + 60, { steps: 6 }); // 途中 Alt：克隆预览
  await page.waitForTimeout(120);

  const mid = await probe(page);
  expect(mid.modelCount).toBe(1);
  const midOriginal = shapeById(mid, a.id);
  expect(Math.abs(midOriginal.x - before.x)).toBeLessThan(0.5);
  expect(Math.abs(midOriginal.y - before.y)).toBeLessThan(0.5);

  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.waitForTimeout(500);

  const after = await probe(page);
  expect(after.modelCount).toBe(2);
  const original = shapeById(after, a.id);
  expect(Math.abs(original.x - before.x)).toBeLessThan(0.5);
  expect(Math.abs(original.y - before.y)).toBeLessThan(0.5);
  const copy = shapesOf(after).find((s) => s.id !== a.id)!;
  expect(Math.abs(copy.x - before.x - 120)).toBeLessThan(3);
  expect(Math.abs(copy.y - before.y - 60)).toBeLessThan(3);
  expect(after.selectedIds).toEqual([copy.id]);

  await page.keyboard.press('ControlOrMeta+d');
  await page.waitForTimeout(400);
  const p3 = await probe(page);
  expect(p3.modelCount).toBe(3);
  const third = shapeById(p3, p3.selectedIds[0]!);
  expect(Math.abs(third.x - copy.x - (copy.x - before.x))).toBeLessThan(2.5);
  expect(Math.abs(third.y - copy.y - (copy.y - before.y))).toBeLessThan(2.5);
});

test('中键拖拽平移视口（只读无关的视图导航）', async ({ page }) => {
  await openBoard(page, `e2e-ci-middle-${Date.now()}`);
  const before = await vpBounds(page);
  await page.mouse.move(700, 450);
  await page.mouse.down({ button: 'middle' });
  await page.waitForTimeout(80);
  expect(await canvasCursor(page)).toBe('grabbing');
  await page.mouse.move(820, 530, { steps: 8 });
  await page.waitForTimeout(80);
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(200);

  const after = await vpBounds(page);
  expect(Math.abs(before.x - after.x - 120)).toBeLessThan(2);
  expect(Math.abs(before.y - after.y - 80)).toBeLessThan(2);
  expect(after.width).toBeCloseTo(before.width, 1);
});

test('缩放实时 W × H 尺寸胶囊：按下显示、move 更新、松手隐藏且落库一致', async ({ page }) => {
  await openBoard(page, `e2e-ci-size-badge-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  expect((await probe(page)).sizeBadge).toBeNull();

  const se = await screenOf(page, a.x + a.width, a.y + a.height);
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 40, se.y + 30, { steps: 6 });

  await expect.poll(async () => (await probe(page)).sizeBadge?.text).toBe('160 × 110');
  const mid = await probe(page);
  expect(mid.sizeBadge!.x).toBeCloseTo(a.x + 80, 0);
  expect(mid.sizeBadge!.y).toBeCloseTo(a.y + 110 + 10, 0);

  await page.mouse.up();
  await expect.poll(async () => (await probe(page)).sizeBadge).toBeNull();
  const after = shapeById(await probe(page), a.id);
  expect(after.width).toBeCloseTo(160, 0);
  expect(after.height).toBeCloseTo(110, 0);
});

test('局部智能参考线：拖动对齐时跨度覆盖两形状联合区间，松手清空', async ({ page }) => {
  await openBoard(page, `e2e-ci-refspan-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  const b = await createRect(page, 800, 400);
  const bc = await screenOf(page, b.x + b.width / 2, b.y + b.height / 2);

  await page.mouse.move(bc.x, bc.y);
  await page.mouse.down();
  await page.mouse.move(bc.x, bc.y - 100, { steps: 8 });
  await page.waitForTimeout(150);

  const mid = await probe(page);
  const seg = mid.refLineSegments.h.find((s) => Math.abs(s.pos - a.y) < 1.5);
  expect(seg).toBeDefined();
  expect(seg!.start).toBeCloseTo(a.x, 0);
  expect(seg!.end).toBeCloseTo(b.x + b.width, 0);
  const vp = await vpBounds(page);
  expect(seg!.end - seg!.start).toBeLessThan(vp.width);

  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await probe(page)).refLineSegments).toEqual({ v: [], h: [] });
});

test('空格临时平移：不改 cursorMode、不移动元素、工具坞激活态与选区保持', async ({ page }) => {
  await openBoard(page, `e2e-ci-space-${Date.now()}`);
  const a = await createRect(page, 450, 300);
  const selectBtn = page.locator('[data-spinth-toolbar] button[aria-label*="选择"]');
  await expect(selectBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await cursorMode(page)).toBe('cursor');
  const before = await vpBounds(page);
  const beforeShape = shapeById(await probe(page), a.id);

  await page.locator('#stage-container').focus();
  await page.keyboard.down('Space');
  await page.waitForTimeout(80);
  expect(await canvasCursor(page)).toBe('grab');

  const center = await screenOf(page, a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 120, center.y + 80, { steps: 8 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.keyboard.up('Space');
  await page.waitForTimeout(200);

  const after = await vpBounds(page);
  expect(Math.abs(before.x - after.x - 120)).toBeLessThan(2);
  expect(Math.abs(before.y - after.y - 80)).toBeLessThan(2);
  expect(await cursorMode(page)).toBe('cursor');
  await expect(selectBtn).toHaveAttribute('aria-pressed', 'true');
  const p = await probe(page);
  expect(p.modelCount).toBe(1);
  expect(p.selectedIds).toEqual([a.id]);
  const afterShape = shapeById(p, a.id);
  expect(Math.abs(afterShape.x - beforeShape.x)).toBeLessThan(0.5);
  expect(Math.abs(afterShape.y - beforeShape.y)).toBeLessThan(0.5);
});

test('视口滚轮：裸滚轮与 Ctrl/Cmd 缩放，Shift+滚轮平移，且零 pageerror', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await openBoard(page, `e2e-ci-wheel-${Date.now()}`);
  const scale = (): Promise<number> =>
    page.evaluate(() =>
      (
        window as unknown as { __spinth: { vpScale$: { getValue(): number } } }
      ).__spinth.vpScale$.getValue(),
    );
  await page.mouse.move(1100, 700);
  const bareBefore = await scale();
  await page.mouse.wheel(0, -120);
  await expect.poll(scale).not.toBe(bareBefore);
  expect(errors).toEqual([]);

  for (const mod of ['Control', 'Meta'] as const) {
    const before = await scale();
    await page.keyboard.down(mod);
    await page.mouse.wheel(0, -120);
    await page.keyboard.up(mod);
    await expect.poll(scale).not.toBe(before);
  }
  expect(errors).toEqual([]);

  const b0 = await vpBounds(page);
  const scaleBeforePan = await scale();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 160);
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await vpBounds(page)).x).not.toBe(b0.x);
  expect(await scale()).toBeCloseTo(scaleBeforePan, 5);
  expect(errors).toEqual([]);
});
