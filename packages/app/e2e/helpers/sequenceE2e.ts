import { expect, type Page } from '@playwright/test';
// 手势在本文件内部也要用（clickCreateLifeline / drawLineWorld）：`export … from` 不引入
// 本地绑定，必须单独 import 一份再转出
import {
  clickWorld,
  dragWorld,
  holdDrag,
  pasteAtWorld,
  strokeWorld,
  toPage,
  TOP_BAR,
} from './sequenceGestureE2e';

/** 时序图 E2E 公共 helper（docs/04-widgets-and-diagrams/sequence-diagram.md）：断言走 __spinthDebug.__debug
 *  探针（世界坐标）；指针手势与坐标换算在 sequenceGestureE2e（这里 re-export，
 *  调用方 import 路径不变）。批量路径后的断言读 model.toJSON() 文档真值。 */

export { clickWorld, dragWorld, holdDrag, pasteAtWorld, strokeWorld, toPage, TOP_BAR };

export interface LifelineSnap {
  id: string;
  type: string;
  label?: string;
  head?: string;
  parentId?: string;
  zOrder?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function vmStates<T = Record<string, unknown>>(page: Page): Promise<T[]> {
  return page.evaluate(
    () =>
      (
        window as unknown as { __spinthDebug: { __debug: { vmStates: unknown[] } } }
      ).__spinthDebug.__debug.vmStates.slice() as T[],
  );
}

export async function lifelinesOf(page: Page): Promise<LifelineSnap[]> {
  return (await vmStates(page)).filter((s) => s.type === 'LIFELINE') as LifelineSnap[];
}

export async function cursorModeOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { cursorMode$: { getValue(): string } } }
    ).__spinth.cursorMode$.getValue(),
  );
}

export async function selectedIdsOf(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { selectedIds: string[] } } }).__spinthDebug
        .__debug.selectedIds,
  );
}

/** 缩放编辑框当前矩形（未选中 = null） */
export async function editorFrameOf(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              editorFrame: { x: number; y: number; width: number; height: number } | null;
            };
          };
        }
      ).__spinthDebug.__debug.editorFrame,
  );
}

/** 最近一次避障集合（network.spec N-6 同款探针） */
export async function obstaclesOf(page: Page): Promise<Array<Record<string, number>> | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { lastRouteObstacles: Array<Record<string, number>> | null } };
        }
      ).__spinthDebug.__debug.lastRouteObstacles,
  );
}

/** 文档真值（model.toJSON）——批量路径 / undo·redo 后 vm.state 可能滞后 */
export async function docOf(page: Page, id: string): Promise<LifelineSnap | null> {
  return page.evaluate((widgetId) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { getModelById(i: string): { toJSON(): unknown } | undefined } };
        };
      }
    ).__spinthDebug.__debug.engine;
    return (eng.getModelById(widgetId)?.toJSON() as LifelineSnap | undefined) ?? null;
  }, id);
}

export async function modelCountOf(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __spinthDebug: { __debug: { modelCount: number } } }).__spinthDebug
        .__debug.modelCount,
  );
}

/** 连线文档 / vm 快照（消息断言用；可选键缺省 = 数据里没有这个键） */
export interface LineSnap {
  id: string;
  type: string;
  points: Array<[number, number]>;
  startNodeId: string | null;
  endNodeId: string | null;
  startJoin: string | null;
  endJoin: string | null;
  startPort?: number;
  endPort?: number;
  lineType: string;
  startArrow: string;
  endArrow: string;
  dashed: boolean;
  /** 线上文字（HTML）与其侧别（缺省 = 骑线镂空，数据里没有这个键或值为 undefined） */
  text?: string;
  textRatio?: number;
  textSide?: 'above' | 'below';
}

/** 最近一次的线上文字盒（E2E 探针 lineKnockout）：骑线 = 镂空矩形（字形 + 内边距），
 *  侧别 = 字形盒；无字 / 未选中线 = null */
export async function lineKnockoutOf(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              lineKnockout: { x: number; y: number; width: number; height: number } | null;
            };
          };
        }
      ).__spinthDebug.__debug.lineKnockout,
  );
}

export async function linesOf(page: Page): Promise<LineSnap[]> {
  return (await vmStates(page)).filter((s) => s.type === 'LINE') as LineSnap[];
}

export async function lineDoc(page: Page, id: string): Promise<LineSnap | null> {
  return docOf(page, id) as unknown as LineSnap | null;
}

/** 画一条连线（消息 / 自由线 / 分隔线）并返回新线的文档真值——恰好新建一条，
 *  多了少了都是夹具或手势出了问题，先于后续断言暴露 */
export async function drawLineWorld(
  page: Page,
  from: [number, number],
  to: [number, number],
): Promise<LineSnap> {
  const before = new Set((await linesOf(page)).map((l) => l.id));
  await strokeWorld(page, from, to);
  const created = (await linesOf(page)).filter((l) => !before.has(l.id));
  expect(created, '应恰好新建一条线').toHaveLength(1);
  return (await lineDoc(page, created[0]!.id))!;
}

/** 连线工具 / 选中态的连接点快照（E2E 探针 lineAnchors；null = 未显示） */
export async function lineAnchorsOf(page: Page): Promise<Array<{ x: number; y: number }> | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: {
            __debug: { lineAnchors: Array<{ x: number; y: number }> | null };
          };
        }
      ).__spinthDebug.__debug.lineAnchors,
  );
}

