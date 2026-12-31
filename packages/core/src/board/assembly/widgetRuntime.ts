/**
 * 控件三件套运行时注册表（docs/01-architecture/overview.md）——类型化工厂单源：
 * type → { createModel, createVm }。加控件 = WIDGET_REGISTRY（schema 域）+ 本表各加一项，
 * 引擎与装配循环零改动。
 *
 * **本文件是组合根专属**（import 具体 Model/Vm 实现）：types/ 层不反向依赖 widgets。
 * 依赖经类型化上下文 IWidgetVmContext 显式构造注入，漏传编译期报错。
 * **Service 不在此注册**：各控件 Service 构造签名异构、初始化时序敏感，由组合根显式按序装配
 * （docs/04-widgets-and-diagrams/widget-system.md）。
 */
import type { DataProcessor } from '../../base/dataProcessor';
import type { IModelFactory } from '../../platform/dataEngine/dataEngineService';
import type { ITextRenderService } from '../../platform/textEngine/docDisplay';
import type {
  IActionBarItem,
  IAxisAnchor,
  IBaseModel,
  IBaseWidgetVm,
  IFrameLookup,
  IImageTexturePort,
  ISequenceLookup,
  IVmFactory,
  IWidgetData,
} from '../../types';
import { WIDGET_REGISTRY } from '../../types/widget';
import { ShapeModel } from '../../widgets/shape/shapeModel';
import { ShapeVm } from '../../widgets/shape/shapeVm';
import { shapeActionBarItems } from '../../widgets/shape/shapeActionBar';
import { TextModel } from '../../widgets/text/textModel';
import { TextVm } from '../../widgets/text/textVm';
import { textActionBarItems } from '../../widgets/text/textActionBar';
import { LineModel } from '../../widgets/line/lineModel';
import { LineVm } from '../../widgets/line/lineVm';
import { lineActionBarItems } from '../../widgets/line/lineActionBar';
import { axisMessageKind } from '../../widgets/line/anchor/lineAxisMessage';
import { PenModel } from '../../widgets/pen/penModel';
import { PenVm } from '../../widgets/pen/penVm';
import { penActionBarItems } from '../../widgets/pen/penActionBar';
import { StickyModel } from '../../widgets/sticky/stickyModel';
import { StickyVm } from '../../widgets/sticky/stickyVm';
import { stickyActionBarItems } from '../../widgets/sticky/stickyActionBar';
import { ImageModel } from '../../widgets/image/imageModel';
import { ImageVm } from '../../widgets/image/imageVm';
import { SymbolModel } from '../../widgets/symbol/symbolModel';
import { SymbolVm } from '../../widgets/symbol/symbolVm';
import { symbolActionBarItems } from '../../widgets/symbol/symbolActionBar';
import { FrameModel } from '../../widgets/frame/frameModel';
import { FrameVm } from '../../widgets/frame/frameVm';
import { frameActionBarItems } from '../../widgets/frame/frameActionBar';
import { LifelineModel } from '../../widgets/sequence/lifelineModel';
import { LifelineVm } from '../../widgets/sequence/lifelineVm';
import { lifelineActionBarItems } from '../../widgets/sequence/lifelineActionBar';
import { ActivationModel } from '../../widgets/sequence/activationModel';
import { ActivationVm } from '../../widgets/sequence/activationVm';
import { CompartmentModel } from '../../widgets/compartment/compartmentModel';
import { CompartmentVm } from '../../widgets/compartment/compartmentVm';
import { compartmentActionBarItems } from '../../widgets/compartment/compartmentActionBar';
import { MindMapModel, OrgChartModel } from '../../widgets/tree/model/treeMapModel';
import { MindMapVm, OrgChartVm } from '../../widgets/tree/vm/treeMapVm';
import { treeActionBarItems, type ITreeActionBarReader } from '../../widgets/tree/treeActionBar';

/** Vm 构造期可用依赖全集（签名即依赖，漏传编译期报错） */
export interface IWidgetVmContext {
  readonly textRender: ITextRenderService | null;
  readonly imageTextures: IImageTexturePort;
  readonly vpScale: () => number;
  readonly sequence: ISequenceLookup;
}

