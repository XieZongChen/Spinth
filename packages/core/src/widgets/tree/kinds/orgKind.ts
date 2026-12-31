/**
 * org kind 配置（docs/04-widgets-and-diagrams/tree-diagrams.md）：
 * 上→下层级布局 + 正交总线 + 父/子/兄弟导航 + 三带落点 + 卡片样式。
 * 只 import 纯策略模块（layout/connector/nav/drop/style），不 import Model/Vm/Service。
 */
import type {
  ITreeConnector,
  ITreeDrop,
  ITreeKind,
  ITreeLayout,
  ITreeNav,
  ITreeNavCtx,
} from '../treeRegistry';
import { layoutOrgTree } from '../layout/orgLayout';
import { ORG_LINE, orgConnectorPath } from '../connector/orgConnector';
import { orgNavigate, orgFocusAfterDelete } from '../nav/orgNav';
import { buildOrgDropAreas, orgHitTreeDropAreas } from '../drop/orgDrop';
import { ORG_ROOT_TEXT, orgPresentation } from './org/style';

const orgLayout: ITreeLayout = {
  layout: (root) => layoutOrgTree(root),
};
const orgConnector: ITreeConnector = {
  path: (edge) => orgConnectorPath(edge),
};
const orgNav: ITreeNav = {
  navigate: (currentId, key, ctx: ITreeNavCtx) => orgNavigate(currentId, key, ctx),
  focusAfterDelete: (nodeId, ctx) => orgFocusAfterDelete(nodeId, ctx),
};
const orgDrop: ITreeDrop = {
  buildAreas: (model, vm, excludeId) => buildOrgDropAreas(model, vm, excludeId),
  hitTest: (vm, areas, world) =>
    orgHitTreeDropAreas(vm, areas as Parameters<typeof orgHitTreeDropAreas>[1], world),
};

export const orgKind: ITreeKind = {
  type: 'ORG_CHART',
  defaultOrientation: 'top-down',
  orientations: ['top-down'],
  supportsSides: false,
  supportsLineColor: false,
  connectorLineWidth: 2,
  connectorFallback: ORG_LINE,
  style: { presentation: orgPresentation },
  defaultRootText: ORG_ROOT_TEXT,
  defaultChildText: (n: number) => `成员 ${n + 1}`,
  layout: () => orgLayout,
  connector: () => orgConnector,
  nav: () => orgNav,
  drop: () => orgDrop,
};

export { ORG_LINE, ORG_ROOT_TEXT };
