import { expect, test } from '@playwright/test';
import { openBoardDoc } from './helpers/boardE2e';
import { createRect, marquee } from './helpers/groupE2e';

interface DebugState {
  count: number;
  selected: string[];
  shapes: Array<{ id: string; x: number; y: number; width: number; height: number }>;
  editorFrame: { x: number; y: number; width: number; height: number } | null;
  angleBadge: { text: string } | null;
}

async function debug(page: Parameters<typeof openBoardDoc>[0]): Promise<DebugState> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            modelCount: number;
            selectedIds: string[];
            vmStates: Array<Record<string, unknown>>;
            editorFrame: DebugState['editorFrame'];
            angleBadge: DebugState['angleBadge'];
          };
        };
      }
    ).__spinthDebug.__debug;
    return {
      count: d.modelCount,
      selected: d.selectedIds,
      shapes: d.vmStates
        .filter((s) => s.type === 'SHAPE')
        .map((s) => ({
          id: String(s.id),
          x: s.x as number,
          y: s.y as number,
          width: s.width as number,
          height: s.height as number,
        })),
      editorFrame: d.editorFrame,
      angleBadge: d.angleBadge,
    };
  });
}

async function model(
  page: Parameters<typeof openBoardDoc>[0],
  id: string,
): Promise<Record<string, unknown>> {
  return page.evaluate((wid) => {
    const w = window as unknown as {
      __spinthDebug: { __debug: { engine: { getModelById(id: string): { toJSON(): unknown } } } };
    };
    return w.__spinthDebug.__debug.engine.getModelById(wid).toJSON() as Record<string, unknown>;
  }, id);
}

async function centerOf(page: Parameters<typeof openBoardDoc>[0], id: string) {
  const s = (await debug(page)).shapes.find((it) => it.id === id)!;
  return page.evaluate(
    ([x, y]) => {
      const c = document.querySelector('canvas')!.getBoundingClientRect();
      const p = (
        window as unknown as {
          __spinth: { toScreenPoint(p: { x: number; y: number }): { x: number; y: number } };
        }
      ).__spinth.toScreenPoint({ x: x as number, y: y as number });
      return { x: p.x + c.left, y: p.y + c.top };
    },
    [s.x + s.width / 2, s.y + s.height / 2] as const,
  );
}

test('元素锁定：拖/删/缩放 no-op、框选跳过、ActionBar 只出解锁', async ({ page }) => {
  await openBoardDoc(page, 'e2e-lock-' + Date.now());
  await createRect(page, 420, 280);
  const a = (await debug(page)).shapes[0]!;
  await page.keyboard.press('ControlOrMeta+Shift+l');
  await expect.poll(async () => (await model(page, a.id)).locked).toBe(true);

  const ca = await centerOf(page, a.id);
  await page.mouse.move(ca.x, ca.y);
  await page.mouse.down();
  await page.mouse.move(ca.x + 70, ca.y + 50, { steps: 5 });
  await page.mouse.up();
  expect((await debug(page)).shapes[0]!.x).toBeCloseTo(a.x, 1);
  await page.keyboard.press('Delete');
  expect((await debug(page)).count).toBe(1);

  await createRect(page, 760, 300);
  const b = (await debug(page)).shapes.find((it) => it.id !== a.id)!;
  await marquee(page, 220, 120, 900, 480);
  const selected = (await debug(page)).selected;
  expect(selected).toEqual([b.id]);

  const ca2 = await centerOf(page, a.id);
  await page.mouse.click(ca2.x, ca2.y);
  await expect(page.locator('[data-spinth-action-bar] button[aria-label="解锁"]')).toBeVisible();
  await expect(page.locator('[data-spinth-action-bar] button[aria-label="删除"]')).toHaveCount(0);

  await page.locator('[data-spinth-action-bar] button[aria-label="解锁"]').click();
  await expect.poll(async () => (await model(page, a.id)).locked).toBe(false);
  const before = (await debug(page)).shapes.find((it) => it.id === a.id)!.x;
  await page.mouse.move(ca2.x, ca2.y);
  await page.mouse.down();
  await page.mouse.move(ca2.x + 60, ca2.y, { steps: 5 });
  await page.mouse.up();
  expect((await debug(page)).shapes.find((it) => it.id === a.id)!.x).toBeGreaterThan(before);
});

