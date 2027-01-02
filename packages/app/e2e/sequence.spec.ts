/** UML 时序图 E2E——生命线（docs/04-widgets-and-diagrams/sequence-diagram.md Q-1 / Q-2 / Q-16 /
 *  Q-18 / Q-20…Q-23）；追加 Q-18 的三组二级菜单与 Q-19 的 actor 头；追加
 *  Q-17（登录时序样本的项目文件往返与导出）。断言走 __spinthDebug.__debug 探针（世界
 *  坐标），指针坐标经公开查询 toScreenPoint 现算；批量路径后的断言读 model.toJSON()
 *  文档真值。
 *  轴锚定 / 消息 / 激活条 / 片段的手势用例在各自的 spec（sequenceMessage /
 *  sequenceActivation / sequenceFragment），不在本 spec。 */
import { expect, test } from '@playwright/test';
import { openBoardDoc, waitForSynced } from './helpers/boardE2e';
import {
  backToCursor,
  canUndoOf,
  clickCreateLifeline,
  clickWorld,
  cursorModeOf,
  drawLineWorld,
  docOf,
  dragWorld,
  editorFrameOf,
  engineAdd,
  framesOf,
  holdDrag as dragHandle,
  lifelinesOf,
  lineDoc,
  linesOf,
  modelCountOf,
  type LifelineSnap,
  obstaclesOf,
  pressMessageTool,
  pressSequenceTool,
  rectOf,
  selectedIdsOf,
  toPage,
  vmStates,
  waitSaved,
} from './helpers/sequenceE2e';
import {
  cleanupDoc,
  exportViaMenu,
  importViaInput,
  waitForImportedNav,
} from './helpers/projectFileE2e';
import { boxWithin, noDocHScroll, openBoard } from './helpers/layoutE2e';
import { barPick } from './helpers/widgetProbeE2e';
import { buildSequenceSample, expectSequenceSample } from './helpers/sequenceSampleE2e';

const docIdOf = (tag: string): string => `e2e-seq-${tag}-${Date.now()}`;

/** |a − b| < tol（端口 4 位小数还原高度的容差） */
function near(a: number, b: number, tol = 0.5): void {
  expect(Math.abs(a - b), `${a} 应约等于 ${b}（±${tol}）`).toBeLessThan(tol);
}

test('Q-1 创建：单击落默认 120×520 按下点居中、工具保持、不选中；滑移 8px 仍按单击；拖拽跟手松手选中回 cursor', async ({
  page,
}) => {
  const docId = docIdOf('q1');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);

  // ① 单击（世界 300,200）：默认尺寸、按下点居中
  const a = await clickCreateLifeline(page, 300, 200);
  expect(rectOf(a)).toEqual([240, -60, 120, 520]);
  expect(a.label).toBe('Participant');
  expect(await cursorModeOf(page)).toBe('sequence'); // 工具保持可连击
  expect(await selectedIdsOf(page)).toEqual([]); // 不选中

  // ② 滑移 8px（低于 10 屏幕 px 的单击 / 拖拽分界）仍按单击
  const p = await toPage(page, 700, 200);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 8, p.y, { steps: 2 });
  await page.mouse.up();
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(2);
  const b = (await lifelinesOf(page)).find((l) => l.x === 640 && l.y === -60);
  expect(b, '8px 滑移应仍落单击默认尺寸、按下点居中').toBeDefined();
  expect(rectOf(b!)).toEqual([640, -60, 120, 520]);

  // ③ 拖拽画图（世界 200,400 → 320,760）：草稿跟手，松手选中并回选择工具
  await dragWorld(page, 200, 400, 320, 760);
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(3);
  const c = (await lifelinesOf(page)).find((l) => l.x === 200 && l.y === 400)!;
  expect(rectOf(c)).toEqual([200, 400, 120, 360]);
  expect(await cursorModeOf(page)).toBe('cursor');
  await expect.poll(() => selectedIdsOf(page)).toEqual([c.id]);

  // ④ 草稿下限 60×120：拖出 20×20 的小框落成下限尺寸
  await pressSequenceTool(page);
  await dragWorld(page, 900, 100, 920, 120, 4);
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(4);
  const d = (await lifelinesOf(page)).find((l) => l.x === 900 && l.y === 100)!;
  expect(rectOf(d)).toEqual([900, 100, 60, 120]);

  await cleanupDoc(page, docId);
});

