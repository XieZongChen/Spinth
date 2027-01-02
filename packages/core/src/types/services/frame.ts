import type { IRect } from '../../common/geometry';

/** 容器归属查询/级联接口（docs/04-widgets-and-diagrams/containers-and-frames.md）：平台层（selector/
 *  clipboard/layer/alignCommands）只依赖此接口，不 import widgets/frame——
 *  分层纪律同 IFamilyInteractionDelegate 先例；实现是 FrameService（组合根晚绑定注入） */
export interface IFrameLookup {
  isFrame(id: string): boolean;
  /** 容器的全部存活子元素（保持 zOrder 升序；无子 = []）。锚定线运行时排除
   *  （docs/04-widgets-and-diagrams/containers-and-frames.md I2——位置由锚定系统拥有，归属无意义） */
  childIds(frameId: string): string[];
  /** 容器 → 并入全部存活子元素（Set 去重保序；非容器原样保留） */
  expandForCascade(ids: string[]): string[];
  /** 归属三态判定并落库（docs/04-widgets-and-diagrams/containers-and-frames.md）。**只在事务内调用**
   *  （I6：归属写与触发操作同一事务）；rectOf 事务内不许读 vm（§6.6-1——
   *  state 是微任务合批旧值，必须算术或 model.toJSON()）。连线一律跳过——线不随
   *  拖拽 / 微移平移，rectOf 给它的只是「初值 + 位移」的虚拟位置（I2） */
  reconcileParents(ids: string[], rectOf: (id: string) => IRect): void;
  /** 自动归属的落点判定（docs/04-widgets-and-diagrams/containers-and-frames.md）：只处理「无父且可自动
   *  归属」的件（已有 parentId 是既定事实；FRAME/树/画笔/连线不参与——
   *  后两类模型矩形是占位值），完全落进某存活容器即设父。矩形直读 model。
   *  **只在事务内调用**；与创建/粘贴的收口 stopCapturing 之间不得再插一步
   *  stopCapturing（同一捕获窗 = 一步 undo） */
  adoptByLanding(ids: string[]): void;
  /** 图层命令落地前的容器钳制（docs/04-widgets-and-diagrams/containers-and-frames.md）：输入「变更后
   *  zOrder 表」（调用方对 delta 算术叠加），返回容器需要的额外 zOrder 写入
   *  （可能为空，多容器顺序钳制防 key 冲突）。平台层（layerService）经本
   *  接口消费——不得 import widgets/frame（platform → widgets 零先例） */
  computeLayerClamps(post: ReadonlyArray<{ id: string; zOrder: string }>): Array<{
    id: string;
    zOrder: string;
  }>;
  /** 框选容器归并闭包（docs/04-widgets-and-diagrams/containers-and-frames.md）：手势级快照（容器清单/
   *  子表/组互斥判定内置）；无容器返回 null（零开销直通）。groups 是
   *  GroupService 的 groupOf/membersOf 投影（不拆组判定用），平台层经本
   *  接口消费——同上不 import widgets/frame */
  createMarqueeFrameFilter(
    groups: {
      groupOf(id: string): string | undefined;
      membersOf(groupId: string): string[];
    } | null,
  ): ((hitIds: string[], marquee: IRect) => string[]) | null;
}
