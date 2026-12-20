/**
 * 控件三件套运行时注册表（docs/01-architecture/overview.md b）——控件 token 表与
 * 工厂表合一单源：type → { modelToken, vmToken, createModel, createVm }。
 * token 现场生成（Symbol(desc) 仅调试可读）：具名 token 常量只被装配点引用，
 * 无保留价值。加控件 = WIDGET_REGISTRY（schema 域）+ 本表各加一项，引擎与
 * 装配循环零改动。
 *
 * **本文件是组合根专属**（import 具体 Model/Vm 实现）：types/ 层不反向依赖
 * widgets（widget.ts 保持纯类型域——分层纪律）。依赖注入保持构造函数显式
 * （铁律 4）：工厂体内 r.resolve 即原手工装配的同款依赖表达。
 * **Service 不在此注册**：七个 Service 构造签名异构、初始化时序敏感
 * （selector 先于 refLine、editingService 先于 textService 等）——手工装配
 * 的显式时序是语义，强行注册化是伪收益（docs/04-widgets-and-diagrams/widget-system.md）。
 */
import { token, type ServiceRegistry, type Token } from '../../platform/registry/serviceRegistry';
import type { IBaseModel, IBaseWidgetVm, ISequenceLookup } from '../../types';
import type { DataProcessor } from '../../base/dataProcessor';
import { Tokens } from './tokens';
import { WIDGET_REGISTRY } from '../../types/widget';
import { ShapeModel } from '../../widgets/shape/shapeModel';
import { ShapeVm } from '../../widgets/shape/shapeVm';
import { TextModel } from '../../widgets/text/textModel';
import { TextVm } from '../../widgets/text/textVm';
import { LineModel } from '../../widgets/line/lineModel';
import { LineVm } from '../../widgets/line/lineVm';
import { PenModel } from '../../widgets/pen/penModel';
import { PenVm } from '../../widgets/pen/penVm';
import { StickyModel } from '../../widgets/sticky/stickyModel';
import { StickyVm } from '../../widgets/sticky/stickyVm';
import { ImageModel } from '../../widgets/image/imageModel';
import { ImageVm } from '../../widgets/image/imageVm';
import { SymbolModel } from '../../widgets/symbol/symbolModel';
import { SymbolVm } from '../../widgets/symbol/symbolVm';
import { FrameModel } from '../../widgets/frame/frameModel';
import { FrameVm } from '../../widgets/frame/frameVm';
import { LifelineModel } from '../../widgets/sequence/lifelineModel';
import { LifelineVm } from '../../widgets/sequence/lifelineVm';
import { ActivationModel } from '../../widgets/sequence/activationModel';
import { ActivationVm } from '../../widgets/sequence/activationVm';
import { CompartmentModel } from '../../widgets/compartment/compartmentModel';
import { CompartmentVm } from '../../widgets/compartment/compartmentVm';
import { MindMapModel, OrgChartModel } from '../../widgets/tree/model/treeMapModel';
import { MindMapVm, OrgChartVm } from '../../widgets/tree/vm/treeMapVm';

interface IWidgetRuntimeEntry {
  modelToken: Token<IBaseModel>;
  vmToken: Token<IBaseWidgetVm>;
  createModel: (r: ServiceRegistry) => IBaseModel;
  createVm: (r: ServiceRegistry) => IBaseWidgetVm;
}

/** 13 组工件的公共装配：Model 统一吃 DataProcessor，Vm 由调用点决定依赖 */
function widgetEntry(
  name: string,
  ModelCtor: new (processor: DataProcessor) => IBaseModel,
  createVm: (r: ServiceRegistry) => IBaseWidgetVm,
): IWidgetRuntimeEntry {
  return {
    modelToken: token<IBaseModel>(`${name}Model`),
    vmToken: token<IBaseWidgetVm>(`${name}Vm`),
    createModel: (r) => new ModelCtor(r.resolve(Tokens.DataProcessor)),
    createVm,
  };
}

export const WIDGET_RUNTIME = {
  SHAPE: widgetEntry('Shape', ShapeModel, (r) => new ShapeVm(r.resolve(Tokens.TextRender))),
  TEXT: widgetEntry('Text', TextModel, (r) => new TextVm(r.resolve(Tokens.TextRender))),
  LINE: widgetEntry(
    'Line',
    LineModel,
    // 轴消息判定要查轴（docs/04-widgets-and-diagrams/sequence-diagram.md）：查询晚绑定（同生命线工厂）
    (r) => new LineVm({ axisOf: (id) => sequenceLookup(r)?.axisOf(id) ?? null }),
  ),
  PEN: widgetEntry('Pen', PenModel, () => new PenVm()),
  STICKY: widgetEntry('Sticky', StickyModel, (r) => new StickyVm(r.resolve(Tokens.TextRender))),
  IMAGE: widgetEntry('Image', ImageModel, () => new ImageVm()),
  SYMBOL: widgetEntry('Symbol', SymbolModel, (r) => new SymbolVm(r.resolve(Tokens.TextRender))),
  FRAME: widgetEntry(
    'Frame',
    FrameModel,
    // 命中环宽按屏幕 px 折算需要 vpScale（docs/04-widgets-and-diagrams/containers-and-frames.md）——
    // Tokens.ViewportService 在 boardAssemblyCore 注册 singleton
    (r) => new FrameVm(() => r.resolve(Tokens.ViewportService).vpScale$.value),
  ),
  LIFELINE: widgetEntry(
    'Lifeline',
    LifelineModel,
    // 轴带命中半宽按屏幕 px 折算需要 vpScale（FRAME 命中环同款）
    // 轴锚点让位要查绑定激活条（docs/04-widgets-and-diagrams/sequence-diagram.md）：查询晚绑定——
    //  Tokens.SequenceLookup 在 SequenceService 构造后才注册，求值时才 resolve
    (r) =>
      new LifelineVm(() => r.resolve(Tokens.ViewportService).vpScale$.value, {
        barsOf: (id) => sequenceLookup(r)?.barsOf(id) ?? [],
      }),
  ),
  // 激活条不持服务引用：绑定读自身模型，条边让位由宿主（生命线）那一侧查 barsOf
  ACTIVATION: widgetEntry('Activation', ActivationModel, () => new ActivationVm()),
  COMPARTMENT: widgetEntry('Compartment', CompartmentModel, () => new CompartmentVm()),
  MIND_MAP: widgetEntry('MindMap', MindMapModel, () => new MindMapVm()),
  ORG_CHART: widgetEntry('OrgChart', OrgChartModel, () => new OrgChartVm()),
} as const satisfies Record<keyof typeof WIDGET_REGISTRY, IWidgetRuntimeEntry>;

/** 时序图查询的晚绑定解析（docs/04-widgets-and-diagrams/sequence-diagram.md）：Tokens.SequenceLookup
 *  在 SequenceService 构造后才注册，工厂只在求值时 resolve；token 未注册（无时序图
 *  装配的组合 / 桩环境）按无轴处理，锚点求值不抛错 */
function sequenceLookup(r: ServiceRegistry): ISequenceLookup | null {
  try {
    return r.resolve(Tokens.SequenceLookup);
  } catch {
    return null;
  }
}

/** 注册表之外多出来的类型（satisfies 只能查漏，这里查多） */
type AssertNever<T extends never> = T;
export type _RuntimeOnlyKeys = AssertNever<
  Exclude<keyof typeof WIDGET_RUNTIME, keyof typeof WIDGET_REGISTRY>
>;
