import type {
  IMermaidExportOptions,
  IMermaidExportResult,
  IMermaidImportOptions,
  IMermaidImportResult,
  IMermaidPreviewResult,
  IWidgetData,
} from '../../types';
import { MermaidError } from '../../mermaid/mermaidError';
import type { IBoardMermaidHost } from './boardHost';

function collectWidgets(host: IBoardMermaidHost, ids?: readonly string[]): IWidgetData[] {
  const engine = host.engine;
  if (!engine) return [];
  if (ids && ids.length > 0) {
    const out: IWidgetData[] = [];
    for (const id of ids) {
      const m = engine.getModelById(id);
      if (m) out.push(m.toJSON());
    }
    return out;
  }

  const out: IWidgetData[] = [];
  const seen = new Set<string>();
  const vms = host.vmEngine?.getAllVms() ?? [];
  for (const vm of vms) {
    const m = engine.getModelById(vm.id);
    if (m && !seen.has(vm.id)) {
      seen.add(vm.id);
      out.push(m.toJSON());
    }
  }
  if (out.length === 0 && engine.yWidgets) {
    for (const raw of engine.yWidgets.toArray() as Array<{ get?: (k: string) => unknown }>) {
      const id = typeof raw?.get === 'function' ? (raw.get('id') as string | undefined) : undefined;
      if (!id || seen.has(id)) continue;
      const m = engine.getModelById(id);
      if (m) {
        seen.add(id);
        out.push(m.toJSON());
      }
    }
  }
  return out;
}

/** 计算导入落点：空画布落于世界原点附近；非空画布放已有元素右侧留白区避免覆盖 */
function computeImportOffset(host: IBoardMermaidHost): { x: number; y: number; wasEmpty: boolean } {
  const existing = collectWidgets(host);
  if (existing.length === 0) {
    return { x: 80, y: 80, wasEmpty: true };
  }
  let maxX = -Infinity;
  let minY = Infinity;
  for (const w of existing) {
    const x = typeof w.x === 'number' ? w.x : 0;
    const y = typeof w.y === 'number' ? w.y : 0;
    const width = typeof w.width === 'number' ? w.width : 0;
    maxX = Math.max(maxX, x + width);
    minY = Math.min(minY, y);
  }
  if (!Number.isFinite(maxX) || !Number.isFinite(minY)) {
    return { x: 80, y: 80, wasEmpty: false };
  }
  return { x: Math.round(maxX + 120), y: Math.round(minY), wasEmpty: false };
}

/** 实时解析摘要（只读，供导入弹窗防抖预览，懒加载 mermaid/ 模块） */
export async function previewMermaid(source: string): Promise<IMermaidPreviewResult> {
  const mod = await import('../../mermaid');
  return mod.previewMermaid(source);
}

/** 导入 Mermaid 到当前画布：校验只读 → 懒加载解析/布局/样式优化 → 单事务写 Yjs → 选区聚焦 */
export async function importMermaid(
  host: IBoardMermaidHost,
  source: string,
  options: IMermaidImportOptions = {},
): Promise<IMermaidImportResult> {
  if (!host.engine) {
    throw new MermaidError('MERMAID_NOT_READY', '画布未初始化或已释放');
  }
  if (host.viewport && !host.viewport.editable$.value) {
    throw new MermaidError('MERMAID_READONLY', '当前处于只读模式，无法导入 Mermaid');
  }

  host.duplicate?.reset();
  host.editingService?.exitActive();
  host.history?.stopCapturing();

  const mod = await import('../../mermaid');

  // await 后再次检查状态，防止异步期间切只读或销毁
  if (!host.engine) {
    throw new MermaidError('MERMAID_NOT_READY', '画布未初始化或已释放');
  }
  if (host.viewport && !host.viewport.editable$.value) {
    throw new MermaidError('MERMAID_READONLY', '当前处于只读模式，无法导入 Mermaid');
  }

  const { x, y, wasEmpty } = computeImportOffset(host);
  const built = mod.buildMermaidImportWidgets(
    source,
    () => host.engine!.genInitialOrder(),
    { x, y },
    options,
  );

  const lineIds: string[] = [];
  host.engine.transact(() => {
    for (const data of built.widgets) {
      host.engine!.add(data);
      if (data.type === 'LINE') lineIds.push(data.id);
    }
  }, null);

  // 等 VmEngine 微任务合批刷新全部宿主 VM 的真实几何后再统一重路由连线，
  // 确保同边多线按真实对端坐标排序无交叉，且与导入落在同一步撤销捕获窗内。
  queueMicrotask(() => {
    if (lineIds.length > 0 && host.engine && host.lineService) {
      host.engine.transact(() => {
        for (const id of lineIds) {
          host.lineService?.refreshLine(id);
        }
      }, null);
    }
    host.history?.stopCapturing();
  });

  const createdIds = built.widgets.map((w) => w.id);
  if (options.focusAfterImport !== false && createdIds.length > 0) {
    host.selector?.setSelected(createdIds);
    const focusViewport = (): void => {
      if (wasEmpty) {
        host.viewport?.zoomToFit();
      } else {
        host.viewport?.panToWorld(
          built.bounds.x + built.bounds.width / 2,
          built.bounds.y + built.bounds.height / 2,
        );
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      // 等 VmEngine 微任务合批完成并刷新新图元边界后再居中适应视口
      requestAnimationFrame(() => requestAnimationFrame(focusViewport));
    } else {
      focusViewport();
    }
  }

  return {
    diagramType: built.diagramType,
    createdIds,
    nodeCount: built.nodeCount,
    edgeCount: built.edgeCount,
    warnings: built.warnings,
  };
}

/** 导出当前选区或整个画布为 Mermaid 文本（纯读，只读模式下允许） */
export async function exportMermaid(
  host: IBoardMermaidHost,
  options: IMermaidExportOptions = {},
): Promise<IMermaidExportResult> {
  if (!host.engine) {
    throw new MermaidError('MERMAID_NOT_READY', '画布未初始化或已释放');
  }

  const scope = options.scope ?? 'auto';
  const selectedIds = host.selector?.selected$.value ?? [];
  const targetIds =
    scope === 'selection' || (scope === 'auto' && selectedIds.length > 0) ? selectedIds : undefined;

  const widgets = collectWidgets(host, targetIds);
  const mod = await import('../../mermaid');
  return mod.exportMermaidFromWidgets(widgets, options);
}
