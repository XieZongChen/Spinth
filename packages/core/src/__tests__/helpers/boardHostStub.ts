import type { IBoardCommandHost, IBoardServices, IBoardStyleHost } from '../../board/api/boardHost';
import type { IRect } from '../../common/geometry';

/** 轻量命令宿主桩：只覆盖用到的服务字段，不完整性由函数签名显式声明 */
export function createBoardCommandHost(
  services: Record<string, unknown> | null,
  getSelectionBounds: () => IRect | null = () => null,
): IBoardCommandHost {
  return {
    services: services as unknown as IBoardServices | null,
    getSelectionBounds,
  };
}

const noop = (): void => {};

/** ActionBar 样式写入宿主桩：未覆盖的协作者给出无副作用默认实现 */
export function createBoardStyleHost(overrides: Record<string, unknown> = {}): IBoardStyleHost {
  const host: Record<string, unknown> = {
    selector: { selected$: { value: [] } },
    viewport: { editable$: { value: true } },
    engine: { transact: (fn: () => void) => fn(), getModelById: () => undefined },
    history: { stopCapturing: noop },
    duplicate: { reset: noop },
    lineService: { rerouteLine: noop, enterEndLabelEdit: noop },
    sequence: { onHeadChanged: noop, addParallelLifeline: noop, createReturnMessage: noop },
    textService: { reflowHeight: noop },
    treeService: {
      setCollapsedFocused: noop,
      setOrientation: noop,
      applyFocusedNodeLineColor: () => false,
    },
    frame: {
      detachSelection: noop,
      appendParallelLane: noop,
      equalizeLanes: noop,
      setLaneCount: noop,
    },
    compartment: { applyStyle: () => false },
    ...overrides,
  };
  return host as unknown as IBoardStyleHost;
}
