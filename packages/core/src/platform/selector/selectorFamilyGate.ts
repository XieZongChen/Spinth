import type { Point } from 'pixi.js';
import type { IFamilyInteractionDelegate, IPointerEventInfo } from '../../types';

/**
 * 控件族按下分流门：按下在已注册子元素交互委托的控件族上时，交由委托判定
 * 折叠/展开消费、子元素级拖拽接管或焦点复位，未接管则落回通用选中/整图拖拽路径。
 */

/** 控件族按下处理结果；'pass' = 未接管，落回通用路径 */
export type FamilyGateResult =
  | { kind: 'consumed' } // 内部控件（如折叠徽标）已消费本次按下
  | { kind: 'dragging'; wasSelected: boolean } // 委托接管子元素拖拽会话
  | { kind: 'focus-root' } // 命中根元素：重置焦点后落回通用路径选整图
  | { kind: 'pass' }; // 未命中子元素：落回通用路径

export function familyPointerDown(
  delegate: IFamilyInteractionDelegate,
  top: { id: string },
  e: IPointerEventInfo,
  isSelected: (id: string) => boolean,
  setSelected: (ids: string[]) => void,
): FamilyGateResult {
  const toggleId = delegate.hitToggle?.(top.id, e.world);
  if (toggleId) {
    delegate.focusNode?.(top.id, toggleId);
    setSelected([top.id]);
    delegate.toggleCollapseAt?.(top.id, toggleId);
    return { kind: 'consumed' };
  }
  const node = (top as unknown as { hitNode(p: Point): { model: { id: string } } | null }).hitNode(
    e.world,
  );
  const wasSelected = isSelected(top.id);
  if (node && delegate.startDrag(top.id, node.model.id, e.world)) {
    delegate.focusNode?.(top.id, node.model.id);
    setSelected([top.id]);
    return { kind: 'dragging', wasSelected };
  }
  if (node) {
    delegate.focusRoot?.(top.id);
  }
  return { kind: node ? 'focus-root' : 'pass' };
}
