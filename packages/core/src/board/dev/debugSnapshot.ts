import type { IRect } from '../../common/geometry';
import {
  collectWidgetDebugProbes,
  serializeVmPositionDebug,
  serializeVmStateDebug,
  type IDebugVmLike,
} from './widgetDebugProbes';

/**
 * dev/E2E 探针快照纯聚合：消费方是 boardDebug.ts 适配器（DEV 调试入口
 * window.__spinthDebug.__debug，docs/01-architecture/overview.md）。字段契约与
 * E2E 消费面零改动；本文件不 import 具体服务，依赖经 IDebugSnapshotDeps 注入。
 */

export interface IDebugSnapshotDeps {
  engine: { modelMapping?: Map<string, unknown> } | null;
  vmMapping: Map<string, IDebugVmLike>;
  selector: { __selectionFrame?: IRect | null; selected$: { value: string[] } } | null;
  /** 悬停轮廓探针（E2E 精确断言当前 hover id；未构造为 null） */
  hover: { hoveredId: string | null } | null;
  /** 当前文本编辑会话 id（E2E 断言未误进内联编辑） */
  editingService: { editingWidgetId: string | null } | null;
  rectEditor: {
    __editorFrame?: IRect | null;
    __rotateHandle?: { x: number; y: number; visible: boolean } | null;
    __sizeBadge?: { text: string; x: number; y: number } | null;
    __angleBadge?: { text: string; x: number; y: number } | null;
  } | null;
  widgetChildrenCount: number;
  renderCount: number;
  textRender: { stats: { registered: number; snapshot: number; text: number } } | null;
  culling: { culledCount: number } | null;
  shapeService: { defaultShapeType: string } | null;
  defaultToolOptions: Record<string, Record<string, string>>;
  eraserService: { currentRadiusPx: number } | null;
  lineService: Pick<import('../../widgets/line/lineService').LineService, 'getDebugState'> | null;
  refLine: {
    __spacingGaps: Array<{ axis: string; from: number; to: number; cross: number; value: number }>;
    __matchedSegments: {
      v: Array<{ pos: number; start: number; end: number }>;
      h: Array<{ pos: number; start: number; end: number }>;
    };
  } | null;
  shapeTypeOptionIds: string[];
  treeService: {
    nodesDebug: Array<{
      id: string;
      text: string;
      worldRect: IRect;
      collapsed: boolean;
      visible: boolean;
      hiddenCount: number;
    }>;
    dropPreviewDebug: IRect | null;
    getFocusedState(): {
      nodeId: string;
      isRoot: boolean;
      worldRect: IRect;
      kind: 'MIND_MAP' | 'ORG_CHART';
      orientation: string;
    } | null;
  } | null;
  awareness: {
    peers$: {
      value: Map<
        number,
        {
          userId: string;
          userName: string;
          userColor: string;
          cursorPos: { x: number; y: number } | null;
          selectedWidgetIds: string[];
        }
      >;
    };
  } | null;
  /** 图片纹理缓存探针（E2E 断言同图一份纹理/refs 计数；entries 含保活空闲条目）；null = 未建 */
  imageTextures: {
    debug(): {
      entries: Array<{ key: string; refs: number; uid: number; idle: boolean }>;
      pending: number;
      keepAlive: { count: number; bytes: number };
    };
  } | null;
  /** 资产 objectURL 租约快照（id → refs；E2E 断言切 src/删图计数归位） */
  assetStore: { debugLeases(): Record<string, number> } | null;
}

