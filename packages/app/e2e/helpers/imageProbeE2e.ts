import { expect, type Page } from '@playwright/test';

/** 图片/资产 E2E 公共探针 helper（docs/01-architecture/conventions.md） */

/** 1×1 PNG（长边 1 ≤ 480 钳制上限自然满足；断言用 natural 尺寸） */
export const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export interface ImageLoadProbe {
  src: string;
  state: string;
  attempts: number;
  acquires: number;
  textureUid: number;
}

export async function imageState(
  page: Page,
): Promise<{ count: number; img: { width?: number; height?: number; srcLen?: number } | null }> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: { modelCount: number; vmStates: Array<Record<string, unknown>> };
        };
      }
    ).__spinthDebug.__debug;
    const s = d.vmStates.find((v) => v.type === 'IMAGE');
    return {
      count: d.modelCount,
      img:
        s === undefined
          ? null
          : {
              width: s.width as number,
              height: s.height as number,
              srcLen: String(s.src ?? '').length,
            },
    };
  });
}

export async function persisted(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (
            window as unknown as {
              __spinth: { persistState$: { getValue(): string } };
            }
          ).__spinth.persistState$.getValue(),
        ),
      { timeout: 5_000 },
    )
    .toBe('saved');
}

/** 纹理缓存/租约/加载会话探针（docs/02-data-and-storage/assets.md-§4）；idle=true 为保活空闲条目，
 *  keepAlive 汇报空闲池条目数与估算字节（docs/02-data-and-storage/assets.md） */
export function textureProbes(page: Page): Promise<{
  entries: Array<{ key: string; refs: number; uid: number; idle: boolean }>;
  pending: number;
  keepAlive: { count: number; bytes: number };
  leases: Record<string, number>;
  loads: ImageLoadProbe[];
}> {
  return page.evaluate(() => {
    const d = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            imageTextures: {
              entries: Array<{ key: string; refs: number; uid: number; idle: boolean }>;
              pending: number;
              keepAlive: { count: number; bytes: number };
            };
            assetLeases: Record<string, number>;
            vmStates: Array<Record<string, unknown>>;
          };
        };
      }
    ).__spinthDebug.__debug;
    return {
      entries: d.imageTextures.entries,
      pending: d.imageTextures.pending,
      keepAlive: d.imageTextures.keepAlive,
      leases: d.assetLeases,
      loads: d.vmStates.filter((v) => v.type === 'IMAGE').map((v) => v.imageLoad as ImageLoadProbe),
    };
  });
}

/** 尾部盐唯一 PNG（共用 base64 会内容寻址跨 doc 去重，计数判读须唯一化）。
 *  salt 可显式传入：同一用例需要两张不同内容时固定盐，避免 Date.now 同毫秒撞车。 */
export function saltedPngB64(page: Page, salt = Date.now() % 0xffffffff): Promise<string> {
  return page.evaluate(
    ({ b64, s }) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length + 4);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      new DataView(bytes.buffer).setUint32(bin.length, s);
      let out = '';
      for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
      return btoa(out);
    },
    { b64: PNG_B64, s: salt },
  );
}

export function pasteB64(page: Page, b64: string): Promise<void> {
  return page.evaluate((data) => {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'e2e.png', { type: 'image/png' }));
    document.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, b64);
}

export function removeFirstImage(page: Page): Promise<void> {
  return page.evaluate(() => {
    const w = (
      window as unknown as {
        __spinthDebug: {
          __debug: {
            vmStates: Array<Record<string, unknown>>;
            engine: { removeByIds(ids: string[]): void };
          };
        };
      }
    ).__spinthDebug;
    const img = w.__debug.vmStates.find((v) => v.type === 'IMAGE');
    if (img) w.__debug.engine.removeByIds([String(img.id)]);
  });
}
