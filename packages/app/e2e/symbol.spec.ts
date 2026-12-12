/** 符号控件 E2E（docs/04-widgets-and-diagrams/symbols-and-network.md S-1..S-9）：创建/连击/编辑/标签几何/
 *  图形区锚定/种类切换/撤销持久化/只读/着色。断言走数据探针（docs/06-engineering/testing-and-visual.md）。 */
import { expect, test, type Page } from '@playwright/test';
import { openBoardDoc, waitForSynced } from './helpers/boardE2e';
import { probe } from './helpers/widgetProbeE2e';
import { modelCount } from './helpers/projectFileE2e';
import { waitRole } from './helpers/multiTabE2e';

/** 世界→屏幕纵偏移：顶栏 44px（clickCreateSlip 同款口径；初始视口 scale=1） */
const TOP_BAR = 0;

interface SymState {
  id: string;
  symbol: string;
  label: string;
  color?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function symbols(page: Page): Promise<SymState[]> {
  return page.evaluate(() =>
    (
      window as unknown as {
        __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
      }
    ).__spinthDebug.__debug.vmStates
      .filter((s) => s.type === 'SYMBOL')
      .map((s) => ({
        id: String(s.id),
        symbol: String(s.symbol),
        label: String(s.label ?? ''),
        ...(s.color !== undefined ? { color: String(s.color) } : {}),
        x: s.x as number,
        y: s.y as number,
        width: s.width as number,
        height: s.height as number,
      })),
  );
}

async function cursorMode(page: Page): Promise<string> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { cursorMode$: { getValue(): string } } }
    ).__spinth.cursorMode$.getValue(),
  );
}

async function pickSymbolTool(page: Page): Promise<void> {
  await page.keyboard.press('n');
  await expect.poll(() => cursorMode(page)).toBe('symbol');
}

test.beforeEach(async ({ page }) => {
  await openBoardDoc(page, `e2e-symbol-${Date.now()}`);
});

test('S-1 工具坞选符号 → 单击创建默认服务器，工具保持可连击', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  let syms = await symbols(page);
  expect(syms[0]!.symbol).toBe('net-server');
  // 默认尺寸 100×126，以点击点（世界 300,300）为中心
  expect(syms[0]!.width).toBe(100);
  expect(syms[0]!.height).toBe(126);
  expect(Math.abs(syms[0]!.x - (300 - 50))).toBeLessThan(1);
  expect(Math.abs(syms[0]!.y - (300 - 63))).toBeLessThan(1);
  // 单击创建：不选中、工具保持（连击放第二个）
  expect(await cursorMode(page)).toBe('symbol');
  await page.mouse.click(450, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(2);
  syms = await symbols(page);
  expect(syms.every((s) => s.symbol === 'net-server')).toBe(true);
});

test('S-2 拖拽创建尺寸跟手、松手选中回选择工具；<10px 滑移仍是单击', async ({ page }) => {
  await pickSymbolTool(page);
  // 拖拽 100×100（世界 400,400 → 500,500）
  await page.mouse.move(400, 400 + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(500, 500 + TOP_BAR, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => modelCount(page)).toBe(1);
  let syms = await symbols(page);
  expect(Math.abs(syms[0]!.width - 100)).toBeLessThan(1);
  expect(Math.abs(syms[0]!.height - 100)).toBeLessThan(1);
  // 拖拽创建：选中新件 + 回选择工具
  expect(await cursorMode(page)).toBe('cursor');
  const selected = await page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { selectedIds: string[] } };
        }
      ).__spinthDebug.__debug.selectedIds,
  );
  expect(selected).toEqual([syms[0]!.id]);

  // <10px 滑移 = 单击语义：默认尺寸、按下点居中、工具保持
  await pickSymbolTool(page);
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(705, 404, { steps: 3 }); // ~6.4px 屏幕位移
  await page.mouse.up();
  await expect.poll(() => modelCount(page)).toBe(2);
  syms = await symbols(page);
  expect(syms[1]!.width).toBe(100);
  expect(syms[1]!.height).toBe(126);
  expect(await cursorMode(page)).toBe('symbol');
});

