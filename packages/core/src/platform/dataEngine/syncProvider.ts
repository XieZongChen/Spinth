import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';

/** 宿主可注入的同步传输最小契约（y-websocket 的 WebsocketProvider 结构兼容）。 */
export interface ISyncProvider {
  readonly awareness: Awareness;
  on(event: 'status', cb: (event: { status: string }) => void): void;
  on(event: 'sync', cb: () => void): void;
  destroy(): void;
}

export interface ISyncProviderCreateOptions {
  url: string;
  room: string;
  doc: Y.Doc;
  connect: boolean;
}

/** 同步传输工厂；返回 Promise 以兼容动态加载。 */
export interface ISyncProviderFactory {
  create(options: ISyncProviderCreateOptions): ISyncProvider | Promise<ISyncProvider>;
}

/** 默认实现：只有确实需要协同时才动态加载 y-websocket。 */
export async function createYWebsocketProvider(
  options: ISyncProviderCreateOptions,
): Promise<ISyncProvider> {
  const { WebsocketProvider } = await import('y-websocket');
  return new WebsocketProvider(options.url, options.room, options.doc, {
    connect: options.connect,
  });
}
