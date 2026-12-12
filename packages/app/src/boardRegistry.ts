/** 本地画布注册表（docs/02-data-and-storage/data-engine.md）：localStorage 元数据 +
 *  IndexedDB 对账；标题继续镜像 Batch 4 的 spinth:title:<docId> 键。 */
export interface IBoardMeta {
  docId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export const BOARDS_KEY = 'spinth.boards.v1';
export const LEGACY_TITLE_PREFIX = 'spinth:title:';
export const BOARDS_CHANGED_EVENT = 'spinth:boards-changed';

const VALID_ID = /^[A-Za-z0-9_-]{1,128}$/;

function readRaw(): IBoardMeta[] {
  try {
    const raw = localStorage.getItem(BOARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is IBoardMeta =>
        !!b &&
        typeof (b as IBoardMeta).docId === 'string' &&
        VALID_ID.test((b as IBoardMeta).docId) &&
        typeof (b as IBoardMeta).title === 'string',
    );
  } catch {
    return [];
  }
}

export function readBoards(): IBoardMeta[] {
  return readRaw();
}

export function writeBoards(list: IBoardMeta[]): void {
  try {
    localStorage.setItem(BOARDS_KEY, JSON.stringify(list));
  } catch {
    // 隐私模式/配额满：仅在本次内存视图生效
  }
}

export function legacyTitle(docId: string): string | null {
  try {
    return localStorage.getItem(LEGACY_TITLE_PREFIX + docId);
  } catch {
    return null;
  }
}

export function readBoardTitle(docId: string): string {
  return readRaw().find((b) => b.docId === docId)?.title ?? legacyTitle(docId) ?? docId;
}

function emitChange(): void {
  try {
    window.dispatchEvent(new Event(BOARDS_CHANGED_EVENT));
  } catch {
    // SSR/测试无 window
  }
}

export function touchBoard(docId: string, now = Date.now()): IBoardMeta {
  const list = readRaw();
  const found = list.find((b) => b.docId === docId);
  if (found) {
    found.updatedAt = now;
    writeBoards(list);
    return found;
  }
  const meta = { docId, title: legacyTitle(docId) ?? docId, createdAt: now, updatedAt: now };
  writeBoards([meta, ...list]);
  return meta;
}

export function renameBoard(docId: string, title: string, now = Date.now()): IBoardMeta {
  const clean = title.trim() || docId;
  const list = readRaw();
  const found = list.find((b) => b.docId === docId);
  if (found) {
    found.title = clean;
    found.updatedAt = now;
  } else {
    list.push({ docId, title: clean, createdAt: now, updatedAt: now });
  }
  writeBoards(list);
  try {
    if (clean === docId) localStorage.removeItem(LEGACY_TITLE_PREFIX + docId);
    else localStorage.setItem(LEGACY_TITLE_PREFIX + docId, clean);
  } catch {
    // 隐私模式：仅本会话
  }
  emitChange();
  return found ?? list[list.length - 1]!;
}

export function removeBoardMeta(docId: string): void {
  writeBoards(readRaw().filter((b) => b.docId !== docId));
  try {
    localStorage.removeItem(LEGACY_TITLE_PREFIX + docId);
    localStorage.removeItem('spinth:vp:' + docId);
  } catch {
    // no-op
  }
  emitChange();
}

/** 合并 localStorage 注册表与 IndexedDB 枚举；persistedIds=null 时安全回退本地列表。 */
export function reconcileBoards(
  stored: IBoardMeta[],
  persistedIds: string[] | null,
  currentDocId: string,
  now = Date.now(),
  readLegacy: (docId: string) => string | null = legacyTitle,
): IBoardMeta[] {
  const byId = new Map<string, IBoardMeta>();
  for (const b of stored) if (VALID_ID.test(b.docId)) byId.set(b.docId, { ...b });
  if (persistedIds !== null) {
    const live = new Set(persistedIds);
    for (const id of persistedIds) {
      if (!byId.has(id)) {
        byId.set(id, {
          docId: id,
          title: readLegacy(id) ?? id,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    for (const id of [...byId.keys()]) {
      if (!live.has(id) && id !== currentDocId) byId.delete(id);
    }
  }
  return [...byId.values()].sort(
    (a, b) => b.updatedAt - a.updatedAt || a.docId.localeCompare(b.docId),
  );
}