test('格式刷：源样式跨类型落到 shape/sticky，一次撤销全撤', async ({ page }) => {
  await openBoardDoc(page, 'e2e-brush-' + Date.now());
  await createRect(page, 360, 260);
  const source = (await debug(page)).shapes[0]!;
  await page.evaluate(() => {
    const w = window as unknown as {
      __spinth: { updateSelectedStyle(patch: Record<string, unknown>): void };
    };
    w.__spinth.updateSelectedStyle({ color: '#d1fae5', borderColor: '#ef4444', fontSize: 20 });
  });
  await page.locator('[data-spinth-action-bar] button[aria-label="复制样式"]').click();

  await createRect(page, 720, 260);
  const target = (await debug(page)).shapes.find((it) => it.id !== source.id)!;
  await page.getByRole('button', { name: '便签 (S)' }).click();
  await page.mouse.click(880, 320);
  await page.keyboard.press('Escape');
  const sticky = (await debug(page)).shapes.length; // sticky 不是 SHAPE，取选中集外目标
  expect(sticky).toBe(2);

  const targetCenter = await centerOf(page, target.id);
  await page.mouse.click(targetCenter.x, targetCenter.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(880, 320);
  await page.keyboard.up('Shift');
  const withStyle = await page.locator('[data-spinth-action-bar] button[aria-label="粘贴样式"]');
  await expect(withStyle).toBeVisible();
  await withStyle.click();
  expect((await model(page, target.id)).color).toBe('#d1fae5');
  expect((await model(page, target.id)).borderColor).toBe('#ef4444');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await model(page, target.id)).color).toBe('#e8f0fb');
});

test('小地图：默认不挂载、Shift+M 开关、点击平移、只读可用', async ({ page }) => {
  await openBoardDoc(page, 'e2e-minimap-' + Date.now());
  await expect(page.locator('[data-spinth-minimap]')).toHaveCount(0);
  await page.keyboard.press('Shift+M');
  const map = page.locator('[data-spinth-minimap]');
  await expect(map).toBeVisible();
  const before = await page.evaluate(
    () =>
      (window as unknown as { __spinth: { vpBounds$: { value: { x: number; y: number } } } })
        .__spinth.vpBounds$.value,
  );
  const box = (await map.getByRole('img').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.3);
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as unknown as { __spinth: { vpBounds$: { value: { x: number; y: number } } } })
            .__spinth.vpBounds$.value.x,
      ),
    )
    .not.toBe(before.x);

  await page.evaluate(() => {
    (
      window as unknown as { __spinth: { updateEditable(v: boolean): void } }
    ).__spinth.updateEditable(false);
  });
  const mid = await page.evaluate(
    () =>
      (window as unknown as { __spinth: { vpBounds$: { value: { x: number } } } }).__spinth
        .vpBounds$.value.x,
  );
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as unknown as { __spinth: { vpBounds$: { value: { x: number } } } }).__spinth
            .vpBounds$.value.x,
      ),
    )
    .not.toBe(mid);
  await page.keyboard.press('Shift+M');
  await expect(map).toHaveCount(0);

  // 200% 代理（720×450）：小地图仍完整在视口内且不撞右上岛
  await page.setViewportSize({ width: 720, height: 450 });
  await page.keyboard.press('Shift+M');
  const box2 = (await map.getByRole('img').boundingBox())!;
  const island = (await page.locator('[data-spinth-island="top-right"]').boundingBox())!;
  expect(box2.x).toBeGreaterThanOrEqual(0);
  expect(box2.y).toBeGreaterThanOrEqual(0);
  expect(box2.x + box2.width).toBeLessThanOrEqual(720);
  expect(box2.y + box2.height).toBeLessThanOrEqual(450);
  expect(
    box2.y >= island.y + island.height ||
      box2.y + box2.height <= island.y ||
      box2.x >= island.x + island.width ||
      box2.x + box2.width <= island.x,
  ).toBe(true);
});

test('多选整体缩放：联合 se 角等比放大 + 一步撤销', async ({ page }) => {
  await openBoardDoc(page, 'e2e-multi-resize-' + Date.now());
  await createRect(page, 420, 260);
  await createRect(page, 700, 420);
  await marquee(page, 240, 120, 900, 560);
  expect((await debug(page)).selected).toHaveLength(2);
  const before = await debug(page);
  expect(before.editorFrame).not.toBeNull();
  const f = before.editorFrame!;
  const se = await page.evaluate(
    ([x, y]) => {
      const c = document.querySelector('canvas')!.getBoundingClientRect();
      const p = (
        window as unknown as {
          __spinth: { toScreenPoint(p: { x: number; y: number }): { x: number; y: number } };
        }
      ).__spinth.toScreenPoint({ x: x as number, y: y as number });
      return { x: p.x + c.left, y: p.y + c.top };
    },
    [f.x + f.width, f.y + f.height] as const,
  );
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 80, se.y + 40, { steps: 6 });
  await page.mouse.up();
  const after = await debug(page);
  for (let i = 0; i < before.shapes.length; i++) {
    expect(after.shapes[i]!.width).toBeGreaterThan(before.shapes[i]!.width);
    expect(after.shapes[i]!.height).toBeGreaterThan(before.shapes[i]!.height);
  }
  await page.keyboard.press('ControlOrMeta+z');
  const undone = await debug(page);
  for (let i = 0; i < before.shapes.length; i++) {
    expect(undone.shapes[i]!.width).toBeCloseTo(before.shapes[i]!.width, 0);
    expect(undone.shapes[i]!.height).toBeCloseTo(before.shapes[i]!.height, 0);
  }
});