/** 显式晚绑定时序图查询门面：未绑定前返回空轴/空数组，SequenceService 构造后单次 bind */
export interface IDeferredSequenceLookup extends ISequenceLookup {
  bind(target: ISequenceLookup): void;
}

export function createDeferredSequenceLookup(): IDeferredSequenceLookup {
  let target: ISequenceLookup | null = null;
  return {
    bind(next: ISequenceLookup): void {
      target = next;
    },
    axisOf: (id) => target?.axisOf(id) ?? null,
    barsOf: (id) => target?.barsOf(id) ?? [],
  };
}

/** 显式晚绑定容器归属查询门面：未绑定前为安全空实现，FrameService / 级联复合就绪后显式 bind */
export interface IDeferredFrameLookup extends IFrameLookup {
  bind(target: IFrameLookup): void;
}

export function createDeferredFrameLookup(): IDeferredFrameLookup {
  let target: IFrameLookup | null = null;
  return {
    bind(next: IFrameLookup): void {
      target = next;
    },
    isFrame: (id) => target?.isFrame(id) ?? false,
    childIds: (frameId) => target?.childIds(frameId) ?? [],
    expandForCascade: (ids) => target?.expandForCascade(ids) ?? ids,
    reconcileParents: (ids, rectOf) => target?.reconcileParents(ids, rectOf),
    adoptByLanding: (ids) => target?.adoptByLanding(ids),
    computeLayerClamps: (post) => target?.computeLayerClamps(post) ?? [],
    createMarqueeFrameFilter: (groups) => target?.createMarqueeFrameFilter(groups) ?? null,
  };
}

/** 单选 ActionBar 构建器的窄只读上下文（不反向依赖 boardHost.ts） */
export interface IWidgetActionBarContext {
  readonly axisOf: (id: string) => IAxisAnchor | null;
  readonly tree: ITreeActionBarReader | null | undefined;
}

export interface IWidgetRuntimeEntry {
  readonly createModel: (processor: DataProcessor) => IBaseModel<IWidgetData>;
  readonly createVm: (ctx: IWidgetVmContext) => IBaseWidgetVm;
  readonly buildActionBar: (
    data: Record<string, unknown>,
    ctx: IWidgetActionBarContext,
  ) => IActionBarItem[];
}

/** 13 组工件的公共装配：Model 统一吃 DataProcessor，Vm 经类型化上下文构造注入，单选属性栏随纵向项注册 */
function widgetEntry(
  ModelCtor: new (processor: DataProcessor) => IBaseModel<IWidgetData>,
  createVm: (ctx: IWidgetVmContext) => IBaseWidgetVm,
  buildActionBar: (data: Record<string, unknown>, ctx: IWidgetActionBarContext) => IActionBarItem[],
): IWidgetRuntimeEntry {
  return {
    createModel: (processor) => new ModelCtor(processor),
    createVm,
    buildActionBar,
  };
}