test('Q-2 标签：再点头框进编辑、Enter 落库（清洗）；空标签保留；一步 undo；点轴不进编辑', async ({
  page,
}) => {
  const docId = docIdOf('q2');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);
  // (240,40,120,520)：头框 y 40…76，轴 x = 300、y 76…560
  const l = await clickCreateLifeline(page, 300, 300);
  await backToCursor(page);
  const textarea = page.locator('textarea');

  // 点轴：选中；已选中后再点轴：不进编辑（进入入口只认头框）
  await clickWorld(page, 300, 300);
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);
  await clickWorld(page, 300, 300);
  await page.waitForTimeout(300);
  await expect(textarea).toHaveCount(0);

  // 再点头框 → 进编辑（默认 Participant 全选）；编辑器与画布标签同居中；清空后 Enter → 生命线保留、标签空
  await clickWorld(page, 300, 68); // 头框 y 40…76；点击 y=68 避开顶部悬浮岛（岛底 y=62）
  await expect(textarea).toBeVisible();
  await expect(textarea).toHaveValue('Participant');
  await expect(textarea).toHaveCSS('text-align', 'center');
  // 编辑文字与画布标签同中心：行盒 = 标签带（y 40…76）内居中的 20px → 中心 y = 58、高 20
  // （textarea 顶对齐首行——给它整条带时编辑文字会高出 8px）
  const taBox = (await textarea.boundingBox())!;
  const labelCentre = await toPage(page, 300, 58);
  near(taBox.y + taBox.height / 2, labelCentre.y, 1);
  near(taBox.height, 20, 1);
  await textarea.fill('');
  await textarea.press('Enter');
  await expect(textarea).toHaveCount(0);
  expect(await modelCountOf(page)).toBe(1);
  expect((await docOf(page, l.id))!.label).toBe('');

  // 命名 → Enter 落库；连续空白折一、首尾 trim
  await clickWorld(page, 300, 68);
  await textarea.fill('  支付  服务 ');
  await textarea.press('Enter');
  await expect.poll(async () => (await docOf(page, l.id))!.label).toBe('支付 服务');

  // 一步 undo：只回标签这一笔，生命线还在
  await page.keyboard.press('Meta+z');
  await expect.poll(async () => (await docOf(page, l.id))!.label).toBe('');
  expect(await modelCountOf(page)).toBe(1);

  // 清空后提交：空标签 keep，不删生命线
  await clickWorld(page, 300, 300); // 选中（undo 后选区可能已清；已选中时点轴不进编辑）
  await clickWorld(page, 300, 68);
  await textarea.fill('订单');
  await textarea.press('Enter');
  await expect.poll(async () => (await docOf(page, l.id))!.label).toBe('订单');
  await clickWorld(page, 300, 68);
  await textarea.fill('');
  await textarea.press('Enter');
  await expect(textarea).toHaveCount(0);
  expect(await modelCountOf(page)).toBe(1);
  expect((await docOf(page, l.id))!.label).toBe('');

  await cleanupDoc(page, docId);
});

