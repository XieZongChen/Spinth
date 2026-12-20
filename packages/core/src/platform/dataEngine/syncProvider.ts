import type { ISyncProvider, ISyncProviderCreateOptions } from '../../types';

export type { ISyncProvider, ISyncProviderCreateOptions, ISyncProviderFactory } from '../../types';

/** 默认实现：只有确实需要协同时才动态加载 y-websocket。 */
export async function createYWebsocketProvider(
  options: ISyncProviderCreateOptions,
): Promise<ISyncProvider> {
  const { WebsocketProvider } = await import('y-websocket');
  return new WebsocketProvider(options.url, options.room, options.doc, {
    connect: options.connect,
  });
}
