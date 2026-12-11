import { Disposable } from '../../base/disposable';
import { unionRects, type IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  IFrameLookup,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import {
  cloneWidgetsByOffset,
  collectSnapshots,
  insertSnapshots,
  type ICloneKernelHost,
} from './cloneWidgets';
import { parsePastePayload, serializeToHtml, type IWidgetSnapshot } from './clipboardData';
import { isEditableTarget } from '../keyboard/shortcuts';
import { filterUnlockedIds } from '../selector/lockOps';

/**
 * 剪贴板服务（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：document 级 copy/cut/paste 原生事件通道（无需权限）。
 * 结构化数据写 text/html 的 data-spinth 标签 + text/plain JSON 兜底；
 * 粘贴落点 = 视口中心（鼠标世界坐标跟踪在 操作栏完善时接入）。
 */
export class ClipboardService extends Disposable {
  /** 同文档内部缓冲（避免序列化损失）。仅当系统剪贴板仍持本页所写内容时生效
   *  ——此前绝对优先：复制 A → 外部复制 B → 回画布粘贴出 A */
  private buffer: IWidgetSnapshot[] | null = null;
  /** buffer 写入时同步进系统剪贴板的 text/plain（指纹比对用：不一致 = 剪贴板
   *  已被外部来源覆盖 → 弃 buffer 走系统解析） */
  private bufferPlainFingerprint: string | null = null;

  constructor(
    private engine: IDataEngineService,
    private vmEngine: IVmEngineService,
    private selector: ISelectorService,
    private viewport: IViewportService,
    private history: IHistoryService,
    /** 容器归属惰性获取（docs/04-widgets-and-diagrams/containers-and-frames.md）：null = 无容器语义
     *  （复制不展开、粘贴不重映射——既有单测桩零改动） */
    private getFrames: () => IFrameLookup | null = () => null,
    /** html 会话待 attach（加载窗口）：所有剪贴板入口直接 no-op */
    private readonly isEditInputPending: () => boolean = () => false,
  ) {
    super();
  }

  /** 复制/剪切展开（§4.7）：选中集里的容器并入全部存活子元素（带子复制；
   *  剪切按展开集删除 = 连子删同款口径） */
  private expandForCopy(ids: string[]): string[] {
    const frames = this.getFrames();
    return frames ? frames.expandForCascade(ids) : ids;
  }

  /** 克隆内核宿主（粘贴/复写/Alt+拖共用同一套重映射实现） */
  private kernelHost(): ICloneKernelHost {
    return {
      engine: this.engine,
      vmEngine: this.vmEngine,
      history: this.history,
      getFrames: this.getFrames,
    };
  }

  initialize(): void {
    const onCopy = (e: ClipboardEvent): void => this.handleCopy(e, false);
    const onCut = (e: ClipboardEvent): void => this.handleCopy(e, true);
    const onPaste = (e: ClipboardEvent): void => this.handlePaste(e);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    this.addDisposable(
      () => document.removeEventListener('copy', onCopy),
      () => document.removeEventListener('cut', onCut),
      () => document.removeEventListener('paste', onPaste),
    );
  }

  private handleCopy(e: ClipboardEvent, isCut: boolean): void {
    if (this.isEditInputPending()) return;
    if (!this.viewport.editable$.value) return;
    // 输入态守卫：富文本编辑器/INPUT 内的 Cmd+C/X
    // 是文字操作——不劫持、不污染内部 buffer；cut 分支若漏此守卫会把被编辑
    // 控件整个 removeByIds（键盘层 hotkeys.filter 早有同款闸门，document 级
    // 剪贴板通道漏配即本缺口）
    if (isEditableTarget(e.target)) return;
    const source = isCut
      ? filterUnlockedIds(this.engine, this.selector.selected$.value)
      : this.selector.selected$.value;
    const ids = this.expandForCopy(source);
    if (ids.length === 0) return;
    e.preventDefault();
    const snapshots = collectSnapshots(this.kernelHost(), ids);
    this.buffer = snapshots;
    const html = serializeToHtml(snapshots);
    const plain = JSON.stringify(snapshots);
    this.bufferPlainFingerprint = plain;
    e.clipboardData?.setData('text/html', html);
    e.clipboardData?.setData('text/plain', plain);
    if (isCut) {
      this.engine.removeByIds(ids);
      this.selector.setSelected([]);
      this.history.stopCapturing();
    }
  }

  /** 系统剪贴板检出图片 blob 时的回调（组合根接 ImageService.pasteImage） */
  onPasteImage: ((blob: Blob) => void) | null = null;

  private handlePaste(e: ClipboardEvent): void {
    if (this.isEditInputPending()) return;
    if (!this.viewport.editable$.value) return;
    // 输入态守卫（同款）：编辑器/INPUT 内粘贴是文字操作，不建画布件
    if (isEditableTarget(e.target)) return;
    // 截图/复制图片：clipboardData.files 检出 image → 交 ImageService 落画布
    const imgFile = Array.from(e.clipboardData?.files ?? []).find((f) =>
      f.type.startsWith('image/'),
    );
    if (imgFile) {
      e.preventDefault();
      this.onPasteImage?.(imgFile);
      return;
    }
    e.preventDefault();
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    // 内部缓冲仅在系统剪贴板仍是本页所写时生效（1.12 指纹比对）；否则解析系统
    // 剪贴板（跨 tab / 外部覆盖场景）
    const bufferValid =
      this.buffer !== null && plain !== '' && plain === this.bufferPlainFingerprint;
    const snapshots = bufferValid
      ? this.buffer
      : parsePastePayload(plain || undefined, e.clipboardData?.getData('text/html') || undefined);
    if (snapshots) {
      this.pasteSnapshots(snapshots, this.pasteTarget());
      return;
    }
    // 非 JSON 快照的纯文本 → 建 TEXT（docs/03-render-and-interaction/clipboard-and-shortcuts.md 留白销账）。
    // 逻辑在 textService（TEXT 域知识；platform 层不得反向 import widgets），
    // 经回调注入——onPasteImage 同款先例
    if (plain.trim()) this.onPastePlainText?.(plain);
  }

  /** 纯文本粘贴建 TEXT 的回调（组合根接 textService.pasteText） */
  onPastePlainText: ((text: string) => void) | null = null;

  /** SDK 命令入口（右键菜单等 UI 调用；接鼠标落点） */
  pasteAt(target: { x: number; y: number }): void {
    if (this.isEditInputPending()) return;
    if (!this.viewport.editable$.value) return;
    if (!this.buffer) return;
    this.pasteSnapshots(this.buffer, target);
  }

  /** 内部剪贴板是否有内容（右键菜单「粘贴」可用性） */
  get hasBuffer(): boolean {
    return this.buffer !== null;
  }

  private pasteTarget(): IRect {
    const bounds = this.viewport.vpBounds$.value;
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, width: 0, height: 0 };
  }

  /** 粘贴：相对布局保持 → 克隆内核（换 id / 引用重映射 / 容器先入批 /
   *  单事务 / 落点归属同一捕获窗）→ 重新选中 */
  private pasteSnapshots(snapshots: IWidgetSnapshot[], target: { x: number; y: number }): void {
    const anchor = unionRects(snapshots.map((s) => s.bounds));
    if (!anchor) return;
    const newIds = insertSnapshots(
      this.kernelHost(),
      snapshots,
      target.x - anchor.x,
      target.y - anchor.y,
    );
    if (newIds.length > 0) this.selector.setSelected(newIds);
  }

  /** Cmd+D / Alt+拖拽克隆共用入口：只读/加载窗口静默拒绝 */
  cloneByOffset(ids: string[], dx: number, dy: number): string[] {
    if (this.isEditInputPending()) return [];
    if (!this.viewport.editable$.value) return [];
    return cloneWidgetsByOffset({ ...this.kernelHost(), selector: this.selector }, ids, dx, dy);
  }

  /** 程序化复制（右键菜单用）：建内部缓冲 + 尽力写系统剪贴板 */
  async copySelected(isCut = false): Promise<void> {
    if (this.isEditInputPending()) return;
    if (!this.viewport.editable$.value) return;
    const source = isCut
      ? filterUnlockedIds(this.engine, this.selector.selected$.value)
      : this.selector.selected$.value;
    const ids = this.expandForCopy(source);
    if (ids.length === 0) return;
    const snapshots = collectSnapshots(this.kernelHost(), ids);
    this.buffer = snapshots;
    this.bufferPlainFingerprint = JSON.stringify(snapshots); // 1.12 指纹（与 handleCopy 同源）
    try {
      const html = serializeToHtml(snapshots);
      const plain = JSON.stringify(snapshots);
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
    } catch {
      // 权限不可用时内部缓冲仍可本页粘贴
    }
    if (isCut) {
      this.engine.removeByIds(ids);
      this.selector.setSelected([]);
      this.history.stopCapturing();
    }
  }

  override dispose(): void {
    super.dispose();
  }
}
