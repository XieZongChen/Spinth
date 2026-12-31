import type { ISnapService } from '../../types';
import type { ISelectorCore, ISelectorDeps } from '../../platform/selector/selectorService';
import type { IRectEditorCore, IRectEditorDeps } from '../../platform/rectEditor/rectEditorService';

/** 无吸附副作用的参考线空桩（纯选择/缩放测试复用） */
export function createNoopSnapService(): ISnapService {
  return {
    snapForDrag: (_r, dx, dy) => ({ dx, dy, matchedV: [], matchedH: [] }),
    snapForResize: (rect) => ({ rect, matchedV: [], matchedH: [] }),
    hideMatches: () => {},
  };
}

/** 构造 SelectorService 核心依赖（测试按需覆写） */
export function createSelectorCore(core: ISelectorCore): ISelectorCore {
  return core;
}

/** 构造 SelectorService 协作者依赖（默认注入无副作用参考线空桩） */
export function createSelectorDeps(overrides: Partial<ISelectorDeps> = {}): ISelectorDeps {
  return {
    refLine: createNoopSnapService(),
    ...overrides,
  };
}

/** 构造 RectEditorService 核心依赖（测试按需覆写） */
export function createRectEditorCore(core: IRectEditorCore): IRectEditorCore {
  return core;
}

/** 构造 RectEditorService 协作者依赖（默认注入无副作用参考线空桩） */
export function createRectEditorDeps(overrides: Partial<IRectEditorDeps> = {}): IRectEditorDeps {
  return {
    refLine: createNoopSnapService(),
    ...overrides,
  };
}
