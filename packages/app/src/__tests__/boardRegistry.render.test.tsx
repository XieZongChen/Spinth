// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BOARDS_KEY,
  LEGACY_TITLE_PREFIX,
  readBoards,
  reconcileBoards,
  removeBoardMeta,
  renameBoard,
} from '../boards/boardRegistry';

beforeEach(() => {
  localStorage.clear();
});

describe('boardRegistry', () => {
  it('reconcile：补录 IDB 旧库、清理死记录、保留 current、按 updatedAt 排序', () => {
    const stored = [
      { docId: 'dead', title: '死', createdAt: 1, updatedAt: 1 },
      { docId: 'current', title: '当前', createdAt: 2, updatedAt: 2 },
      { docId: 'old', title: '旧', createdAt: 3, updatedAt: 3 },
    ];
    localStorage.setItem(LEGACY_TITLE_PREFIX + 'idb-only', '迁移标题');
    const list = reconcileBoards(stored, ['current', 'old', 'idb-only'], 'current', 99);
    expect(list.map((b) => b.docId)).toEqual(['idb-only', 'old', 'current']);
    expect(list.find((b) => b.docId === 'idb-only')?.title).toBe('迁移标题');
    expect(list.some((b) => b.docId === 'dead')).toBe(false);
    expect(list.find((b) => b.docId === 'current')).toBeDefined();
  });

  it('persistedIds=null 安全回退本地列表', () => {
    const stored = [{ docId: 'a', title: 'A', createdAt: 1, updatedAt: 2 }];
    expect(reconcileBoards(stored, null, 'a').map((b) => b.docId)).toEqual(['a']);
  });

  it('rename 空串回落 docId、写 registry 并镜像旧键；remove 清旧键', () => {
    localStorage.setItem(LEGACY_TITLE_PREFIX + 'a', '旧标题');
    expect(renameBoard('a', '  ').title).toBe('a');
    expect(localStorage.getItem(LEGACY_TITLE_PREFIX + 'a')).toBeNull();
    expect(renameBoard('a', '新标题').title).toBe('新标题');
    expect(localStorage.getItem(LEGACY_TITLE_PREFIX + 'a')).toBe('新标题');
    expect(JSON.parse(localStorage.getItem(BOARDS_KEY)!)[0].title).toBe('新标题');
    removeBoardMeta('a');
    expect(readBoards()).toHaveLength(0);
    expect(localStorage.getItem(LEGACY_TITLE_PREFIX + 'a')).toBeNull();
  });
});
