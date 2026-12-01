import type { Page, Route } from '@playwright/test';

/**
 * 扣住富文本内核模块（R1 加载窗口 E2E）：dev 源模块与 prod hashed chunk
 * 都匹配 richTextEditor/tiptap；路由在 goto 前安装，测试主动 release，不用 sleep。
 */
const MODULE_PATTERN = /(richTextEditor\.ts|richTextEditor-[\w-]+\.js|tiptap)/;

export async function holdRichEditorModule(page: Page) {
  let releaseGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  let markRequest!: () => void;
  const requested = new Promise<void>((resolve) => {
    markRequest = resolve;
  });
  let pending = 0;
  let resolveAll!: () => void;
  const allContinued = new Promise<void>((resolve) => {
    resolveAll = resolve;
  });
  const handler = async (route: Route): Promise<void> => {
    pending++;
    try {
      markRequest();
      await gate;
      await route.continue();
    } finally {
      pending--;
      if (pending === 0) resolveAll();
    }
  };
  await page.route(MODULE_PATTERN, handler);
  return {
    waitForRequest: () => requested,
    release: async () => {
      releaseGate();
      if (pending > 0) await allContinued;
    },
    unroute: () => page.unroute(MODULE_PATTERN, handler),
  };
}

export async function modelCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: { __debug: { vmStates: unknown[] } };
      }
    ).__spinthDebug.__debug;
    return d.vmStates.length;
  });
}

export async function targetId(page: Page, type = 'TEXT'): Promise<string> {
  return page.evaluate((t) => {
    const d = (
      window as unknown as {
        __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
      }
    ).__spinthDebug.__debug;
    return String(d.vmStates.find((s) => String(s.type) === t)?.id ?? '');
  }, type);
}

export async function cursorMode(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: { __debug: { viewport: { cursorMode$: { value: string } } } };
      }
    ).__spinthDebug.__debug;
    return d.viewport.cursorMode$.value;
  });
}
