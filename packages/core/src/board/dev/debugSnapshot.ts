import type { IRect } from '../../common/geometry';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';

/**
 * dev/E2E 探针快照纯聚合：消费方是 boardDebug.ts 适配器（DEV 调试入口
 * window.__spinthDebug.__debug，docs/01-architecture/overview.md）。字段契约与
 * E2E 消费面零改动；本文件不 import 具体服务，依赖经 IDebugSnapshotDeps 注入。
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- 探针跨服务读内部映射与
 * vm.state（dev 专用面，不在公共契约上） */
type AnyVm = {
  id: string;
  type: string;
  root: { zOrder?: string };
  state: any;
  /** LINE 两端标签锚点探针（E2E 双击定位） */
  endLabelAnchorsDebug?: {
    start: { x: number; y: number } | null;
    end: { x: number; y: number } | null;
  } | null;
  /** COMPARTMENT 布局探针（E2E 定位标题/栏中心） */
  layoutDebug?: {
    headerRect: IRect;
    headerTextRect: IRect;
    stereotypeRect: IRect | null;
    sectionRects: IRect[];
    dividerYs: number[];
    contentHeight: number;
  } | null;
};

export interface IDebugSnapshotDeps {
  engine: { modelMapping?: Map<string, unknown> } | null;
  vmMapping: Map<string, AnyVm>;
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
  lineService: Record<string, unknown> | null;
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
    selectedIds: [...(d.selector?.selected$.value ?? [])],
    defaultShapeType: d.shapeService?.defaultShapeType ?? 'rect',
    defaultToolOptions: { ...d.defaultToolOptions },
    eraserRadius: d.eraserService?.currentRadiusPx ?? 10,
    lineAnchors: d.lineService?.anchorHoverDebug ?? null,
    spacingGaps: d.refLine?.__spacingGaps ?? [],
    refLineSegments: d.refLine?.__matchedSegments ?? { v: [], h: [] },
    shapeTypeOptions: d.shapeTypeOptionIds,
    lineAnchorActive: d.lineService?.anchorActiveDebug ?? null,
    linePreview: d.lineService?.previewFollowDebug ?? null,
    lineGhost: d.lineService?.ghostPreviewDebug ?? false,
    lineGhostMode: d.lineService?.ghostModeDebug ?? null,
    lineGhostBounds: d.lineService?.ghostBoundsDebug ?? 'none',
    lineSegments: d.lineService?.lineSegmentsDebug ?? null,
    lineSegmentActive: d.lineService?.lineSegmentActiveDebug ?? null,
    lineEndpointActive: d.lineService?.lineEndpointActiveDebug ?? null,
    /** 最近一次 ELBOWED 重路由的第三方避障集合（docs/04-widgets-and-diagrams/flowchart.md；
     *  E2E 断言避障生效；null = 未触发重路由）。本键名 lastRouteObstacles 是
     *  E2E 探针路径——只允许存在于本 dev 入口（生产侧走中性 routeObstaclesProbe，
     *  check-debug-bundle 扫描本字面量在产物中为零） */
    lastRouteObstacles: d.lineService?.routeObstaclesProbe ?? null,
    lineKnockout: d.lineService?.lineKnockoutDebug ?? null,
    /** LINE 两端标签锚点（世界坐标；优先选中线，否则首条线）——E2E 双击标签 */
    lineEndLabels: (() => {
      const selectedId = d.selector?.selected$.value.find(
        (sid) => d.vmMapping.get(sid)?.type === 'LINE',
      );
      const vm = selectedId
        ? d.vmMapping.get(selectedId)
        : [...d.vmMapping.values()].find((v) => v.type === 'LINE');
      return vm?.endLabelAnchorsDebug ?? null;
    })(),
    compartmentLayout: (() => {
      const selectedId = d.selector?.selected$.value.find(
        (sid) => d.vmMapping.get(sid)?.type === 'COMPARTMENT',
      );
      const vm = selectedId
        ? d.vmMapping.get(selectedId)
        : [...d.vmMapping.values()].find((v) => v.type === 'COMPARTMENT');
      return vm?.layoutDebug ?? null;
    })(),
    mindNodes: d.treeService?.nodesDebug ?? [],
    dropPreview: d.treeService?.dropPreviewDebug ?? null,
    /** marks 渲染探针（docs/03-render-and-interaction/text-and-editing.md 刀 3）：首个 TEXT/STICKY 的渲染 span 清单
     *  （E2E 断言 bold/color 落位——与渲染同源 htmlToDoc） */
    textSpans: (() => {
      const tv = Array.from(d.vmMapping.values()).find(
        (v) => v.type === 'TEXT' || v.type === 'STICKY',
      );
      const text = tv ? String((tv.state as unknown as { text?: string }).text ?? '') : '';
      return htmlToDoc(text).flatMap((p: { spans: unknown }) => p.spans);
    })(),
    mindFocus: d.treeService?.getFocusedState()
      ? (() => {
          const st = d.treeService!.getFocusedState()!;
          return {
            nodeId: st.nodeId,
            isRoot: st.isRoot,
            worldRect: st.worldRect,
            kind: st.kind,
            orientation: st.orientation,
          };
        })()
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
    vmPositions: Array.from(d.vmMapping.values()).map((vm) => ({
      id: vm.id,
      // 数据左上（pivot 式后 root.x/y 是视觉中心——E2E 消费方均为「左上」语义）
      x: vm.state.x,
      y: vm.state.y,
      zOrder: vm.root.zOrder,
    })),
    vmStates: Array.from(d.vmMapping.values()).map((vm) => ({
      ...(JSON.parse(JSON.stringify(vm.state)) as Record<string, unknown>),
      // 真渲染探针（P0 修复配套）：IMAGE 的 sprite 已建（占位=false）
      hasSprite: (vm as unknown as { hasSprite?: boolean }).hasSprite ?? null,
      // 首帧底板探针（STICKY/SHAPE/SYMBOL/FRAME/LIFELINE）：编辑态提前进入时
      // 底板是否已完成绘制（E2E 断言“新建只显示蓝框”回归）
      bgRendered: (vm as unknown as { bgRendered?: boolean }).bgRendered ?? null,
      // 加载会话探针（docs/02-data-and-storage/assets.md）：IMAGE 的 src/状态/重试次数/纹理标识
      imageLoad: (vm as unknown as { loadDebug?: unknown }).loadDebug ?? null,
    })),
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
