import type { Sprite } from 'pixi.js';
import { Disposable } from '../../../base/disposable';
import { TreeDragGhost } from './treeDragGhost';
import type { IRect } from '../../../common/geometry';
import { isTreeWidgetType, type TreeWidgetType } from '../../../types';
import type {
  IDataEngineService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../../types';
import type { TreeMapVm } from './../vm/treeMapVm';
import type { TreeMapModel, IMindNodeSpec } from './../model/treeMapModel';
import { findMindNode, nodeDirection, yTreeToSpec } from './../model/treeMapModel';
import type { ITreeDrop } from '../registry';
import type { IDropTarget } from './../drop/dropArea';
import { fakeBlockRect, orgFakeBlockRect, TreeDropPreview } from './../drop/preview';
import { HORIZONTAL_OFFSET_NODE, HORIZONTAL_OFFSET_ROOT } from './../layout/mindHorizontal';
import type { TreeOps } from './../ops/treeOps';

/**
 * 脑图拖拽重排协作者（自 treeService 拆出， 2）：docs/04-widgets-and-diagrams/tree-diagrams.md——
 * 节点拖起判定（单轴阈值）+ 拖影快照跟随（generateTexture）+ 全脑图 DropArea
 * 命中（会话级缓存）+ 落点预置块预览 + 松手三分支（moved/new-map/click）。
 * 拖拽会话状态（drag/dropAreaCache/dropPreview）归属本类；树写落库经兄弟直引
 * TreeOps；焦点写入与拖出成图经 host 回调交还宿主。
 */

/**
 * 拖动判定阈值（屏幕像素，既有设计 dragger.start(event, 10)）：**单轴**超过 10px 才
 * 算拖拽（既有设计为轴阈值 `tractionX >= traction || tractionY >= traction`，非欧氏距离），
 * 微抖不构成拖拽、松手仍按单击处理。
 */
const DRAG_THRESHOLD_SCREEN = 10;

/** TreeService ↔ 拖拽域的边界：焦点写入与拖出成图留在服务侧 */
export interface ITreeDragHost {
  setFocusedNode(id: string | null): void;
  /** 拖出成新图按源 kind（specs §8.3） */
  createTreeMap(x: number, y: number, type: TreeWidgetType, rootSpec?: IMindNodeSpec): string;
}

interface ITreeDragState {
  /** 拖起的源脑图 id */
  mapId: string;
  /** 拖起节点 id */
  nodeId: string;
  /** 节点 JSON 快照（move 的序列化源） */
  spec: IMindNodeSpec;
  /** 拖起时指针（世界坐标） */
  startWorld: { x: number; y: number };
  /** 最后命中 drop 目标（松手落库用——docs/03-render-and-interaction/selection-and-transform.md 规则 4） */
  lastTarget: IDropTarget | null;
  /** 命中目标所属脑图（跨图拖拽用；null = 未命中/与源图相同） */
  lastTargetMapId: string | null;
  moved: boolean;
  /** 拖影快照（docs/04-widgets-and-diagrams/tree-diagrams.md：本体半透明留原地 + 快照跟随光标） */
  ghost: Sprite | null;
  /** 拖起时节点世界 rect（快照回位基准） */
  startRect: { x: number; y: number; width: number; height: number };
}

/** TreeDragController 构造核心依赖 */
export interface ITreeDragCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
}

/** TreeDragController 构造协作者依赖 */
export interface ITreeDragDeps {
  readonly treeOps: TreeOps;
  readonly host: ITreeDragHost;
}

export class TreeDragController extends Disposable {
  private drag: ITreeDragState | null = null;
  /** 拖拽会话级 DropArea 缓存：dragMove 每 move 重建曾是最热路径（全树 walk ×2 +
   *  O(n) DropArea 分配）。拖拽期间树结构/节点 rect 静态（模型零写入、预览纯视觉），
   *  建一次整会话复用，dragEnd 释放；远端并发改树的边界由 move 落库侧的 insertAt
   *  越界钳制兜底（docs/04-widgets-and-diagrams/tree-diagrams.md） */
  private dropAreaCache: Array<{
    mapId: string;
    model: TreeMapModel;
    vm: TreeMapVm;
    areas: unknown;
    drop: ITreeDrop;
  }> | null = null;
  /** 拖拽落点预览（docs/04-widgets-and-diagrams/tree-diagrams.md 蓝色落点矩形 + 预连线；惰性创建随 dispose 销毁） */
  private dropPreview: TreeDropPreview | null = null;
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly treeOps: TreeOps;
  private readonly host: ITreeDragHost;

