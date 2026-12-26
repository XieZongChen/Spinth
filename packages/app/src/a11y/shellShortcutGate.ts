import { isEditableTarget } from '@spinth/core';
import { useSpinthStore } from '../store/spinthStore';
import { isHostUiModalOpen } from './uiModal';

export interface IShellShortcutGateOptions {
  /** 是否要求画布可写且未断网阻断（默认 false；如 ? 与 Shift+M 在只读下可用） */
  requireEditable?: boolean;
  /** 已处于打开态时允许跳过模态阻塞以支持再次按键收起（如 ? / D） */
  allowWhenModalOpen?: boolean;
}

/**
 * 壳层全局快捷键统一闸门（D / W / ? / Shift+M 共用）：
 * 统一拦截输入态、富文本编辑态、右键菜单打开期、宿主模态浮层期与只读/断网态，
 * 避免各组件分散绑定 keydown 导致闸门口径不一致。
 */
export function canTriggerShellShortcut(
  target: EventTarget | null,
  opts: IShellShortcutGateOptions = {},
): boolean {
  const s = useSpinthStore.getState();
  if (opts.requireEditable && (!s.editable || s.editBlocked)) return false;
  if (s.richFormatState !== null || s.contextMenu.show) return false;
  if (isEditableTarget(target) || isEditableTarget(document.activeElement)) return false;
  if (!opts.allowWhenModalOpen && isHostUiModalOpen()) return false;
  return true;
}