test('S-3 双击进编辑：未输入 Esc 保持空标签，回车落库出现标签', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.keyboard.press('v');

  // 双击进编辑 → 未输入 Esc（Esc = 保存退出的 flush 语义下空入空出，docs/03-render-and-interaction/text-and-editing.md）
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toBeVisible();
  // 纯文本渲染控件：编辑态不挂富文本格式组
  await expect(page.locator('[data-spinth-rich-controls]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toBeHidden();
  expect((await symbols(page))[0]!.label).toBe('');

  // 双击 → 输入 → Enter 落库
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  await page.locator('#spinth-text-layer [contenteditable="true"]').click();
  await page.keyboard.type('核心交换机');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await symbols(page))[0]!.label).toBe('核心交换机');
});

test('S-4 编辑框在标签带中心：宽随控件、缩窄后仍贴带', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.keyboard.press('v');
  const syms = await symbols(page);
  const s = syms[0]!;

  // 双击进编辑：DOM 编辑框中心 = 标签带中心（世界 y = bbox.y + h - 12 → 屏幕
  // +TOP_BAR），宽 = 可用宽（editorFrame 探针是控件级 bbox，不反映编辑框几何）
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  const EDITOR = page.locator('#spinth-text-layer [contenteditable="true"]');
  await expect(EDITOR).toBeVisible();
  const frame = (await EDITOR.boundingBox())!;
  expect(Math.abs(frame.y + frame.height / 2 - (s.y + s.height - 12 + TOP_BAR))).toBeLessThan(2);
  expect(Math.abs(frame.width - (s.width - 8))).toBeLessThan(2);
  await page.keyboard.press('Escape');

  // 缩窄到 60：编辑框仍贴带（中心 y 随 h 不变、宽 = 60-8）
  await page.keyboard.press('Escape'); // 清选
  await page.evaluate(
    ({ symId, rect }) => {
      const d = (
        window as unknown as {
          __spinthDebug: {
            __debug: { engine: { getModelById(id: string): { updateRect(r: unknown): void } } };
          };
        }
      ).__spinthDebug.__debug;
      d.engine.getModelById(symId).updateRect(rect);
    },
    { symId: s.id, rect: { x: s.x, y: s.y, width: 60, height: 126 } },
  );
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  await expect(EDITOR).toBeVisible();
  const frame2 = (await EDITOR.boundingBox())!;
  expect(Math.abs(frame2.y + frame2.height / 2 - (s.y + 126 - 12 + TOP_BAR))).toBeLessThan(2);
  expect(Math.abs(frame2.width - (60 - 8))).toBeLessThan(2);
});

