import { BehaviorSubject } from 'rxjs';
import { Disposable } from '../../../base/disposable';
import { genId } from '../../../common/id';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerEventInfo,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../../types';
import type { TreeMapVm } from './../vm/treeMapVm';
import type { TreeMapModel, IMindNodeSpec } from './../model/treeMapModel';
import { TREE_KINDS } from '../registry';
import { isTreeWidgetType, type TreeWidgetType } from '../../../types';

/**
 * 脑图工具域协作者（自 treeService 拆出， 4）：docs/04-widgets-and-diagrams/tree-diagrams.md——
 * mind 工具的建图交互（按下命中已有图 → 选中+聚焦；空白 → 在按下点建图）与
 * 幽灵抑制发布（指针悬停已有脑图时隐藏幽灵示意，视觉由 react 层 ToolGhost
 * 消费，core 只发布语义）。工具事件注册接线与 cursorMode$ 复位订阅留宿主；
 * 焦点写入经 host 回调交还宿主。
 */

/** TreeService ↔ 工具域的边界：焦点写入留在服务侧 */
export interface ITreeToolHost {
  setFocusedNode(id: string | null): void;
}

/** TreeToolController 构造核心依赖 */
export interface ITreeToolCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** TreeToolController 构造协作者依赖 */
export interface ITreeToolDeps {
  readonly host: ITreeToolHost;
}

export class TreeToolController extends Disposable {
  /** mind 幽灵抑制（指针悬停已有脑图——此处点击=选中已有图，幽灵示意隐藏；
   *  视觉由 react 层 ToolGhost 消费，core 只发布语义，架构调整） */
  readonly ghostSuppressed$ = new BehaviorSubject<boolean>(false);
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;
  private readonly host: ITreeToolHost;

  constructor(core: ITreeToolCore, deps: ITreeToolDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    this.host = deps.host;
  }

  /**
   * mind 工具按下：命中已有脑图 → 选中该图 + 焦点落命中节点；空白 → **在按下点**建图。
   *
   * 创建时机是**按下**而不是抬起（既有设计 mindToolbar.handlePointerDown）：一是"选中工具"
   * 本身不会建任何东西，二是工具栏/浮层漏进画布的 pointerup 不再会误建节点
   * （点工具坞时曾出现"鼠标处多出一个根节点"的观感问题）。
   */
  onMindDown(e: IPointerEventInfo): void {
    this.onTreeDown(e, 'MIND_MAP');
  }

  /** 树工具按下（specs §9.1 mode→kind）：命中已有树图（任意 kind）→ 选中 +
   *  焦点落命中节点；空白 → 按下点建该 kind 的图 */
  onTreeDown(e: IPointerEventInfo, type: TreeWidgetType): void {
    const hits = this.vmEngine.getVmByPoint({ x: e.world.x, y: e.world.y } as never);
    const hitMind = hits.find((vm) => isTreeWidgetType(vm.type));
    if (hitMind) {
      const hitNode = (hitMind as TreeMapVm).hitNode(e.world);
      const model = this.engine.getModelById(hitMind.id) as TreeMapModel | undefined;
      this.host.setFocusedNode(hitNode?.model.id ?? model?.root.id ?? null);
      this.selector.setSelected([hitMind.id]);
      this.viewport.setCursorMode('cursor');
      // 同一手势的 pointerup 不得把刚选中的节点立即切入编辑（与空白建图同源抑制）
      this.selector.suppressNextClickActivation();
      return;
    }
    this.createTreeMap(e.world.x, e.world.y, type);
    // 建图已把 cursor 切回选择模式：同一次手势的 pointerup 会命中「再点已选中」
    // 激活通道，立即开出节点编辑器（组织架构尤其像是误进紫色气泡）。抑制这一次
    // 松手；下一次点击仍按“再点已选中 → 编辑”正常进入。
    this.selector.suppressNextClickActivation();
  }

  /** mind 模式指针移动：只做「悬停已有脑图」抑制判定（幽灵视觉/位置由 react 层
   *  ToolGhost 自监听 pointermove 实现——core 不再持有任何幽灵对象）。
   *  走未节流的工具事件流：curPos$ 是 80ms awareness 采集流，抑制切换会迟滞 */
  onMindMove(e: IPointerEventInfo): void {
    const overMind = this.vmEngine
      .getVmByPoint({ x: e.world.x, y: e.world.y } as never)
      .some((vm) => isTreeWidgetType(vm.type));
    if (this.ghostSuppressed$.value !== overMind) this.ghostSuppressed$.next(overMind);
  }

  /** 建树图（kind 决定 type/根文案；新图 orientation 取 kind 默认——specs §8.3） */
  createTreeMap(x: number, y: number, type: TreeWidgetType, rootSpec?: IMindNodeSpec): string {
    const kind = TREE_KINDS[type];
    const id = genId();
    this.engine.add({
      id,
      type,
      zOrder: this.engine.genInitialOrder(),
      root: rootSpec ?? { text: kind.defaultRootText },
      x: Math.round(x),
      y: Math.round(y),
      width: 0,
      height: 0,
    } as never);
    this.history.stopCapturing();
    this.selector.setSelected([id]);
    this.viewport.setCursorMode('cursor');
    // 聚焦根节点
    const vm = this.vmEngine.getVmById(id) as TreeMapVm | undefined;
    const model = this.engine.getModelById(id) as TreeMapModel | undefined;
    if (vm && model?.hasRoot()) {
      this.host.setFocusedNode(model.root.id);
    }
    return id;
  }
}