export const WIDGET_RUNTIME = {
  SHAPE: widgetEntry(
    ShapeModel,
    (ctx) => new ShapeVm(ctx.textRender),
    (data) => shapeActionBarItems(data),
  ),
  TEXT: widgetEntry(
    TextModel,
    (ctx) => new TextVm(ctx.textRender),
    (data) => textActionBarItems(data),
  ),
  LINE: widgetEntry(
    LineModel,
    // 轴消息判定要查轴（docs/04-widgets-and-diagrams/sequence-diagram.md）：经晚绑定查询门面求值
    (ctx) => new LineVm({ axisOf: (id) => ctx.sequence.axisOf(id) }),
    (data, ctx) => {
      // 水平消息判定用轴查询现算：只有「两端锚在两个不同轴宿主、非 pinned 的直线」才出「生成返回消息」
      const axisMessage = axisMessageKind(
        {
          lineType: String(data.lineType ?? 'STRAIGHT'),
          pinned: data.pinned === true,
          startNodeId: typeof data.startNodeId === 'string' ? data.startNodeId : null,
          endNodeId: typeof data.endNodeId === 'string' ? data.endNodeId : null,
        },
        ctx.axisOf,
      );
      return lineActionBarItems(data, { axisMessage });
    },
  ),
  PEN: widgetEntry(
    PenModel,
    () => new PenVm(),
    (data) => penActionBarItems(data),
  ),
  STICKY: widgetEntry(
    StickyModel,
    (ctx) => new StickyVm(ctx.textRender),
    (data) => stickyActionBarItems(data),
  ),
  IMAGE: widgetEntry(
    ImageModel,
    (ctx) => new ImageVm(ctx.imageTextures),
    () => [],
  ),
  SYMBOL: widgetEntry(
    SymbolModel,
    (ctx) => new SymbolVm(ctx.textRender),
    (data) => symbolActionBarItems(data),
  ),
  FRAME: widgetEntry(
    FrameModel,
    // 命中环宽按屏幕 px 折算需要 vpScale（docs/04-widgets-and-diagrams/containers-and-frames.md）
    (ctx) => new FrameVm(ctx.vpScale),
    (data) => frameActionBarItems(data),
  ),
  LIFELINE: widgetEntry(
    LifelineModel,
    // 轴带命中半宽按屏幕 px 折算需要 vpScale；轴锚点让位经晚绑定查询门面查绑定激活条
    (ctx) => new LifelineVm(ctx.vpScale, { barsOf: (id) => ctx.sequence.barsOf(id) }),
    (data) => lifelineActionBarItems(data),
  ),
  // 激活条不持服务引用：绑定读自身模型，条边让位由宿主（生命线）那一侧查 barsOf
  ACTIVATION: widgetEntry(
    ActivationModel,
    () => new ActivationVm(),
    () => [],
  ),
  COMPARTMENT: widgetEntry(
    CompartmentModel,
    () => new CompartmentVm(),
    (data) => compartmentActionBarItems(data),
  ),
  MIND_MAP: widgetEntry(
    MindMapModel,
    () => new MindMapVm(),
    (_data, ctx) => treeActionBarItems('MIND_MAP', ctx.tree),
  ),
  ORG_CHART: widgetEntry(
    OrgChartModel,
    () => new OrgChartVm(),
    (_data, ctx) => treeActionBarItems('ORG_CHART', ctx.tree),
  ),
} as const satisfies Record<keyof typeof WIDGET_REGISTRY, IWidgetRuntimeEntry>;

const RUNTIME_MAP: Readonly<Record<string, IWidgetRuntimeEntry>> = WIDGET_RUNTIME;

/** 零参 Model 工厂（供组合根与纯数据单测直接构造 DataEngineService） */
export function createModelFactory(): IModelFactory {
  return {
    has: (type) => Object.prototype.hasOwnProperty.call(RUNTIME_MAP, type),
    createModel: (type, processor) => {
      if (!Object.prototype.hasOwnProperty.call(RUNTIME_MAP, type)) {
        throw new Error(`[WidgetFactory] 未注册 Model 类型: ${type}`);
      }
      return RUNTIME_MAP[type]!.createModel(processor);
    },
  };
}

/** 类型化 VM 工厂（供组合根与渲染测试构造 VmEngineService） */
export function createVmFactory(ctx: IWidgetVmContext): IVmFactory {
  return {
    has: (type) => Object.prototype.hasOwnProperty.call(RUNTIME_MAP, type),
    createVm: (type) => {
      if (!Object.prototype.hasOwnProperty.call(RUNTIME_MAP, type)) {
        throw new Error(`[WidgetFactory] 未注册 VM 类型: ${type}`);
      }
      return RUNTIME_MAP[type]!.createVm(ctx);
    },
  };
}

/** 注册表之外多出来的类型（satisfies 只能查漏，这里查多） */
type AssertNever<T extends never> = T;
export type _RuntimeOnlyKeys = AssertNever<
  Exclude<keyof typeof WIDGET_RUNTIME, keyof typeof WIDGET_REGISTRY>
>;
