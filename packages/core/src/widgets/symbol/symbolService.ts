import { BehaviorSubject } from 'rxjs';
import { DragCreateTrait } from '../../traits/dragCreateTrait';
import { genId } from '../../common/id';
import type {
  IActionBarOption,
  IDataEngineService,
  IEditRouterRegistrar,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../types';
import { SYMBOL_KINDS, type SymbolKind } from './symbolGlyphs.generated';
import type { IRect } from '../../common/geometry';
import {
  SYMBOL_DEFAULT_HEIGHT,
  SYMBOL_DEFAULT_WIDTH,
  SYMBOL_MIN_HEIGHT,
  SYMBOL_MIN_WIDTH,
} from './symbolGeometry';

/**
 * 符号种类选项（docs/04-widgets-and-diagrams/symbols-and-network.md 清单，顺序即分组顺序：
 * 网络设备 → 数据存储 → 文档；icon = @spinth/react Icon 语义名）。
 * 与 SYMBOL_KINDS 的双向覆盖由 symbolGlyphs.test 锁死（加 SVG 忘加选项即红）。
 */
export const SYMBOL_OPTIONS: IActionBarOption[] = [
  { id: 'net-server', label: '服务器', icon: 'symbol-net-server' },
  { id: 'net-router', label: '路由器', icon: 'symbol-net-router' },
  { id: 'net-switch', label: '交换机', icon: 'symbol-net-switch' },
  { id: 'net-firewall', label: '防火墙', icon: 'symbol-net-firewall' },
  { id: 'net-cloud', label: '云', icon: 'symbol-net-cloud' },
  { id: 'net-load-balancer', label: '负载均衡', icon: 'symbol-net-load-balancer' },
  { id: 'net-internet', label: '互联网', icon: 'symbol-net-internet' },
  { id: 'net-user', label: '用户', icon: 'symbol-net-user' },
  { id: 'net-database', label: '数据库', icon: 'symbol-net-database' },
  { id: 'net-storage', label: '存储', icon: 'symbol-net-storage' },
  { id: 'data-queue', label: '队列', icon: 'symbol-data-queue' },
  { id: 'doc-file', label: '文件', icon: 'symbol-doc-file' },
  { id: 'doc-folder', label: '文件夹', icon: 'symbol-doc-folder' },
];

/**
 * BPMN 事件 / 网关符号（docs/04-widgets-and-diagrams/bpmn.md）：与网络 / 存储 / 文档
 * 分池——「符号 (N)」工具坞仍只显示 SYMBOL_OPTIONS；SYMBOL 选中 BPMN 种类时
 * ActionBar 种类 popover 切本表（isBpmnSymbolKind 判定）。
 */
export const BPMN_SYMBOL_OPTIONS: IActionBarOption[] = [
  { id: 'bpmn-start-event', label: '开始事件', icon: 'symbol-bpmn-start-event' },
  { id: 'bpmn-intermediate-event', label: '中间事件', icon: 'symbol-bpmn-intermediate-event' },
  { id: 'bpmn-end-event', label: '结束事件', icon: 'symbol-bpmn-end-event' },
  { id: 'bpmn-gateway-exclusive', label: '排他网关', icon: 'symbol-bpmn-gateway-exclusive' },
  { id: 'bpmn-gateway-parallel', label: '并行网关', icon: 'symbol-bpmn-gateway-parallel' },
  { id: 'bpmn-gateway-inclusive', label: '包容网关', icon: 'symbol-bpmn-gateway-inclusive' },
];

/** 是否 BPMN 符号域（ActionBar 分池判据）：前缀兜底兼容后续新增 bpmn-* 资产 */
export function isBpmnSymbolKind(id: string): boolean {
  return id.startsWith('bpmn-') || BPMN_SYMBOL_OPTIONS.some((o) => o.id === id);
}

/** SymbolService 构造核心依赖 */
export interface ISymbolCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
  readonly selector: ISelectorService;
}

/** SymbolService 构造协作者依赖 */
export interface ISymbolDeps {
  readonly editRouter?: IEditRouterRegistrar;
  readonly enterTextEdit?: (id: string) => void;
}

/**
 * 符号工具（docs/04-widgets-and-diagrams/symbols-and-network.md）：DragCreateTrait 模板——单击
 * 默认尺寸按下点居中、工具保持可连击；拖拽跟手草稿、松手选中回选择工具；
 * 网格吸附经 bindGridSnap 接线（起止角量化）。创建一次事务写
 * { type:'SYMBOL', symbol: 当前种类, label:'', ...rect }。
 */
export class SymbolService extends DragCreateTrait {
  protected readonly scope = 'symbol' as const;
  protected readonly defaultSize = { width: SYMBOL_DEFAULT_WIDTH, height: SYMBOL_DEFAULT_HEIGHT };
  protected override readonly minDraftSize = { width: SYMBOL_MIN_WIDTH, height: SYMBOL_MIN_HEIGHT };

  /** 工具默认种类（会话级，§6.2：不落库不持久化）；档位外取值忽略 */
  private defaultKind: SymbolKind = 'net-server';
  readonly defaultSymbol$ = new BehaviorSubject<SymbolKind>('net-server');

  /** 基类构造是 protected（模板基类不直接实例化）——子类显式公开（ShapeService 同款） */
  constructor(core: ISymbolCore, deps: ISymbolDeps = {}) {
    super(core.viewport, core.engine, core.history, core.selector);
    if (deps.editRouter && deps.enterTextEdit) {
      const enter = deps.enterTextEdit;
      this.addDisposable(deps.editRouter.register('SYMBOL', ['activate'], (id) => enter(id)));
    }
  }

  get defaultSymbol(): SymbolKind {
    return this.defaultKind;
  }

  setDefaultSymbol(kind: string): void {
    if (!SYMBOL_KINDS.includes(kind as SymbolKind)) return;
    if (kind === this.defaultKind) return;
    this.defaultKind = kind as SymbolKind;
    this.defaultSymbol$.next(this.defaultKind);
  }

  override createWidget(x: number, y: number, width: number, height: number): string {
    return this.createSymbol({ x, y, width, height }, this.defaultKind);
  }

  /** 以显式种类建符号（BPMN 工具复用）：preset 支持默认标签与颜色；
   *  color 未传不写键（Yjs 里不留 undefined 值） */
  createSymbol(rect: IRect, kind: SymbolKind, preset?: { label?: string; color?: string }): string {
    const id = genId();
    this.engine.add({
      id,
      type: 'SYMBOL',
      zOrder: this.engine.genInitialOrder(),
      symbol: kind,
      label: preset?.label ?? '',
      ...(preset?.color !== undefined ? { color: preset.color } : {}),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    } as never);
    return id;
  }
}