test('S-5 连线端点吸附图形区边（不进标签带），移动符号线跟随', async ({ page }) => {
  // 并排两个符号：A(300,300) B(600,300) 中心水平拉线——ELBOWED 避障绕下方
  // 走廊、实测从底边进入；断言按契约口径写：端点落在 B 图形区四边之一
  // （y ≤ 图形区底 = b.y+h-26），不进标签带（标签带在图形区底之下 24px）
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await page.mouse.click(600, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(2);
  const b = (await symbols(page)).find((s) => Math.abs(s.x - 550) < 1)!;

  await page.keyboard.press('l');
  await expect.poll(() => cursorMode(page)).toBe('line');
  // 起止点从 vm 几何现算（A/B 图形区中心——硬编码坐标随默认尺寸漂移过两次）
  const centers = await symbols(page);
  const ca = { x: centers[0]!.x + centers[0]!.width / 2, y: centers[0]!.y + 50 };
  const cb = { x: centers[1]!.x + centers[1]!.width / 2, y: centers[1]!.y + 50 };
  await page.mouse.move(ca.x, ca.y + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(cb.x, cb.y + TOP_BAR, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await probe(page)).line !== null).toBe(true);
  // 端点在图形区矩形边界上（四边之一）且不在图形区外（含标签带）
  const onGlyphEdge = (s: SymState, pt: [number, number]) => {
    const g = { x: s.x, y: s.y, w: s.width, h: Math.max(s.height - 26, 0) };
    const insideX = pt[0] >= g.x - 1.5 && pt[0] <= g.x + g.w + 1.5;
    const insideY = pt[1] >= g.y - 1.5 && pt[1] <= g.y + g.h + 1.5;
    const onEdge =
      Math.abs(pt[0] - g.x) < 1.5 ||
      Math.abs(pt[0] - (g.x + g.w)) < 1.5 ||
      Math.abs(pt[1] - g.y) < 1.5 ||
      Math.abs(pt[1] - (g.y + g.h)) < 1.5;
    return insideX && insideY && onEdge;
  };
  let line = (await probe(page)).line!;
  let end = line.points[line.points.length - 1]!;
  expect(onGlyphEdge(b, end)).toBe(true); // 吸在图形区某条边上
  expect(end[1]).toBeLessThan(b.y + b.height - 26 + 1.5); // 不进标签带

  // 移动 B：线跟随（端点随 B 新几何重锚，仍贴图形区边）
  await page.keyboard.press('v');
  await page.mouse.move(cb.x, cb.y + TOP_BAR);
  await page.mouse.down();
  await page.mouse.move(cb.x + 100, cb.y - 100 + TOP_BAR, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const bAfter = (await symbols(page)).find((s) => s.id === b.id)!;
  line = (await probe(page)).line!;
  end = line.points[line.points.length - 1]!;
  expect(onGlyphEdge(bAfter, end)).toBe(true);
  expect(end[1]).toBeLessThan(bAfter.y + bAfter.height - 26 + 1.5);
});

test('S-6 ActionBar 切种类：几何与标签不变、图形更换', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.keyboard.press('v');
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  await page.keyboard.type('网关');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await symbols(page))[0]!.label).toBe('网关');

  await page.mouse.click(300, 280 + TOP_BAR); // 选中
  const bar = page.locator('[data-spinth-action-bar]');
  await expect(bar).toBeVisible();
  const before = (await symbols(page))[0]!;
  await bar.getByRole('button', { name: /符号类型/ }).click();
  await page.getByRole('menuitemradio', { name: '云' }).click();
  await expect.poll(async () => (await symbols(page))[0]!.symbol).toBe('net-cloud');
  const after = (await symbols(page))[0]!;
  expect(after.label).toBe('网关');
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
});

test('S-7 创建与命名各为独立撤销步；刷新恢复', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  // 创建与命名必须分属不同撤销项：隔出 500ms 捕获窗（连击窗内两写并一步）
  await page.waitForTimeout(700);
  await page.keyboard.press('v');
  await page.mouse.dblclick(300, 280 + TOP_BAR);
  await page.keyboard.type('持久验证');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await symbols(page))[0]!.label).toBe('持久验证');
  await page.waitForTimeout(700);

  // undo 1：命名回退（label 清空、控件还在）
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await symbols(page))[0]!.label).toBe('');
  expect(await modelCount(page)).toBe(1);
  // undo 2：创建回退（控件删除）
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => modelCount(page)).toBe(0);
  // redo ×2：控件与名字都回来（两 redo 之间等模型恢复，高负载下背靠背会丢拍）
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.waitForTimeout(300);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => (await symbols(page))[0]!.label).toBe('持久验证');

  // 刷新恢复（IndexedDB）——先等防抖持久化落盘（persistState$ 'saved'），
  // reload 后原地等 synced（再 goto 会双导航竞态）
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
  // IndexedDB 存 Yjs 增量日志：恢复时创建事务先到、label 事务后到——poll 等
  await expect.poll(async () => (await symbols(page))[0]?.label).toBe('持久验证');
  expect((await symbols(page))[0]!.symbol).toBe('net-server');
});