  constructor(core: ITreeDragCore, deps: ITreeDragDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.treeOps = deps.treeOps;
    this.host = deps.host;
    this.ghost_ = new TreeDragGhost({
      getVmById: (id) => core.vmEngine.getVmById(id) as TreeMapVm | undefined,
      optionLayer: core.viewport.optionLayer,
      renderer: core.viewport.renderer,
    });
  }

  /** 会话进行中（宿主 isDragging 契约与焦点跟随的「拖拽中不跟随」守卫共用） */
  get active(): boolean {
    return this.drag !== null;
  }

  /** 拖拽已越过判拖阈值（宿主 isDragMoved 契约——边缘自动滚屏的启用条件，
   *  docs/03-render-and-interaction/selection-and-transform.md：按下即滚屏会把世界坐标推过阈值） */
  get moved(): boolean {
    return this.drag?.moved ?? false;
  }

  /** dev 调试探针：落点预置块（E2E/单测断言落点位置——数据探针优先于截图） */
  get dropPreviewDebug(): IRect | null {
    return this.dropPreview?.lastBlock ?? null;
  }

  /** cursor 模式按下在脑图节点上（非根）：启动拖拽（含拖影，docs/04-widgets-and-diagrams/tree-diagrams.md：
   *  本体半透明留原地 + generateTexture 快照跟随光标——无 renderer 时降级无拖影） */
  startDrag(mapId: string, nodeId: string, world: { x: number; y: number }): boolean {
    const model = this.engine.getModelById(mapId) as TreeMapModel | undefined;
    if (!model?.hasRoot()) return false;
    const node = findMindNode(model.root, nodeId);
    if (!node || node === model.root) return false; // 根不可拖
    const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
    const rect = vm?.getNodeRect(nodeId) ?? null;
    const worldRect = rect
      ? { x: vm!.root.x + rect.x, y: vm!.root.y + rect.y, width: rect.width, height: rect.height }
      : { x: world.x, y: world.y, width: 0, height: 0 };
    this.drag = {
      mapId,
      nodeId,
      spec: yTreeToSpec(node.yMap),
      startWorld: { ...world },
      lastTarget: null,
      lastTargetMapId: null,
      moved: false,
      ghost: null,
      startRect: worldRect,
    };
    return true;
  }

  // 拖影管理拆至 drag/treeDragGhost.ts（保 400 行；语义逐字
  // 迁移：惰性创建/快照绝对定位/销毁恢复透明度）。构造器尾部初始化——
  // viewport 参数属性晚于字段初始化
  private readonly ghost_!: TreeDragGhost;
  /** 拖拽中：对全脑图节点做 DropArea hitTest；返回落点或 null（空白=成新图） */
  dragMove(world: { x: number; y: number }): boolean {
    if (!this.drag) return false;
    // 拖动判定 = 位移超阈值（3 屏幕像素换算世界单位）——微抖不构成拖拽，
    // 松手仍按单击处理（曾仅以「move 事件发生过」为据，点一下就拆树成新图）
    const scale = this.viewport.vpScale$.value || 1;
    if (!this.drag.moved) {
      const threshold = DRAG_THRESHOLD_SCREEN / scale;
      const dx = Math.abs(world.x - this.drag.startWorld.x);
      const dy = Math.abs(world.y - this.drag.startWorld.y);
      if (dx >= threshold || dy >= threshold) {
        this.drag.moved = true;
        if (this.drag) this.ghost_.start(this.drag); // 拖动成立才建拖影（按下即建 = 单击闪现拖拽视觉，用户实测）
      }
    }
    const hit = this.hitDropAnyMap(world, this.drag.mapId, this.drag.nodeId);
    this.drag.lastTarget = hit?.target ?? null;
    this.drag.lastTargetMapId = hit?.mapId ?? null;
    this.updateDropPreview(this.drag?.lastTarget ?? null);
    this.ghost_.sync(this.drag, world);
    return !!hit;
  }

