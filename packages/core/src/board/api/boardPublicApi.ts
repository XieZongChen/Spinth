/**
 * BoardSDK 公共面 allowlist（docs/01-architecture/overview.md）：宿主可依赖的**唯一**
 * 名单——公开面 = 门面合同（生命周期 + 输出流 + 查询 + 命令）；内部 = 服务
 * 字段、组装态、调试探针、兜底字段、仅组合根用的写通道（syncToolOption）。
 *
 * 三条编译期分类锁堵旧 Omit blocklist 的两个洞：
 * - 新增成员未归类 → `_BoardKeysClassified` 红（不是静默公开）；
 * - 名单写了不存在的成员（拼写错误，Omit 对幽灵键静默放行的教训）→
 *   `_BoardKeysExist` 红。
 * 类型 + 运行时双层收窄（docs/01-architecture/overview.md）：类型层是下方的
 * `Readonly<Pick>`；运行时层是 `projectBoardPublicApi`——只把 allowlist 成员
 * 定义到冻结投影上，内部字段不可枚举、不可读、不可调用。
 */
import type { BoardSDK } from '../boardSdk';
import type { BoardCommands } from './boardCommands';
import type { BoardOutputs } from './boardStreams';
import type { IBoardTeardownHost } from './boardHost';

/** 仅保留各源公开成员：避免三源私有成员同名冲突使交叉类型的 keyof 退化为 string | number | symbol */
type PublicSurface<T> = Pick<T, keyof T>;
type BoardPublicSource = PublicSurface<BoardSDK> &
  PublicSurface<BoardOutputs> &
  PublicSurface<BoardCommands>;

export const BOARD_PUBLIC_MEMBERS = [
  // 生命周期
  'initialize',
  'dispose',
  // 输出流（22）
  'widgetsChanged$',
  'cursorMode$',
  'defaultShapeType$',
  'defaultToolOptions$',
  'vpScale$',
  'vpBounds$',
  'editable$',
  'docState$',
  'wsState$',
  'editBlocked$',
  'persistState$',
  'storageStatus$',
  'selected$',
  'canUndo$',
  'canRedo$',
  'contextMenuOptions$',
  'dragMove$',
  'mindGhostSuppressed$',
  'mindFocusChanged$',
  'gridSnap$',
  'richFormatState$',
  'hasStyleBrush$',
  // 查询（8）
  'modelCount',
  'getSelectionBounds',
  'defaultShapeType',
  'toScreenPoint',
  'getMindAddButtons',
  'getTreeAddButtons',
  'getActionBarSchema',
  'getMinimapItems',
  // 命令（53）
  'setTheme',
  'setCursorMode',
  'setDefaultShapeType',
  'setGridSnap',
  'setDefaultToolOption',
  'updateEditable',
  'zoomIn',
  'zoomOut',
  'setPageScale',
  'undo',
  'redo',
  'zoomToFit',
  'removeSelected',
  'selectAll',
  'duplicateSelected',
  'mindAddChild',
  'mindAddSibling',
  'mindDeleteFocused',
  'toggleTreeCollapse',
  'setTreeOrientation',
  'bringToFront',
  'sendToBack',
  'bringForward',
  'sendBackward',
  'alignSelection',
  'distributeSelection',
  'groupSelection',
  'ungroupSelection',
  'canGroupSelection',
  'canUngroupSelection',
  'copySelected',
  'cutSelected',
  'pasteAt',
  'pasteAtScreenCenter',
  'closeContextMenu',
  'openContextMenuFromKeyboard',
  'updateSelectedStyle',
  'toggleRichMark',
  'applyTemplate',
  'exportPNG',
  'exportProject',
  'importProject',
  'previewMermaid',
  'importMermaid',
  'exportMermaid',
  'retryPersist',
  'refreshStorageStatus',
  'requestStoragePersist',
  'pruneDanglingLines',
  'panToWorld',
  'toggleLockSelected',
  'copyStyleFromSelected',
  'pasteStyleToSelected',
] as const satisfies readonly (keyof BoardPublicSource)[];

export type BoardPublicMember = (typeof BOARD_PUBLIC_MEMBERS)[number];

/** 非公共成员：服务字段、组装/调试/兜底、仅组合根使用的方法 */
export type BoardInternalMember =
  | 'services'
  | keyof IBoardTeardownHost
  | 'commands'
  | 'outputs'
  | 'lastAssetMaintenance'
  | 'syncToolOption'
  | 'notifyGestureMove'
  | 'nudgeSelected'
  | 'collectCollapsedParticipants';

export type BoardPublicApi = Readonly<Pick<BoardPublicSource, BoardPublicMember>>;

/**
 * 运行时 allowlist：只把 BOARD_PUBLIC_MEMBERS 定义到投影上（docs/01-architecture/overview.md）。
 * - 三源投影：按 [source, source.outputs, source.commands] 查找成员归属，消除中间纯转发基类。
 * - 方法：首次读取时 bind(owner)，缓存函数身份；宿主拿不到未绑定 this。
 * - 流/查询 getter：每次读取都 Reflect.get(owner, key)，保证组装前后切换真实流
 *  （BoardOutputs 的流 getter 组装前回退 fallback 流，投影不能在构造时快照）。
 * - 未知键不进投影；Object.freeze 后不可新增/删除/改写。
 */
export function projectBoardPublicApi(source: BoardSDK | BoardPublicApi): BoardPublicApi {
  const api: Record<string, unknown> = {};
  const bound = new Map<string, (...args: unknown[]) => unknown>();
  const sources: object[] = [source as object];
  const composite = source as { outputs?: unknown; commands?: unknown };
  if (composite.outputs && typeof composite.outputs === 'object') sources.push(composite.outputs);
  if (composite.commands && typeof composite.commands === 'object')
    sources.push(composite.commands);

  for (const key of BOARD_PUBLIC_MEMBERS) {
    const owner = sources.find((s) => key in s);
    if (!owner) {
      throw new Error(`BOARD_PUBLIC_MEMBER_MISSING: ${key}`);
    }
    Object.defineProperty(api, key, {
      enumerable: true,
      configurable: false,
      get() {
        const value: unknown = Reflect.get(owner, key);
        if (typeof value !== 'function') return value;
        let fn = bound.get(key);
        if (!fn) {
          fn = value.bind(owner) as (...args: unknown[]) => unknown;
          bound.set(key, fn);
        }
        return fn;
      },
    });
  }
  return Object.freeze(api) as unknown as BoardPublicApi;
}

// —— 编译期分类锁：任一约束不满足，tsc 在别名声明处报错 ——
// 私有成员不在 keyof BoardPublicSource 里，无需分类。
type AssertNever<T extends never> = T;
type Classified = BoardPublicMember | BoardInternalMember;

/** 新增了成员但没归类 */
export type _BoardKeysClassified = AssertNever<Exclude<keyof BoardPublicSource, Classified>>;
/** 同一成员既公开又内部 */
export type _BoardKeysDisjoint = AssertNever<Extract<BoardPublicMember, BoardInternalMember>>;
/** 名单写了不存在的成员（拼写错误） */
export type _BoardKeysExist = AssertNever<Exclude<Classified, keyof BoardPublicSource>>;
