import type { Page } from '@playwright/test';

/** 时序图 E2E 的指针手势（docs/04-widgets-and-diagrams/sequence-diagram.md）：世界坐标 → 页面坐标经公开
 *  查询 toScreenPoint 现算（画布局部 + 顶栏 44），不硬编码视口原点与缩放。
 *  只做手势与坐标换算，不读文档——带断言的建件 / 画线 helper 留在 sequenceE2e。 */

export const TOP_BAR = 44;

/** 世界 → 页面坐标（公开查询 toScreenPoint：画布局部 + 顶栏） */
export async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([wx, wy, bar]) => {
      const s = (
        window as unknown as {
          __spinth: { toScreenPoint(p: { x: number; y: number }): { x: number; y: number } };
        }
      ).__spinth.toScreenPoint({ x: wx, y: wy });
      return { x: Math.round(s.x), y: Math.round(s.y + bar) };
    },
    [x, y, TOP_BAR],
  );
}

export async function clickWorld(page: Page, x: number, y: number): Promise<void> {
  const p = await toPage(page, x, y);
  await page.mouse.click(p.x, p.y);
}

export async function dragWorld(
  page: Page,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  steps = 8,
): Promise<void> {
  const a = await toPage(page, x1, y1);
  const b = await toPage(page, x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.up();
  await page.waitForTimeout(250);
}

/** 粘贴到指定世界点（公开命令 pasteAt：快照左上角落点），等一拍让新件建好 */
export async function pasteAtWorld(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    (target) => {
      (
        window as unknown as { __spinth: { pasteAt(t: { x: number; y: number }): void } }
      ).__spinth.pasteAt(target);
    },
    { x, y },
  );
  await page.waitForTimeout(300);
}

/** 已选中控件的手柄 / 条身从世界 (x1,y1) 按住拖到 (x2,y2)；按住期间回调 onDrag
 *  （读拖拽预览），最后才松手 */
export async function holdDrag(
  page: Page,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  onDrag?: () => Promise<void>,
): Promise<void> {
  const a = await toPage(page, x1, y1);
  const b = await toPage(page, x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await onDrag?.();
  await page.mouse.up();
  await page.waitForTimeout(300);
}

/** 从世界 a 拖到 b 画一条连线（消息 / 自由线 / 分隔线同款手势）：steps 8、松手后
 *  等 300ms 让落库与重路由完成——比 dragWorld 的 250ms 多一拍，画线后立刻读文档真值
 *  更稳；holdMs = 松手前按住多久（「慢拖超过撤销捕获窗口」类用例）。不做任何断言 */
export async function strokeWorld(
  page: Page,
  from: [number, number],
  to: [number, number],
  holdMs = 0,
): Promise<void> {
  const a = await toPage(page, from[0], from[1]);
  const b = await toPage(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(300);
}