  /**
   * 落点预览（docs/04-widgets-and-diagrams/tree-diagrams.md）：把落点换算成「父节点 + 插入下标」，再按既有设计
   * calculateFakeBounds 的规则摆 40×16 蓝色预置块 + 预连线。
   * asChild 与 asSibling 在这里统一成同一件事——预置块都挂在某个父节点的子位。
   */
  private updateDropPreview(hit: ITreeDragState['lastTarget']): void {
    if (!hit) {
      this.dropPreview?.hide();
      return;
    }
    const vm = this.vmEngine.getVmById(this.drag?.lastTargetMapId ?? this.drag?.mapId ?? '') as
      TreeMapVm | undefined;
    const model = this.engine.getModelById(this.drag?.lastTargetMapId ?? this.drag?.mapId ?? '') as
      TreeMapModel | undefined;
    if (!vm || !model?.hasRoot()) {
      this.dropPreview?.hide();
      return;
    }

    // 落点归一化：dest = 承接新节点的父；index = 插入下标；direction = 该侧
    const destId = hit.kind === 'asChild' ? hit.nodeId : hit.parentId;
    const index = hit.index;
    const dest = findMindNode(model.root, destId);
    const destRect = dest ? vm.getNodeRect(dest.id) : null;
    if (!dest || !destRect) {
      this.dropPreview?.hide();
      return;
    }
    const isRoot = dest === model.root;
    // 被拖节点测量尺寸（org 预置块同尺寸，specs §6.5）
    const srcVm = this.vmEngine.getVmById(this.drag?.mapId ?? '') as TreeMapVm | undefined;
    const dragNodeRect = srcVm?.getNodeRect(this.drag?.nodeId ?? '') ?? null;
    // 落点侧向：根层左右分支混排，而根自身没有侧向（nodeDirection 缺省给 right），
    // 所以必须按「插入位相邻兄弟」判侧——asSibling 目标不带 direction 字段，
    // 曾对根层一律按 right 处理：拖左侧节点时预置块被画到根节点**右侧**（用户实测：
    // 「预置节点乱飘」）。非根节点整棵子树同侧，取父的侧向即可。
    const direction: 'left' | 'right' = !isRoot
      ? nodeDirection(dest)
      : (hit.direction ??
        (() => {
          // 兜底（目标未带侧向时）：按插入位相邻兄弟判侧
          const neighbor = dest.children[index] ?? dest.children[index - 1];
          return neighbor ? nodeDirection(neighbor) : 'right';
        })());

    // 同侧前后兄弟（根层按侧过滤，与 drop 命中口径一致）
    const siblings = dest.children.filter((c) => !isRoot || nodeDirection(c) === direction);
    // index 是 children 绝对下标；换算成该侧序号（根层才有意义）
    const sideIndex = isRoot
      ? siblings.filter((c) => dest.children.indexOf(c) < index).length
      : index;
    const beforeNode = sideIndex > 0 ? siblings[sideIndex - 1] : null;
    const afterNode = sideIndex < siblings.length ? siblings[sideIndex] : null;

    const toWorld = (r: IRect): IRect => ({
      x: vm.root.x + r.x,
      y: vm.root.y + r.y,
      width: r.width,
      height: r.height,
    });
    const worldDest = toWorld(destRect);
    // 预置块挂在被拖子树之外：invalidate 由调用方保证（此处直接算）。
    // 竖向预览与实物同向（specs §6.5）：axis 换 x、预连线走竖向分支；
    // org 预置块 = 被拖卡片测量尺寸 + 正交预连线（specs §6.5）
    const vertical = vm.orientation === 'vertical';
    const isOrg = !model.kind.supportsSides;
    const block = isOrg
      ? orgFakeBlockRect({
          dest: worldDest,
          before: beforeNode ? toWorld(vm.getNodeRect(beforeNode.id) ?? destRect) : null,
          after: afterNode ? toWorld(vm.getNodeRect(afterNode.id) ?? destRect) : null,
          width: dragNodeRect?.width ?? 120,
          height: dragNodeRect?.height ?? 36,
        })
      : fakeBlockRect({
          dest: worldDest,
          before: beforeNode ? toWorld(vm.getNodeRect(beforeNode.id) ?? destRect) : null,
          after: afterNode ? toWorld(vm.getNodeRect(afterNode.id) ?? destRect) : null,
          direction,
          offset: isRoot ? HORIZONTAL_OFFSET_ROOT : HORIZONTAL_OFFSET_NODE,
          axis: vertical ? 'x' : 'y',
        });

    if (!this.dropPreview) this.dropPreview = new TreeDropPreview(this.viewport.optionLayer);
    const cmds = model.kind.connector(vm.orientation).path({
      parent: worldDest,
      child: block,
      side: isOrg ? null : direction,
      depth: isRoot ? 1 : 2,
      lineColor: '',
    });
    this.dropPreview.show({ block, cmds });
  }

  /** 松手：拖动且命中 → move；拖动未命中 → 拖出成新图；**未拖动（单击）= 焦点
   *  落按下节点**——曾无条件走成新图：点一下子节点整棵子树被拆成新脑图
   *  （用户实测） */
  /** 手势取消：pointercancel/blur/切工具——只收会话与视觉
   *  （拖影/预览/缓存），不落库不建图；焦点保持按下节点 */
  dragCancel(): void {
    if (!this.drag) return;
    this.ghost_.clear(this.drag);
    this.drag = null;
    this.dropAreaCache = null;
    this.dropPreview?.hide();
  }