test('Q-16 只读（follower 标签）：按 Q 钳回 cursor、工具钮禁用、拖动不写、不进标签编辑', async ({
  page,
  context,
}) => {
  const docId = docIdOf('q16');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);
  // (240,40,120,520)：轴 x = 300、y 76…560
  const l = await clickCreateLifeline(page, 300, 300);

  const pageB = await context.newPage();
  await pageB.goto(`/?doc=${docId}`);
  await waitForSynced(pageB);
  await pageB.waitForFunction(
    (r) =>
      document.querySelector('[data-spinth-tab-role]')?.getAttribute('data-spinth-tab-role') === r,
    'follower',
    { timeout: 20_000 },
  );
  await expect.poll(async () => (await lifelinesOf(pageB)).length).toBe(1);

  // 图表库入口禁用；快捷键 Q 被只读钳制拦下
  await expect(pageB.locator('[data-spinth-library-toggle]')).toBeDisabled();
  await pageB.keyboard.press('q');
  await pageB.waitForTimeout(300);
  expect(await cursorModeOf(pageB)).toBe('cursor');

  // 在生命线的轴上按下拖动（可写时会把整条线拖走 120px）：不写文档——几何逐值不变。
  // 曾拖在空白处（x 600…700，离生命线 240px），断言是空的
  await dragWorld(pageB, 300, 300, 420, 300);
  expect(await modelCountOf(pageB)).toBe(1);
  const still = (await lifelinesOf(pageB))[0]!;
  expect([still.id, ...rectOf(still)]).toEqual([l.id, 240, 40, 120, 520]);
  expect(await selectedIdsOf(pageB)).toEqual([]);

  // 点头框两次：只读不建选区、不进标签编辑、无操作栏
  await clickWorld(pageB, 300, 68);
  await clickWorld(pageB, 300, 68);
  await pageB.waitForTimeout(300);
  await expect(pageB.locator('textarea')).toHaveCount(0);
  expect(await selectedIdsOf(pageB)).toEqual([]);
  await expect(pageB.locator('[data-spinth-action-bar]')).toHaveCount(0);
  await pageB.close();
  await cleanupDoc(page, docId);
});

test.describe('Q-18 时序图工具坞与菜单', () => {
  const DESKTOP = { width: 1440, height: 900 } as const;

  test('快捷键 Q 切时序工具、三组二级菜单不出视口', async ({ page }) => {
    const docId = docIdOf('q18');
    await openBoard(page, docId);
    const dock = page.locator('[data-spinth-toolbar]');
    await page.locator('#stage-container').click();
    await page.keyboard.press('q');
    await expect.poll(() => cursorModeOf(page)).toBe('sequence');
    await expect(page.locator('[data-spinth-library-toggle]')).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    const flyout = page.locator('[data-spinth-tool-flyout]');
    await expect(flyout).toBeVisible();
    await boxWithin(flyout, DESKTOP, 8);
    await boxWithin(dock, DESKTOP, 0);
    await noDocHScroll(page);
    // 图元组：首项即当前种类；点选不越界、工具不切走
    const item = flyout.getByRole('menuitemradio', { name: '生命线' });
    await expect(item).toHaveAttribute('aria-checked', 'true');
    await item.click();
    await expect(item).toHaveAttribute('aria-checked', 'true');
    expect(await cursorModeOf(page)).toBe('sequence');
    // 三组：图元 / 消息 / 片段——十项、两道分隔线；选片段项点亮、工具不切走、
    // 面板仍在视口内
    expect(
      await flyout
        .getByRole('menuitemradio')
        .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    ).toEqual([
      '生命线',
      '激活条',
      '分隔线',
      '同步消息',
      '异步消息',
      '返回消息',
      'alt',
      'opt',
      'loop',
      'par',
    ]);
    expect(await flyout.locator(':scope > [aria-hidden]').count()).toBe(2);
    const par = flyout.getByRole('menuitemradio', { name: 'par' });
    await par.click();
    await expect(par).toHaveAttribute('aria-checked', 'true');
    await expect(item).toHaveAttribute('aria-checked', 'false');
    expect(await cursorModeOf(page)).toBe('sequence');
    await boxWithin(flyout, DESKTOP, 8);
    await item.click(); // 切回生命线：下面的单击创建仍落生命线
    await expect(item).toHaveAttribute('aria-checked', 'true');

    // 视口内单击创建（视口原点经 toScreenPoint 现算，不依赖硬编码偏移）
    const l = await clickCreateLifeline(page, 300, 300);
    expect([l.width, l.height]).toEqual([120, 520]);

    // 快捷键 Q：切走再切回
    await backToCursor(page);
    await pressSequenceTool(page);
    await cleanupDoc(page, docId);
  });
});

