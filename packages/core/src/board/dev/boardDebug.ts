/**
 * DEV 调试入口的快照适配器（docs/01-architecture/overview.md）——debugSnapshot.ts
 * 保持纯聚合（不 import 具体服务），本文件做「服务实例 → 结构化窄类型」的
 * 适配。消费方是 boardDevTools（@spinth/core/dev，挂 window.__spinthDebug.__debug，
 * 生产构建不进产物）；E2E 探针引用是形状硬断言，逐字段语义不变。
 * `sdk.services` 为 null（未初始化或已释放）时各字段回落零值，快照键集不变。
 */
import { buildDebugSnapshot } from './debugSnapshot';
import { BoardApplication } from '../../platform/viewport/boardApplication';
import { SHAPE_TYPE_OPTIONS } from '../../widgets/shape/shapeService';
import type { IBaseWidgetVm } from '../../types';
import type { BoardSDK } from '../boardSdk';

export function buildBoardDebugSnapshot(sdk: BoardSDK) {
  const services = sdk.services;
  const vmMapping =
    (services?.vmEngine as unknown as { vmMapping?: Map<string, IBaseWidgetVm> } | undefined)
      ?.vmMapping ?? new Map();
  return buildDebugSnapshot({
    engine:
      (services?.engine as unknown as { modelMapping?: Map<string, unknown> } | undefined) ?? null,
    vmMapping,
    selector:
      (services?.selector as unknown as
        | {
            __selectionFrame?: { x: number; y: number; width: number; height: number } | null;
            selected$: { value: string[] };
          }
        | undefined) ?? null,
    hover: services?.hover ?? null,
    editingService: services?.editingService ?? null,
    rectEditor:
      (services?.rectEditor as unknown as
        | {
            __editorFrame?: { x: number; y: number; width: number; height: number } | null;
            __rotateHandle?: { x: number; y: number; visible: boolean } | null;
            __sizeBadge?: { text: string; x: number; y: number } | null;
            __angleBadge?: { text: string; x: number; y: number } | null;
          }
        | undefined) ?? null,
    widgetChildrenCount: services?.viewport
      ? (services.viewport as unknown as { widgetLayer: { children: unknown[] } }).widgetLayer
          .children.length
      : 0,
    renderCount: BoardApplication.renderCount,
    textRender:
      (services?.textRender as unknown as
        { stats: { registered: number; snapshot: number; text: number } } | undefined) ?? null,
    culling: services?.culling ?? null,
    shapeService: services?.shapeService ?? null,
    defaultToolOptions: { ...sdk.defaultToolOptions$.value },
    eraserService: services?.eraserService ?? null,
    lineService:
      (services?.lineService as unknown as
        Pick<import('../../widgets/line/lineService').LineService, 'getDebugState'> | undefined) ??
      null,
    refLine: services?.refLine ?? null,
    shapeTypeOptionIds: SHAPE_TYPE_OPTIONS.map((o) => o.id),
    treeService: services?.treeService ?? null,
    awareness: services?.awareness ?? null,
    imageTextures: services?.imageTextures ?? null,
    assetStore: services?.assetStore ?? null,
  });
}
