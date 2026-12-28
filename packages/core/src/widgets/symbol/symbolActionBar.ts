import type { IActionBarItem } from '../../types';
import { swatches, TEXT_COLOR_PALETTE } from '../../traits/actionBarTrait';
import { resolveSymbolColor } from './symbolGeometry';
import { BPMN_SYMBOL_OPTIONS, isBpmnSymbolKind, SYMBOL_OPTIONS } from './symbolService';

/**
 * SYMBOL 符号控件单选 ActionBar 项（docs/04-widgets-and-diagrams/symbols-and-network.md）：
 * 类型 popover 写 { symbol }、颜色 popover 写 { color }（无「跟随主题」还原项，写入即固定；
 * 缺省触发钮如实显示主题墨色点，resolveSymbolColor 单源）。
 */
export function symbolActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  return [
    {
      id: 'symbol',
      group: 'form',
      kind: 'popover',
      label: '符号类型',
      value: String(data.symbol ?? 'net-server'),
      // 分池（docs/04-widgets-and-diagrams/bpmn.md）：BPMN 事件/网关与网络/存储/文档分开，
      // 符号工具坞仍只列 SYMBOL_OPTIONS；未知 bpmn-* 也走 BPMN 池
      options: isBpmnSymbolKind(String(data.symbol ?? '')) ? BPMN_SYMBOL_OPTIONS : SYMBOL_OPTIONS,
    },
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '颜色',
      value: String(data.color ?? ''),
      ...(data.color === undefined ? { displaySwatch: resolveSymbolColor(data) } : {}),
      options: swatches(TEXT_COLOR_PALETTE),
    },
  ];
}
