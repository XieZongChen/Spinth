import type { IDataEngineService, IMinimapItem, IVmEngineService } from '../../types';

const NEUTRAL = '#94a3b8';

function colorOf(type: string, data: Record<string, unknown>): string {
  // 空心形状在缩略图上不写主色，避免被误读成实心块
  if (type === 'SHAPE' && typeof data.fill === 'string' && data.fill === 'none') return NEUTRAL;
  if (typeof data.color === 'string' && data.color.startsWith('#')) return data.color;
  return NEUTRAL;
}

/** 小地图快照：仅原始几何与主色，零 Yjs 写、不泄漏 VM/Model。 */
export function collectMinimapItems(
  vmEngine: Pick<IVmEngineService, 'getAllVms'> | null,
  engine: Pick<IDataEngineService, 'getModelById'> | null,
): readonly IMinimapItem[] {
  const out: IMinimapItem[] = [];
  for (const vm of vmEngine?.getAllVms() ?? []) {
    const b = vm.getBounds();
    const data = (engine?.getModelById(vm.id)?.toJSON() ?? {}) as Record<string, unknown>;
    out.push({ x: b.x, y: b.y, width: b.width, height: b.height, color: colorOf(vm.type, data) });
  }
  return out;
}