test('Q-19 ActionBar「头部样式」切小人：head 落库、其上消息高度不变、一步 undo 同回；点小人进标签编辑；切回矩形', async ({
  page,
}) => {
  const docId = docIdOf('q19');
  await openBoardDoc(page, docId);
  // 两条生命线 (240,40,120,520) / (560,40,120,520)：轴 x = 300 / 620，头框 y 40…76
  await pressSequenceTool(page);
  const a = await clickCreateLifeline(page, 300, 300);
  await clickCreateLifeline(page, 620, 300);
  expect([a.x, a.y, a.width, a.height]).toEqual([240, 40, 120, 520]);
  // A → B 的一条消息（y = 300）
  await pressMessageTool(page, '同步消息');
  await dragWorld(page, 302, 300, 622, 300);
  await expect.poll(async () => (await linesOf(page)).length).toBe(1);
  const m = (await linesOf(page))[0]!;
  const m0 = (await lineDoc(page, m.id))!;
  expect(m0.startNodeId).toBe(a.id);
  await backToCursor(page);

  // 点 A 的头框选中 → 操作栏「头部样式」→ 小人
  await clickWorld(page, 300, 68);
  await expect.poll(() => selectedIdsOf(page)).toEqual([a.id]);
  await expect(page.locator('[data-spinth-action-bar]')).toBeVisible();
  await barPick(page, '头部样式', '小人');
  await expect.poll(async () => (await docOf(page, a.id))!.head).toBe('actor');
  // 轴顶从头区底边移到 80：其上消息高度逐值不变（起点端口按新轴重写，终点不动）
  const m1 = (await lineDoc(page, m.id))!;
  near(m1.points[0]![1], 300);
  near(m1.points[1]![1], 300);
  expect(m1.startPort).not.toBe(m0.startPort);
  expect(m1.endPort).toBe(m0.endPort);

  // 点小人（头区内）→ 进标签编辑；Esc 丢弃
  await clickWorld(page, 300, 72);
  const ta = page.locator('textarea');
  await expect(ta).toBeVisible();
  // actor 的编辑行盒在小人下方的标签带（世界 y 88…116）内居中 → 中心 y = 102，
  // 行盒顶 92 不压到小人的腿（小人占 y 40…84）
  const taBox = (await ta.boundingBox())!;
  const actorCentre = await toPage(page, 300, 102);
  near(taBox.y + taBox.height / 2, actorCentre.y, 1);
  near(taBox.height, 20, 1);
  await page.keyboard.press('Escape');
  await expect(ta).toBeHidden();

  // 一步 undo：head 回到不存在、消息端口与端点同回
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => 'head' in (await docOf(page, a.id))!).toBe(false);
  expect(await lineDoc(page, m.id)).toEqual(m0);

  // 切回矩形：显式写 box；端口回到原值
  await expect(page.locator('[data-spinth-action-bar]')).toBeVisible();
  await barPick(page, '头部样式', '矩形');
  await expect.poll(async () => (await docOf(page, a.id))!.head).toBe('box');
  const m2 = (await lineDoc(page, m.id))!;
  expect(m2.startPort).toBe(m0.startPort);
  near(m2.points[0]![1], 300);
  await cleanupDoc(page, docId);
});

test('Q-20 命中口径：点轴旁空白不选中、点轴选中；框选只碰头旁空白不入选、擦过轴带入选', async ({
  page,
}) => {
  const docId = docIdOf('q20');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);
  // (240,40,120,520)：头框 y 40…76，轴带 x 294…306、y 76…560
  const l = await clickCreateLifeline(page, 300, 300);
  await backToCursor(page);

  // 轴旁空白（世界 260,300：离轴 40 > 半宽 6）——不选中
  await clickWorld(page, 260, 300);
  await page.waitForTimeout(300);
  expect(await selectedIdsOf(page)).toEqual([]);

  // 点轴 → 选中
  await clickWorld(page, 300, 300);
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);

  // 框选只罩轴旁空白（x 244…290，y 200…280：不碰头框、不碰轴带）→ 不入选
  await clickWorld(page, 900, 700); // 点空白清选区
  await expect.poll(() => selectedIdsOf(page)).toEqual([]);
  await dragWorld(page, 244, 200, 290, 280, 6);
  await page.waitForTimeout(300);
  expect(await selectedIdsOf(page), '框选擦过轴旁空白不应选中').toEqual([]);

  // 框选擦过轴带（x 280…320）→ 入选
  await dragWorld(page, 280, 200, 320, 280, 6);
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);

  await cleanupDoc(page, docId);
});