test('S-8 只读跟随：符号工具禁用、双击不进编辑', async ({ page, context }) => {
  const docId = (await page.url().match(/doc=([^&]+)/))![1]!;
  await page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug;
    d.engine.add({
      id: 'ro-sym',
      type: 'SYMBOL',
      zOrder: d.engine.genInitialOrder(),
      symbol: 'net-router',
      label: '只读符号',
      x: 200,
      y: 200,
      width: 100,
      height: 126,
    } as never);
  });
  await expect.poll(() => modelCount(page)).toBe(1);

  const pageB = await context.newPage();
  await pageB.goto(`/?doc=${docId}`);
  await pageB.waitForFunction(
    () =>
      (
        window as unknown as { __spinth?: { docState$: { getValue(): string } } }
      ).__spinth?.docState$?.getValue() === 'synced',
  );
  await waitRole(pageB, 'follower');

  // 符号工具按钮禁用；N 键被只读闸门拦截
  await expect(pageB.locator('[data-spinth-library-toggle]')).toBeDisabled();
  await pageB.keyboard.press('n');
  await expect.poll(() => cursorMode(pageB)).toBe('cursor');
  // 双击符号图形区中心不进编辑（中心从 pageB 自己的 vm 几何现算，不硬编码）
  const center = await pageB.evaluate(() => {
    const sym = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            vmStates: Array<{ type: string; x: number; y: number; width: number; height: number }>;
          };
        };
      }
    ).__spinthDebug.__debug.vmStates.find((v) => v.type === 'SYMBOL')!;
    return { x: sym.x + sym.width / 2, y: sym.y + (sym.height - 26) / 2 };
  });
  await pageB.mouse.dblclick(center.x, center.y + TOP_BAR);
  await pageB.waitForTimeout(300);
  await expect(pageB.locator('#spinth-text-layer [contenteditable="true"]')).toBeHidden();
  // 对照：写者页双击同一符号可进编辑（证明 S-8 的「无编辑器」是只读闸门而非坐标落空）
  await page.mouse.dblclick(center.x, center.y + TOP_BAR);
  await expect(page.locator('#spinth-text-layer [contenteditable="true"]')).toBeVisible();
});

test('S-9 着色：ActionBar 选色落库、撤销回主题色、刷新保真', async ({ page }) => {
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.keyboard.press('v');
  await page.mouse.click(300, 280 + TOP_BAR);

  const bar = page.locator('[data-spinth-action-bar]');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: /颜色/ }).click();
  await page.getByRole('menuitemradio', { name: '朱红' }).click();
  await expect.poll(async () => (await symbols(page))[0]!.color).toBe('#dc2626');
  await page.waitForTimeout(700); // 出捕获窗：选色独立成撤销项

  // 撤销一步：回到主题色（color 字段消失 = 缺省）
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await symbols(page))[0]!.color).toBe(undefined);
  // 重做 + 刷新：显式色保真
  await page.waitForTimeout(300);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => (await symbols(page))[0]!.color).toBe('#dc2626');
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
  await expect.poll(async () => (await symbols(page))[0]?.color).toBe('#dc2626');
});

test('S-10 ActionBar 按域分池：网络符号 13 项 / BPMN 符号 6 项', async ({ page }) => {
  // 普通网络符号：工具创建 + 选中 → 种类面板 13 项
  await pickSymbolTool(page);
  await page.mouse.click(300, 300 + TOP_BAR);
  await expect.poll(() => modelCount(page)).toBe(1);
  await page.keyboard.press('v');
  await page.mouse.click(300, 280 + TOP_BAR);
  const bar = page.locator('[data-spinth-action-bar]');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: /符号类型/ }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(13);
  await page.keyboard.press('Escape');

  // BPMN 符号：debug engine 建件（BPMN 工具入口在后续批次）→ 点选
  await page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug;
    d.engine.add({
      id: 'bpmn-sym',
      type: 'SYMBOL',
      zOrder: d.engine.genInitialOrder(),
      symbol: 'bpmn-start-event',
      label: '开始',
      x: 500,
      y: 200,
      width: 100,
      height: 126,
    } as never);
  });
  await expect.poll(() => modelCount(page)).toBe(2);
  await page.mouse.click(550, 200 + 63 + TOP_BAR); // 图形区中心
  await page.waitForTimeout(300);
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: /符号类型/ }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(6);
  await expect(page.getByRole('menuitemradio', { name: '开始事件' })).toBeVisible();
  await page.getByRole('menuitemradio', { name: '结束事件' }).click();
  await expect
    .poll(async () => (await symbols(page)).find((s) => s.id === 'bpmn-sym')?.symbol)
    .toBe('bpmn-end-event');
});
