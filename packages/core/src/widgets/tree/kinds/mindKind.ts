/**
 * mind kind 配置（docs/04-widgets-and-diagrams/tree-diagrams.md）：静态策略对象，
 * 行为冻结；横向/竖向只查表，不再每次 new。
 * 本文件只 import 纯策略模块，不 import Model/Vm/Service（防环）。
 */
import type { TreeOrientation } from '../../../types/tree';
import type {
  ITreeConnector,
  ITreeKind,
  ITreeLayout,
  ITreeNav,
  ITreeNavCtx,
  ITreeStyle,
} from '../treeRegistry';
import { layoutMindTree } from '../layout/mindHorizontal';
import { layoutMindTreeVertical } from '../layout/mindVertical';
import type { ILayoutNode, ILayoutResult } from '../layout/types';
import type { ITreeEdge } from '../connector/types';
import type { INavNode } from '../nav/types';
import {
  nodeConnectorPath,
  nodeConnectorPathVertical,
  rootConnectorCmds,
  rootConnectorCmdsVertical,
} from '../connector/mindConnector';
import {
  mindNavigate,
  mindNavigateVertical,
  focusAfterDelete as mindFocusAfterDelete,
} from '../nav/mindNav';
import { MIND_COLORS } from './mind/style';
import { buildTreeDropAreas, hitTreeDropAreas } from '../drop/mindDrop';
import type { ITreeDropModelHost, ITreeDropVmHost } from '../treeRegistry';
import { nodeDirection } from '../model/treeSpec';
import { MIND_ROOT_LABEL, mindPresentation, type ITreeNodePresentation } from './mind/style';

export {
  MIND_COLORS,
  MIND_ROOT_LABEL,
  MIND_ROOT_STYLE,
  MIND_NODE_STYLE,
  NODE_MAX_WIDTH,
} from './mind/style';

const horizontalLayout: ITreeLayout = {
  layout: (root: ILayoutNode): ILayoutResult => layoutMindTree(root),
};
const verticalLayout: ITreeLayout = {
  layout: (root: ILayoutNode): ILayoutResult => layoutMindTreeVertical(root),
};
const horizontalConnector: ITreeConnector = {
  path: (edge: ITreeEdge) =>
    edge.depth === 1
      ? rootConnectorCmds(edge.parent, edge.child, edge.side === 'left')
      : nodeConnectorPath(edge.parent, edge.child),
};
const verticalConnector: ITreeConnector = {
  path: (edge: ITreeEdge) =>
    edge.depth === 1
      ? rootConnectorCmdsVertical(edge.parent, edge.child, edge.side === 'left')
      : nodeConnectorPathVertical(edge.parent, edge.child),
};
const mindFocusAfterDeleteAdapted = (
  nodeId: string,
  ctx: { root: INavNode; byId: Map<string, INavNode> },
): string | null => {
  const navNode = ctx.byId.get(nodeId);
  if (!navNode) return null;
  return mindFocusAfterDelete(new Set([nodeId]), navNode)?.id ?? null;
};
const horizontalNav: ITreeNav = {
  navigate: (
    currentId: string,
    key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
    ctx: ITreeNavCtx,
  ): string | null => mindNavigate(currentId, key, ctx),
  focusAfterDelete: mindFocusAfterDeleteAdapted,
};
const verticalNav: ITreeNav = {
  navigate: (
    currentId: string,
    key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
    ctx: ITreeNavCtx,
  ): string | null => mindNavigateVertical(currentId, key, ctx),
  focusAfterDelete: mindFocusAfterDeleteAdapted,
};
const mindStyle: ITreeStyle = {
  presentation(node: { text: string; lineColor?: string }, depth: number): ITreeNodePresentation {
    return mindPresentation(node, depth);
  },
};
const mindDrop = {
  buildAreas: (model: ITreeDropModelHost, vm: ITreeDropVmHost, excludeId: string) =>
    buildTreeDropAreas(model, vm, excludeId, nodeDirection),
  hitTest: (vm: ITreeDropVmHost, areas: unknown, world: { x: number; y: number }) =>
    hitTreeDropAreas(vm, areas as Parameters<typeof hitTreeDropAreas>[1], world),
};

export const mindKind: ITreeKind = {
  type: 'MIND_MAP',
  defaultOrientation: 'horizontal',
  orientations: ['horizontal', 'vertical'],
  supportsSides: true,
  supportsLineColor: true,
  connectorLineWidth: 4,
  connectorFallback: MIND_COLORS.lineFallback,
  style: mindStyle,
  defaultRootText: MIND_ROOT_LABEL,
  defaultChildText: (n: number) => `子节点 ${n + 1}`,
  layout: (o: TreeOrientation): ITreeLayout =>
    o === 'vertical' ? verticalLayout : horizontalLayout,
  connector: (o: TreeOrientation): ITreeConnector =>
    o === 'vertical' ? verticalConnector : horizontalConnector,
  nav: (o: TreeOrientation): ITreeNav => (o === 'vertical' ? verticalNav : horizontalNav),
  drop: () => mindDrop,
};

/** 排列方向选项（specs §10.2：只给 ActionBar——排列是图属性不进工具菜单） */
export const TREE_ORIENTATION_OPTIONS = [
  { id: 'horizontal', label: '左右', icon: 'mindmap' },
  { id: 'vertical', label: '上下', icon: 'orgchart' },
] as const;