test('Q-21 缩放整形：被拖边跟手、宽度以轴对称、下限 60×120、一步 undo；拖拽中编辑框与目标矩形贴合', async ({
  page,
}) => {
  const docId = docIdOf('q21');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);
  // (240,40,120,520)：轴 x = 300、底边 560
  const l = await clickCreateLifeline(page, 300, 300);
  await backToCursor(page);
  await clickWorld(page, 300, 300);
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);
  await expect.poll(() => editorFrameOf(page)).toEqual({ x: 240, y: 40, width: 120, height: 520 });
  const docRect = async () => rectOf((await docOf(page, l.id))!);

  // 东边手柄（360,300）拖到 460：右边跟手 → 宽 = 2 × (460 − 300) = 320、x = 140（轴不动）
  await dragHandle(page, 360, 300, 460, 300, async () => {
    // 拖拽中：编辑框就是整形后的目标矩形（预览 / 编辑框 / 落库同源）
    await expect
      .poll(() => editorFrameOf(page))
      .toEqual({
        x: 140,
        y: 40,
        width: 320,
        height: 520,
      });
  });
  expect(await docRect()).toEqual([140, 40, 320, 520]);
  expect((await docOf(page, l.id))!.x + 160).toBe(300); // 轴 x 不因缩放移动（140 + 320 / 2）

  // 一步 undo / redo
  await page.keyboard.press('Meta+z');
  await expect.poll(docRect).toEqual([240, 40, 120, 520]);
  await page.keyboard.press('Meta+Shift+z');
  await expect.poll(docRect).toEqual([140, 40, 320, 520]);
  await clickWorld(page, 300, 300); // 重选（undo / redo 可能清选区）
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);
  await expect.poll(() => editorFrameOf(page)).toEqual({ x: 140, y: 40, width: 320, height: 520 });

  // 西边手柄（140,300）拖到 100：左边跟手 → 宽 = 2 × (300 − 100) = 400、x = 100
  await dragHandle(page, 140, 300, 100, 300);
  expect(await docRect()).toEqual([100, 40, 400, 520]);

  // 向内拖过下限：东边手柄（500,300）拖到 315 → 半宽 15 → 钳到宽 60、x = 270
  await dragHandle(page, 500, 300, 315, 300);
  expect(await docRect()).toEqual([270, 40, 60, 520]);

  // 高度下限 120：南边手柄（300,560）拖到 70 → 钳到 120、顶边不动
  await dragHandle(page, 300, 560, 300, 70);
  expect(await docRect()).toEqual([270, 40, 60, 120]);

  // 北边手柄（300,40）拖过底边 → 仍钳 120、锚底边
  await dragHandle(page, 300, 40, 300, 200);
  expect(await docRect()).toEqual([270, 40, 60, 120]);

  await cleanupDoc(page, docId);
});