export function buildDebugSnapshot(d: IDebugSnapshotDeps) {
  const line = d.lineService?.getDebugState();
  const selectedIds = d.selector?.selected$.value ?? [];
  const widgetProbes = collectWidgetDebugProbes(d.vmMapping, selectedIds);
  const vms = Array.from(d.vmMapping.values());
  const focused = d.treeService?.getFocusedState() ?? null;

  return {
    modelCount: d.engine?.modelMapping?.size ?? 0,
    vmCount: d.vmMapping.size,
    widgetChildren: d.widgetChildrenCount,
    renderCount: d.renderCount,
    canvasCount: typeof document !== 'undefined' ? document.querySelectorAll('canvas').length : 0,
    selectionFrame: d.selector?.__selectionFrame ?? null,
    hoveredId: d.hover?.hoveredId ?? null,
    editingWidgetId: d.editingService?.editingWidgetId ?? null,
    editorFrame: d.rectEditor?.__editorFrame ?? null,
    rotateHandle: d.rectEditor?.__rotateHandle ?? null,
    sizeBadge: d.rectEditor?.__sizeBadge ?? null,
    angleBadge: d.rectEditor?.__angleBadge ?? null,
    textRender: d.textRender?.stats ?? { registered: 0, snapshot: 0, text: 0 },
    culledCount: d.culling?.culledCount ?? 0,
    selectedIds: [...selectedIds],
    defaultShapeType: d.shapeService?.defaultShapeType ?? 'round-rect',
    defaultToolOptions: { ...d.defaultToolOptions },
    eraserRadius: d.eraserService?.currentRadiusPx ?? 10,
    lineAnchors: line?.anchors ?? null,
    spacingGaps: d.refLine?.__spacingGaps ?? [],
    refLineSegments: d.refLine?.__matchedSegments ?? { v: [], h: [] },
    shapeTypeOptions: d.shapeTypeOptionIds,
    lineAnchorActive: line?.anchorActive ?? null,
    linePreview: line?.previewFollow ?? null,
    lineGhost: line?.ghostVisible ?? false,
    lineGhostMode: line?.ghostMode ?? null,
    lineGhostBounds: line?.ghostBounds ?? 'none',
    lineSegments: line?.segments ?? null,
    lineSegmentActive: line?.segmentActive ?? null,
    lineEndpointActive: line?.endpointActive ?? null,
    /** 最近一次 ELBOWED 重路由的第三方避障集合（docs/04-widgets-and-diagrams/flowchart.md；
     *  E2E 断言避障生效；null = 未触发重路由）。本键名 lastRouteObstacles 是
     *  E2E 探针路径——只允许存在于本 dev 入口（生产侧走中性 routeObstaclesProbe，
     *  check-debug-bundle 扫描本字面量在产物中为零） */
    lastRouteObstacles: line?.obstacles ?? null,
    lineKnockout: line?.knockout ?? null,
    lineEndLabels: widgetProbes.lineEndLabels,
    compartmentLayout: widgetProbes.compartmentLayout,
    mindNodes: d.treeService?.nodesDebug ?? [],
    dropPreview: d.treeService?.dropPreviewDebug ?? null,
    textSpans: widgetProbes.textSpans,
    mindFocus: focused
      ? {
          nodeId: focused.nodeId,
          isRoot: focused.isRoot,
          worldRect: focused.worldRect,
          kind: focused.kind,
          orientation: focused.orientation,
        }
      : null,
    peers: d.awareness
      ? [...d.awareness.peers$.value.entries()].map(([clientId, st]) => ({
          clientId,
          userId: st.userId,
          userName: st.userName,
          color: st.userColor,
          pos: st.cursorPos ? { ...st.cursorPos } : null,
          selected: st.selectedWidgetIds.length,
          selectedIds: [...st.selectedWidgetIds],
        }))
      : [],
    vmPositions: vms.map(serializeVmPositionDebug),
    vmStates: vms.map(serializeVmStateDebug),
    /** 纹理缓存探针：entries[].key=assetId（refs>0 在租 / idle=true 保活空闲）；
     *  keepAlive = 空闲池条目数与估算字节（E2E 验双上限） */
    imageTextures: d.imageTextures?.debug() ?? {
      entries: [],
      pending: 0,
      keepAlive: { count: 0, bytes: 0 },
    },
    /** 资产 URL 租约（id → 计数；非资产图为空对象） */
    assetLeases: d.assetStore?.debugLeases() ?? {},
  };
}