/** 最近一帧拖拽预览路由（E2E 探针 linePreview；null = 未在预览） */
export async function linePreviewOf(page: Page): Promise<Array<[number, number]> | null> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: {
            __debug: { linePreview: Array<[number, number]> | null };
          };
        }
      ).__spinthDebug.__debug.linePreview,
  );
}

/** 时序图二级菜单选图元（菜单项可访问名 = 选项 label），等到该项点亮 */
export async function setSequenceKind(page: Page, label: string): Promise<void> {
  const item = page
    .locator('[data-spinth-tool-flyout]')
    .getByRole('menuitemradio', { name: label });
  await item.click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
}

/** 时序图消息工具：Q 进工具 + 二级菜单选消息种类 */
export async function pressMessageTool(
  page: Page,
  kind: '同步消息' | '异步消息' | '返回消息' = '同步消息',
): Promise<void> {
  await pressSequenceTool(page);
  await setSequenceKind(page, kind);
}

/** 快捷键 Q 进时序图工具，等到模式落地 */
export async function pressSequenceTool(page: Page): Promise<void> {
  await page.keyboard.press('q');
  await expect.poll(() => cursorModeOf(page)).toBe('sequence');
}

/** 快捷键 V 回选择工具 */
export async function backToCursor(page: Page): Promise<void> {
  await page.keyboard.press('v');
  await expect.poll(() => cursorModeOf(page)).toBe('cursor');
}

/** 时序图工具已激活：在世界 (x, y) 单击创建一条生命线（默认尺寸按下点居中），
 *  返回新件的 vm 快照 */
export async function clickCreateLifeline(page: Page, x: number, y: number): Promise<LifelineSnap> {
  const before = new Set((await lifelinesOf(page)).map((l) => l.id));
  await clickWorld(page, x, y);
  await expect
    .poll(async () => (await lifelinesOf(page)).filter((l) => !before.has(l.id)).length)
    .toBe(1);
  return (await lifelinesOf(page)).find((l) => !before.has(l.id))!;
}

/** 批量建件（engine.add，bench / network 先例）：id 由调用方给；**不包外层事务**
 *  ——外层事务内「创建后紧接的写入」对 mid-transaction 才挂上的 vm 观察者不可见 */
export async function engineAdd(
  page: Page,
  widgets: Array<Record<string, unknown>>,
): Promise<void> {
  await page.evaluate((ws) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug.engine;
    for (const w of ws) eng.add({ zOrder: eng.genInitialOrder(), ...w });
  }, widgets);
  await page.waitForTimeout(400);
}

/** 等防抖持久化落盘（刷新前的必要等待） */
export async function waitSaved(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      (
        window as unknown as { __spinth: { persistState$: { getValue(): string } } }
      ).__spinth.persistState$.getValue() === 'saved',
    undefined,
    { timeout: 10_000 },
  );
}

export function rectOf(s: { x: number; y: number; width: number; height: number }): number[] {
  return [s.x, s.y, s.width, s.height];
}

/** 激活条快照：lifelineId 缺省 = 未绑定；可选键缺省 = 数据里没有这个键 */
export interface ActivationSnap {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  lifelineId?: string;
  parentId?: string;
  zOrder?: string;
}

export async function activationsOf(page: Page): Promise<ActivationSnap[]> {
  return (await vmStates(page)).filter((s) => s.type === 'ACTIVATION') as ActivationSnap[];
}

/** 激活条文档真值（绑定断言读它——拖拽 / 粘贴批量路径后 vm.state 可能滞后） */
export async function activationDoc(page: Page, id: string): Promise<ActivationSnap | null> {
  return docOf(page, id) as unknown as ActivationSnap | null;
}

/** 时序图激活条工具：Q 进工具 + 二级菜单选「激活条」 */
export async function pressActivationTool(page: Page): Promise<void> {
  await pressSequenceTool(page);
  await setSequenceKind(page, '激活条');
}

/** 时序图工具 + 二级菜单选任意种类的图元（分隔线 / 片段 alt·opt·loop·par 等；
 *  菜单项可访问名 = 选项 label——片段项就是关键字本身） */
export async function pressSequenceKind(page: Page, label: string): Promise<void> {
  await pressSequenceTool(page);
  await setSequenceKind(page, label);
}

/** 容器快照（组合片段 = FRAME 预设，docs/04-widgets-and-diagrams/sequence-diagram.md）：fill / title 可选 */
export interface FrameSnap {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  fill?: string;
  color?: string;
  parentId?: string;
}

export async function framesOf(page: Page): Promise<FrameSnap[]> {
  return (await vmStates(page)).filter((s) => s.type === 'FRAME') as FrameSnap[];
}

/** 撤销 / 重做可用性（公开输出流 canUndo$ / canRedo$ 的当前值） */
export async function canUndoOf(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { canUndo$: { getValue(): boolean } } }
    ).__spinth.canUndo$.getValue(),
  );
}

export async function canRedoOf(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    (
      window as unknown as { __spinth: { canRedo$: { getValue(): boolean } } }
    ).__spinth.canRedo$.getValue(),
  );
}