test('Q-22 容器内建生命线文档无 parentId；通用折线穿过生命线不绕行、不入障碍集合', async ({
  page,
}) => {
  const docId = docIdOf('q22');
  await openBoardDoc(page, docId);
  await engineAdd(page, [
    { id: 'q22frame', type: 'FRAME', color: '#ffffff', x: 100, y: 60, width: 500, height: 640 },
    {
      id: 'q22a',
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x: 660,
      y: 300,
      width: 80,
      height: 60,
    },
    {
      id: 'q22b',
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x: 1100,
      y: 300,
      width: 80,
      height: 60,
    },
  ]);

  await pressSequenceTool(page);
  // 完全落进容器（x 290…410 ⊂ 100…600，y 140…660 ⊂ 60…700）——若参与归属会被收养
  const inside = await clickCreateLifeline(page, 350, 400);
  const outside = await clickCreateLifeline(page, 900, 300); // (840,40,120,520)：正压在 A→B 走廊上
  await backToCursor(page);

  // 文档真值：两条生命线都无 parentId
  expect(await docOf(page, inside.id)).not.toHaveProperty('parentId');
  expect(await docOf(page, outside.id)).not.toHaveProperty('parentId');

  // 连线工具：A 右缘内 → B 左缘内（y = 330，水平穿过容器外那条生命线）。按下 /
  // 松开点偏到朝向对方的边附近——压在正中心时最近边判定落到 top，线走顶边绕行
  //（存量口径，与本批无关）
  await page.keyboard.press('l');
  await expect.poll(() => cursorModeOf(page)).toBe('line');
  const drawBetween = async (y: number): Promise<void> => {
    const a = await toPage(page, 735, y);
    const b = await toPage(page, 1105, y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  await drawBetween(330);

  // 生命线不入最近一次避障集合
  const obstacles = await obstaclesOf(page);
  expect(obstacles).not.toBeNull();
  const contains = (o: Array<Record<string, number>>, r: LifelineSnap) =>
    o.some(
      (c) =>
        Math.abs(c.x! - r.x) <= 1 &&
        Math.abs(c.y! - r.y) <= 1 &&
        Math.abs(c.width! - r.width) <= 1 &&
        Math.abs(c.height! - r.height) <= 1,
    );
  expect(
    contains(obstacles!, outside),
    `生命线不应入障碍集合，实际 ${JSON.stringify(obstacles)}`,
  ).toBe(false);

  // 线不绕行：两端贴 A 右缘 / B 左缘，一条水平直线
  const lastLine = async () =>
    ((await vmStates(page)).filter((s) => s.type === 'LINE').at(-1) as unknown as
      { points: Array<[number, number]> } | undefined)!.points;
  expect(await lastLine()).toEqual([
    [740, 330],
    [1100, 330],
  ]);

  // 对照（判别实现，防恒真）：走廊上换成同尺寸的实心形状 → 线绕行、形状入障碍集合
  await engineAdd(page, [
    {
      id: 'q22c',
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x: 660,
      y: 700,
      width: 80,
      height: 60,
    },
    {
      id: 'q22d',
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x: 1100,
      y: 700,
      width: 80,
      height: 60,
    },
    {
      id: 'q22wall',
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
      x: 840,
      y: 640,
      width: 120,
      height: 180,
    },
  ]);
  await page.keyboard.press('l');
  await expect.poll(() => cursorModeOf(page)).toBe('line');
  await drawBetween(730);
  const detour = await lastLine();
  expect(detour.length, `实体挡路时线应绕行，实际 ${JSON.stringify(detour)}`).toBeGreaterThan(2);
  expect(detour.some((p) => p[1] !== 730)).toBe(true);
  expect(
    contains((await obstaclesOf(page))!, {
      x: 840,
      y: 640,
      width: 120,
      height: 180,
    } as LifelineSnap),
  ).toBe(true);

  await cleanupDoc(page, docId);
});

test('Q-23 刷新恢复与项目文件往返：生命线几何与标签保真', async ({ page }) => {
  const docId = docIdOf('q23');
  await openBoardDoc(page, docId);
  await pressSequenceTool(page);
  const l = await clickCreateLifeline(page, 300, 300);
  await backToCursor(page);
  await clickWorld(page, 300, 300);
  await expect.poll(() => selectedIdsOf(page)).toEqual([l.id]);
  await clickWorld(page, 300, 68);
  await page.locator('textarea').fill('订单服务');
  await page.locator('textarea').press('Enter');
  await expect.poll(async () => (await docOf(page, l.id))!.label).toBe('订单服务');
  // 改一次几何（非默认尺寸）：东边手柄外拖 → (140,40,320,520)
  await dragHandle(page, 360, 300, 460, 300);
  expect(rectOf((await docOf(page, l.id))!)).toEqual([140, 40, 320, 520]);

  // 刷新恢复（先等防抖持久化落盘）
  await waitSaved(page);
  await page.reload();
  await waitForSynced(page);
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(1);
  const afterReload = (await lifelinesOf(page))[0]!;
  expect(rectOf(afterReload)).toEqual([140, 40, 320, 520]);
  expect(afterReload.label).toBe('订单服务');

  // 项目文件往返：导出 .spinth.zip → 导入为新文档
  const { path } = await exportViaMenu(page);
  await importViaInput(page, path);
  const importedId = await waitForImportedNav(page, docId);
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(1);
  const imported = (await lifelinesOf(page))[0]!;
  expect(rectOf(imported)).toEqual([140, 40, 320, 520]);
  expect(imported.label).toBe('订单服务');

  await cleanupDoc(page, docId);
  await cleanupDoc(page, importedId);
});

/** 全文档快照（Q-17 往返 / 刷新前后比对）：id → model.toJSON()（含矩形与 zOrder）。
 *  项目文件是 Yjs 状态的原样导出，id 不变——按 id 逐件相等即字段保真 */
async function snapshotDocs(
  page: import('@playwright/test').Page,
): Promise<Record<string, unknown>> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            vmStates: Array<{ id: string }>;
            engine: { getModelById(i: string): { toJSON(): unknown } | undefined };
          };
        };
      }
    ).__spinthDebug.__debug;
    const out: Record<string, unknown> = {};
    for (const s of [...d.vmStates].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      out[s.id] = d.engine.getModelById(s.id)?.toJSON() ?? null;
    }
    return out;
  });
}

