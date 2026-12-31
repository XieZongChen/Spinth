/**
 * BoardSDK 拉取式查询（docs/01-architecture/overview.md）——getSelectionBounds /
 * toScreenPoint / getMindAddButtons（脑图焦点分支与四个
 * 早退逐字保留）。对 app.ts 只允许 import type；BoardSDK 同名方法一行委托。
 */
import type { IRect } from '../../common/geometry';
import { unionRects } from '../../common/geometry';
import type { IMindAddButtonsState, ITreeAddButtonsState } from '../../types';
import type { IBoardQueryHost } from './boardHost';
import { isTreeWidgetType } from '../../types';
import { TREE_KINDS } from '../../widgets/tree/treeRegistry';

/** 选中元素世界坐标外接矩形（无选中返回 null） */
export function getSelectionBounds(host: IBoardQueryHost): IRect | null {
  const ids = host.selector.selected$.value;
  // 4.9 节点级选中：ActionBar（含删除按钮）定位到**焦点节点本体**；根焦点同样如此
  // ——既有设计 actionBar 跟的是 selectedBounds，而点根选中的是那个 MIND_NODE。
  // 挂整树 bbox 会让根焦点时的浮动栏飘到整棵树上方（用户实测：删除按钮位置异常）
  if (ids.length === 1) {
    const first = ids[0];
    const vm = first ? host.vmEngine.getVmById(first) : undefined;
    if (vm && isTreeWidgetType(vm.type)) {
      const st = host.treeService.getFocusedState();
      if (st) return st.worldRect;
    }
  }
  const bounds = ids
    .map((id) => host.vmEngine.getVmById(id)?.getBounds())
    .filter((b): b is IRect => !!b);
  return unionRects(bounds);
}

/** 世界 → 屏幕（canvas 内局部坐标；UI 定位再补画布偏移；宿主已判空） */
export function toScreenPoint(
  host: IBoardQueryHost,
  p: { x: number; y: number },
): {
  x: number;
  y: number;
} {
  return host.viewport.toScreen(p);
}

function focusedTreeScreen(host: IBoardQueryHost) {
  const ts = host.treeService;
  const vp = host.viewport;
  if (ts.isDragging || vp.cursorMode$.value !== 'cursor') return null;
  const f = ts.getFocusedState();
  if (!f) return null;
  const r = f.worldRect;
  const a = vp.toScreen({ x: r.x, y: r.y });
  const c = vp.toScreen({ x: r.x + r.width, y: r.y + r.height });
  return { f, vp, bounds: { x: a.x, y: a.y, width: c.x - a.x, height: c.y - a.y } };
}

/**
 * 脑图焦点节点 +/- 按钮定位源（docs/05-ui-and-platform/ui-layer.md）：焦点节点屏幕外接矩形 + 侧向标志。
 * 拉取式（同 getActionBarSchema 模式）——bridge 在焦点/树/视口变化时重算。
 */
export function getMindAddButtons(host: IBoardQueryHost): IMindAddButtonsState | null {
  const hit = focusedTreeScreen(host);
  if (!hit) return null;
  const { f, vp, bounds } = hit;
  return {
    bounds,
    isRoot: f.isRoot,
    direction: f.direction,
    slotLeft: vp.toScreen({ x: f.slotLeft, y: 0 }).x,
    slotRight: vp.toScreen({ x: f.slotRight, y: 0 }).x,
  };
}

/** 树形图族 + 按钮槽位（docs/04-widgets-and-diagrams/tree-diagrams.md）：四个早退
 *  与旧查询同源；槽位按 kind/orientation 计算（屏幕坐标、未钳制——react 钳制）。
 *  按钮几何常量与 react treeAddLayout 单源语义（BTN 28/GAP 8）。 */
const TREE_ADD_BTN = 28;
const TREE_ADD_GAP = 8;

export function getTreeAddButtons(host: IBoardQueryHost): ITreeAddButtonsState | null {
  const hit = focusedTreeScreen(host);
  if (!hit) return null;
  const { f, bounds } = hit;
  const vm = host.vmEngine.getVmById(f.mapId);
  if (!vm) return null;
  const kind = vm.type as ITreeAddButtonsState['kind'];
  const treeKind = TREE_KINDS[kind as keyof typeof TREE_KINDS];
  if (!treeKind) return null;
  const orientation =
    (vm as unknown as { orientation: ITreeAddButtonsState['orientation'] }).orientation ??
    treeKind.defaultOrientation;

  const midX = bounds.x + bounds.width / 2 - TREE_ADD_BTN / 2;
  const midY = bounds.y + bounds.height / 2 - TREE_ADD_BTN / 2;

  const slots: ITreeAddButtonsState['slots'] = [];
  const child = (side: 'left' | 'right' | undefined, left: number, top: number): void => {
    slots.push({ key: 'child', side, left, top });
  };
  const sibling = (left: number, top: number): void => {
    if (!f.isRoot) slots.push({ key: 'sibling', left, top });
  };
  if (!treeKind.supportsSides || orientation === 'top-down') {
    child(undefined, midX, bounds.y + bounds.height + TREE_ADD_GAP);
    sibling(bounds.x + bounds.width + TREE_ADD_GAP, midY);
  } else if (orientation === 'vertical') {
    if (f.isRoot || f.direction === 'left')
      child('left', midX, bounds.y - TREE_ADD_BTN - TREE_ADD_GAP);
    if (f.isRoot || f.direction === 'right')
      child('right', midX, bounds.y + bounds.height + TREE_ADD_GAP);
    sibling(bounds.x + bounds.width + TREE_ADD_GAP, midY);
  } else {
    if (f.isRoot || f.direction === 'left')
      child('left', bounds.x - TREE_ADD_BTN - TREE_ADD_GAP, midY);
    if (f.isRoot || f.direction === 'right')
      child('right', bounds.x + bounds.width + TREE_ADD_GAP, midY);
    sibling(midX, bounds.y + bounds.height + TREE_ADD_GAP);
  }
  return { kind, orientation, isRoot: f.isRoot, bounds, slots };
}