  dragEnd(world: { x: number; y: number }): 'moved' | 'new-map' | 'click' | null {
    if (!this.drag) return null;
    const d = this.drag;
    this.ghost_.clear(this.drag); // 读 this.drag——必须在置空前（拖影销毁 + 本体恢复）
    this.drag = null;
    this.dropAreaCache = null; // 会话缓存释放（热区随树快照过期）
    this.dropPreview?.hide();
    if (!d.moved) {
      // 单击：不搬移不成图；焦点 = 按下节点（选区在按下时已建整图）。
      // 再次单击已选中节点 = 进入文本编辑——由 selector 的通用激活通道
      // （onActivate → enterNodeEditAt）触发，与既有设计「选中态再点一次」一致，
      // 不再用限时双击（既有设计无时间窗，慢速两次点击同样进编辑）
      this.host.setFocusedNode(d.nodeId);
      return 'click';
    }
    const hit = d.lastTarget;
    if (hit) {
      const newId = this.treeOps.move(d, hit);
      // 松手重选被拖节点（docs/04-widgets-and-diagrams/tree-diagrams.md 原文「move → 重选中」；move 序列化重建
      // id 全新生成——曾把焦点清空，getFocused 对 null 惰性回退根 →
      // 拖拽后选中态闪到根节点，用户实测）
      const destMapId = d.lastTargetMapId ?? d.mapId;
      if (destMapId !== d.mapId) {
        // 跨图搬移：选区切到目标图（selected$ 订阅会先落根，下面覆写）
        this.selector.setSelected([destMapId]);
      }
      this.host.setFocusedNode(newId);
      return 'moved';
    }
    // 空白 → 成新图（world 位置；createTreeMap 内部设新图根焦点）。
    // 新图取**源 kind**（specs §8.3）；剥拖起节点的分支色（跨脑图强制重分配，
    // docs/04-widgets-and-diagrams/tree-diagrams.md）：原节点成为新图根（根不落色），其后代升为一级分支由
    // buildYTree 按位重新分配
    this.engine.transact(() => {
      this.treeOps.removeNode(d.mapId, d.nodeId);
    });
    const spec = { ...d.spec };
    delete spec.lineColor;
    const srcModel = this.engine.getModelById(d.mapId) as TreeMapModel | undefined;
    const srcType: TreeWidgetType = srcModel?.kind.type ?? 'MIND_MAP';
    this.host.createTreeMap(world.x, world.y, srcType, spec);
    return 'new-map';
  }

  /**
   * 跨脑图命中（既有设计 mindController.hitTestDrop：遍历所有 MIND_MAP 取首个命中）。
   * 源脑图排在最前——同图重排是高频操作，不应被其它图抢走。
   * 装配与树级命中在 mindDropHit.ts 纯函数模块；热区集按拖拽会话缓存
   * （首批 move 惰性建、dragEnd 释放）。
   */
  private hitDropAnyMap(
    world: { x: number; y: number },
    sourceMapId: string,
    excludeId: string,
  ): { target: IDropTarget; mapId: string } | null {
    if (!this.dropAreaCache) {
      // 全部树图（任意 kind——跨种类拖拽 specs §8.3）；源图最前（同图重排高频）
      const mapIds = this.vmEngine
        .getAllVms()
        .filter((vm) => isTreeWidgetType(vm.type))
        .map((vm) => vm.id);
      const ordered = [sourceMapId, ...mapIds.filter((id) => id !== sourceMapId)];
      this.dropAreaCache = ordered.flatMap((mapId) => {
        const model = this.engine.getModelById(mapId) as TreeMapModel | undefined;
        const vm = this.vmEngine.getVmById(mapId) as TreeMapVm | undefined;
        if (!model?.hasRoot() || !vm) return [];
        // 落点策略经 kind 分派（mind = DropArea 热区 / org = 三带，specs §8.3）
        const drop = model.kind.drop(vm.orientation);
        return [
          {
            mapId,
            model,
            vm,
            areas: drop.buildAreas(model, vm, mapId === sourceMapId ? excludeId : ''),
            drop,
          },
        ];
      });
    }
    for (const entry of this.dropAreaCache) {
      const target = entry.drop.hitTest(entry.vm, entry.areas, world);
      if (target) return { target, mapId: entry.mapId };
    }
    return null;
  }

  override dispose(): void {
    this.dropPreview?.destroy();
    this.dropPreview = null;
    super.dispose();
  }
}