test('Q-17 项目文件往返与导出：全部时序图件字段保真（actor 头 / 激活条绑定 / 消息端口与文字侧别 / 自消息 / 片段 / 分隔线）；刷新恢复撤销栈为空；画布 PNG 与选区 PNG', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const docId = docIdOf('q17');
  await openBoardDoc(page, docId);
  const sample = await buildSequenceSample(page);
  await expectSequenceSample(page, sample);
  const before = await snapshotDocs(page);
  expect(Object.keys(before)).toHaveLength(13); // 3 生命线 + 2 条 + 6 消息 + 分隔线 + 片段

  // 刷新恢复（先等防抖持久化落盘）：文档逐件相同、撤销栈清空
  await waitSaved(page);
  await page.reload();
  await waitForSynced(page);
  await expect.poll(() => snapshotDocs(page)).toEqual(before);
  expect(await canUndoOf(page)).toBe(false);
  await expectSequenceSample(page, sample);

  // 项目文件往返：导出 .spinth.zip → 导入为新文档
  const { path } = await exportViaMenu(page);
  await importViaInput(page, path);
  const importedId = await waitForImportedNav(page, docId);
  await expect.poll(() => snapshotDocs(page)).toEqual(before);
  expect(await canUndoOf(page)).toBe(false);
  await expectSequenceSample(page, sample);

  // 导出 PNG：整画布（右键菜单）与选中集（ActionBar 公共尾部；选 alt 片段——无填充的 FRAME）
  await page.keyboard.press('Escape');
  await page.mouse.click(100, 500, { button: 'right' });
  const menu = page.locator('[data-spinth-context-menu]');
  await expect(menu).toBeVisible();
  let dl = page.waitForEvent('download', { timeout: 10_000 });
  await menu.getByRole('menuitem', { name: '导出画布 PNG' }).click();
  let download = await dl;
  expect(download.suggestedFilename()).toBe('spinth-board.png');
  const boardPath = `/tmp/${download.suggestedFilename()}`;
  await download.saveAs(boardPath);
  expect((await import('node:fs')).statSync(boardPath).size).toBeGreaterThan(1000);

  const f = (await framesOf(page))[0]!;
  await clickWorld(page, f.x + 60, f.y + 12);
  await expect.poll(() => selectedIdsOf(page)).toEqual([f.id]);
  dl = page.waitForEvent('download', { timeout: 10_000 });
  await page.locator('[data-spinth-action-bar] button[aria-label="导出 PNG"]').click();
  download = await dl;
  expect(download.suggestedFilename()).toBe('spinth-selection.png');
  const selPath = `/tmp/${download.suggestedFilename()}`;
  await download.saveAs(selPath);
  expect((await import('node:fs')).statSync(selPath).size).toBeGreaterThan(1000);

  await cleanupDoc(page, docId);
  await cleanupDoc(page, importedId);
});

