import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField } from './common';

/** 符号控件（docs/04-widgets-and-diagrams/symbols-and-network.md）：矢量图标 + 外置单行标签（标签计入
 *  bbox，几何走独立 rect 同 SHAPE 扁平化路径）。symbol 不用 enum——旧客户端
 *  打开新项目文件未知类型跳过 + warning（docs/02-data-and-storage/project-file.md），未知 id 渲染占位图（D7） */
export const SymbolSchema = z.object({
  id: z.string(),
  type: z.literal('SYMBOL'),
  zOrder: z.string(),
  /** 符号种类 id（§4.1 清单，SYMBOL_KINDS 单源）；未知值降级占位（D7） */
  symbol: z.string().default('net-server'),
  /** 外置标签（纯文本非 HTML，单行 ≤64 字符）；空串 = 只画图标 */
  label: z.string().default(''),
  /** 逐实例着色（hex）；缺省 = 主题文字色（light #333333 / dark #ededf2），
   *  图标与标签同色；写入即固定不随主题反转（同 textColor 实例数据语义） */
  color: z.string().optional(),
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type SymbolData = z.infer<typeof SymbolSchema>;
