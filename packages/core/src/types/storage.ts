/**
 * 存储状态公共契约（docs/02-data-and-storage/data-engine.md）：浏览器持久化授权与站点配额的可见化。
 * 区分两种状态：persistState$ 是文档写 IndexedDB 的落盘状态（DbProviderService）；
 * IStorageStatus 是浏览器持久化授权 + 站点配额估算（navigator.storage）。
 * 状态边界只做编译期类型约束——这些值不进入文档与网络，无需运行时 schema。
 * IStorageManager 为注入端口，测试替身与浏览器实现同源。
 */

/** 浏览器持久化授权（不是文档落盘；后者看 persistState$）。 */
export type StoragePersistence =
  | 'unsupported' // 无 navigator.storage
  | 'unknown' // 未查询/查询失败
  | 'persisted'
  | 'not-persisted';

export type StoragePressure = 'unknown' | 'ok' | 'warn' | 'critical';

export type StoragePersistOutcome = 'granted' | 'denied' | 'failed';

export interface IStorageStatus {
  supported: boolean;
  canPersist: boolean;
  persistence: StoragePersistence;
  persistOutcome: StoragePersistOutcome | null;
  usage: number | null;
  quota: number | null;
  pressure: StoragePressure;
  requestingPersist: boolean;
  estimateFailed: boolean;
  persistedQueryFailed: boolean;
}

/** 注入端口：测试替身与浏览器实现同源；方法可缺失（老浏览器）。 */
export interface IStorageManager {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
}

export const INITIAL_STORAGE_STATUS: IStorageStatus = {
  supported: true,
  canPersist: false,
  persistence: 'unknown',
  persistOutcome: null,
  usage: null,
  quota: null,
  pressure: 'unknown',
  requestingPersist: false,
  estimateFailed: false,
  persistedQueryFailed: false,
};
