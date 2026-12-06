import { WIDGET_REGISTRY, type WidgetFamily } from './capabilities';

/** family === 'tree' 的类型集（编译期从注册表派生，docs/04-widgets-and-diagrams/tree-diagrams.md D1）：
 *  引擎判定单源——注册表加树类型而此处不覆盖会在 TREE_KINDS 编译锁处红 */
export type TreeWidgetType = {
  [K in keyof typeof WIDGET_REGISTRY]: (typeof WIDGET_REGISTRY)[K]['family'] extends 'tree'
    ? K
    : never;
}[keyof typeof WIDGET_REGISTRY];

/** 运行时树判定（vmEngine 查询豁免 / culling 豁免 / selector 节点拖拽分流共用） */
export function isTreeWidgetType(type: string): type is TreeWidgetType {
  const entry = (WIDGET_REGISTRY as Record<string, { family?: WidgetFamily }>)[type];
  return entry?.family === 'tree';
}

/** 能力位派生类型集：`TYPES_WHERE('editable')` 等——消费方
 *  （编辑会话/参考线/橡皮）从注册表派生，散落硬编码 Set 全部收口单源 */
export function TYPES_WHERE(
  cap:
    | 'rotatable'
    | 'groupable'
    | 'resizable'
    | 'movable'
    | 'selectable'
    | 'keepRatio'
    | 'editable'
    | 'referenceable'
    | 'erasable',
): string[] {
  return Object.entries(WIDGET_REGISTRY)
    .filter(([, e]) => e.capabilities[cap])
    .map(([t]) => t);
}