test('Q-24 并行生命线：画布浮层一键创建（等高同头零重叠）、落地进标签编辑、创建一步撤销', async ({
  page,
}) => {
  const docId = docIdOf('q24');
  await openBoardDoc(page, docId);
  // 显式几何：头框 y 100..136，圆钮在头框右缘 +12 + 半径（世界 22px）
  await engineAdd(page, [
    { id: 'la', type: 'LIFELINE', label: 'A', x: 240, y: 100, width: 120, height: 520 },
  ]);
  const a = (await lifelinesOf(page))[0]!;
  await clickWorld(page, a.x + a.width / 2, a.y + 18); // 点头框选中
  await expect.poll(() => selectedIdsOf(page)).toEqual([a.id]);
  // 浮层按需加载（进入时序图工具时开载）——等一拍再点圆钮（头框右缘 + 12px 间隙 + 半径）
  await page.waitForTimeout(600);
  await clickWorld(page, a.x + a.width + 22, a.y + 18);
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(2);
  const created = (await lifelinesOf(page)).find((l) => l.id !== a.id)!;
  expect(created.x).toBe(a.x + Math.max(a.width + 60, 180));
  expect(created.y).toBe(a.y);
  expect(created.width).toBe(a.width);
  expect(created.height).toBe(a.height);
  expect(created.head ?? 'box').toBe(a.head ?? 'box');
  expect(created.label).toBe('Participant');
  await expect.poll(() => selectedIdsOf(page)).toEqual([created.id]);
  // 自动进头部 plain 编辑：直接打字 + Enter 即完成命名
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __spinthDebug: { __debug: { editingWidgetId: string | null } } })
            .__spinthDebug.__debug.editingWidgetId,
      ),
    )
    .toBe(created.id);
  await page.keyboard.type('Worker');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await docOf(page, created.id))?.label).toBe('Worker');
  // 两次撤销：先回标签提交，再回创建（创建单事务 + 收口）
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await lifelinesOf(page)).length).toBe(1);
});

test('Q-25 返回消息：反向虚线 +36px、轴底不足自动延长生命线且原消息不漂移、一步撤销', async ({
  page,
}) => {
  const docId = docIdOf('q25');
  await openBoardDoc(page, docId);
  await engineAdd(page, [
    { id: 'qa', type: 'LIFELINE', label: 'A', x: 240, y: 100, width: 120, height: 340 },
    { id: 'qb', type: 'LIFELINE', label: 'B', x: 560, y: 100, width: 120, height: 340 },
  ]);
  // 轴段 y 136…440；消息压在轴底附近（y0=430 → 返回消息需要 +36 放不下）
  await pressMessageTool(page, '同步消息');
  const m = await drawLineWorld(page, [302, 430], [622, 430]);
  expect(m.lineType).toBe('STRAIGHT');
  await backToCursor(page);
  await clickWorld(page, 462, 430); // 选中消息线身
  await expect.poll(() => selectedIdsOf(page)).toEqual([m.id]);
  const action = page.getByRole('button', { name: '生成返回消息' });
  await expect(action).toBeVisible();
  await action.click();
  await expect.poll(async () => (await linesOf(page)).length).toBe(2);
  const ret = (await linesOf(page)).find((l) => l.id !== m.id)!;
  const rd = (await lineDoc(page, ret.id))!;
  expect(rd).toMatchObject({
    dashed: true,
    startArrow: 'none',
    endArrow: 'arrow',
    lineType: 'STRAIGHT',
    startNodeId: 'qb',
    endNodeId: 'qa',
  });
  // yRet = min(430 + 36, (440 + 48) - 4) = 466
  near(rd.points[0]![1], 466);
  near(rd.points[1]![1], 466);
  // 轴底不足 → 两条生命线各 +48，原消息高度不漂移
  await expect.poll(async () => (await docOf(page, 'qa'))!.height).toBe(388);
  expect((await docOf(page, 'qb'))!.height).toBe(388);
  near((await lineDoc(page, m.id))!.points[0]![1], 430);
  // 一步撤销：返回消息 + 生命线延长一起回退
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await linesOf(page)).length).toBe(1);
  expect((await docOf(page, 'qa'))!.height).toBe(340);
  expect((await docOf(page, 'qb'))!.height).toBe(340);
});
