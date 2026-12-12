import { BehaviorSubject, Subject, skip } from 'rxjs';
import { Disposable } from '../../base/disposable';
import type {
  IDataEngineService,
  IEditSessionDescriptor,
  IEditingService,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IRichFormatState,
  RichMarkKind,
} from '../../types';
import type { RichTextEditor, IEditorAttachStyle } from './richTextEditor';
import {
  richTextEditorLoader,
  type IRichTextEditorLoader,
  type RichTextEditorCtor,
} from './richTextEditorLoader';
import { PlainTextKernel } from './plainTextKernel';
import { htmlToPlainText } from './plainText';
import { isEditableTarget, isHostChromeTarget } from '../keyboard/shortcuts';

/**
 * 统一编辑会话服务（docs/03-render-and-interaction/text-and-editing.md）：跨控件编辑互斥 + 会话生命周期/节流单源。
 *
 * 会话状态机：全局单活动会话（descriptor 声明几何/内容/样式/行为）；
 * begin 抢占旧会话时走完整退出序列，零残留。退出序列时序敏感（桩测试锁定）：
 * clearTimeout → flush（尾字）→ 空文本策略 → onExit 钩子 → 内核 detach。
 *
 * 双内核（docs/03-render-and-interaction/text-and-editing.md）：html = RichTextEditor/TipTap（TEXT/STICKY/LINE）；
 * plain = PlainTextKernel/textarea（mind 节点）——34ms 节流在各自内核
 * 内单源（html 走本类 timer，plain 走 kernel timer），退出统一经 exitActive。
 *
 * html 内核模块按需加载（docs/03-render-and-interaction/text-and-editing.md）：类引用只有类型（不进启动图），经
 * loader 动态 import。`begin` 签名保持同步——已就绪同步 attach；未就绪先登记
 * 会话，attach 延后并按会话代次校验。
 */

/** 编辑内容节流（docs/03-render-and-interaction/text-and-editing.md：34ms throttle——原三处消费方逐字重复，收单源） */
const COMMIT_THROTTLE_MS = 34;

export class EditingService extends Disposable implements IEditingService {
  /** 编辑器实例首会话按需创建：不触碰另一内核的 DOM 前置——node/垫片环境的纯
   *  文本测试不实例化 TipTap，单机纯画布文档零富文本初始化。待装载会话期间为
   *  null（docs/03-render-and-interaction/text-and-editing.md），html 分支不得对它做非空断言 */
  private richEditor: RichTextEditor | null = null;
  private plainKernel: PlainTextKernel | null = null;
  private session: IEditSessionDescriptor | null = null;
  /** 会话代次：begin / exit / dispose 递增——待装载的 attach 续体凭它判断自己
   *  的会话是否已被退出、抢占或整个服务已销毁 */
  private sessionGen = 0;
  private pendingUpdate: string | null = null;
  private throttleTimer = 0;
  /** 待装载期点外退出监听（只在编辑器不存在时存在） */
  private pendingPointerHandler: ((e: PointerEvent) => void) | null = null;
  readonly session$ = new Subject<void>();
  /** html 编辑态格式态；非 html 会话恒 null（BoardOutputs.richFormatState$） */
  readonly richFormatState$ = new BehaviorSubject<IRichFormatState | null>(null);

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly selector: ISelectorService,
    private readonly history: IHistoryService,
    // 缺省 = 模块级默认加载器；单测注入可控加载器驱动待装载路径
    private readonly richLoader: IRichTextEditorLoader = richTextEditorLoader,
  ) {
    super();
  }

  /**
   * 选区 / 工具变化的幂等预取（docs/03-render-and-interaction/text-and-editing.md）。不按控件类型判定：注册表没有
   * 「编辑内核」声明，内核写死在各 descriptor 工厂里，服务内再维护一份类型清单
   * 只会成为第二事实源；触发本身在内核就绪后是 O(1) 早退。两个流都是
   * BehaviorSubject——订阅即推当前值，初始的空选区 / 初始工具不触发预取（前者
   * 天然为空，后者跳过首发射）。
   */
  initialize(opts: { editable: boolean } = { editable: true }): void {
    // 只读标签不进编辑：不订阅选区/工具，避免任何预取触发
    if (!opts.editable) return;
    this.addDisposable(
      this.selector.selected$.subscribe((ids) => {
        if (ids.length > 0) this.richLoader.prefetch();
      }),
      this.viewport.cursorMode$.pipe(skip(1)).subscribe(() => this.richLoader.prefetch()),
    );
  }

  private ensureRichEditor(Ctor: RichTextEditorCtor): RichTextEditor {
    if (!this.richEditor) {
      this.richEditor = new Ctor(this.viewport, {
        onUpdate: (html) => {
          this.scheduleCommit(html);
          // 打字变宽不等节流——同步量框（LINE 喂镂空先例泛化；不实现者零开销）
          this.session?.onFrameChange?.(this.richEditor?.layoutSize ?? null);
        },
        onUndo: () => this.kernelUndo('undo'),
        onRedo: () => this.kernelUndo('redo'),
        // Esc / 点外 = 请求退出会话——flush 顺序归本服务，内核不再自持 editingId
        onExit: () => this.exitActive(),
        onFormatChange: (state) => {
          if (this.session?.kernel !== 'html' || this.session.allowRichFormat === false) return;
          this.richFormatState$.next({ widgetId: this.session.widgetId, ...state });
        },
      });
      this.addDisposable(this.richEditor);
    }
    return this.richEditor;
  }

  private ensurePlainKernel(): PlainTextKernel {
    if (!this.plainKernel) {
      this.plainKernel = new PlainTextKernel(this.viewport, (opts) => this.exitActive(opts));
      this.addDisposable(this.plainKernel);
    }
    return this.plainKernel;
  }

  get editingWidgetId(): string | null {
    return this.session?.widgetId ?? null;
  }

  get activeKernel() {
    return this.session?.kernel ?? null;
  }

  get richAttachPending(): boolean {
    return this.session?.kernel === 'html' && this.richEditor === null;
  }

  begin(descriptor: IEditSessionDescriptor): void {
    // 全局互斥：抢占前先干净退出旧会话——**同内核同目标除外**（IME 重入：
    // plain kernel 按 widgetId+nodeKey 短路不重建编辑器，保住合成会话）。
    // 同目标重入（样式跟随）先 flush：把编辑器现值落库——否则重放的
    // getContent 读到节流前的旧 model 值，未落库输入被回退（C3 实测）
    const sameTarget =
      this.session !== null &&
      this.session.kernel === descriptor.kernel &&
      this.session.widgetId === descriptor.widgetId &&
      this.session.nodeKey === descriptor.nodeKey;
    if (this.session && !sameTarget) {
      this.exitActive();
    } else if (sameTarget) {
      this.flushCommit();
    }
    this.session = descriptor;
    this.sessionGen++;
    // 纯文本渲染控件（SYMBOL/LINE）没有可切换格式：保持 null，ActionBar 不挂格式组
    if (descriptor.allowRichFormat === false) this.richFormatState$.next(null);
    descriptor.onEnter?.();
    if (descriptor.kernel === 'html') {
      const Ctor = this.richLoader.loaded;
      if (Ctor) {
        // 已就绪：同步 attach——IME、同目标重入 flush、LINE 首帧量框都依赖这一次
        // 同步完成，与内核随启动加载时的行为逐帧一致
        this.attachRichSession(this.ensureRichEditor(Ctor), descriptor);
      } else {
        this.attachWhenLoaded(descriptor, this.sessionGen);
        this.armPendingOutsideExit();
      }
    } else {
      this.ensurePlainKernel().begin(descriptor);
    }
    this.session$.next();
  }

  /**
   * 待装载（docs/03-render-and-interaction/text-and-editing.md）：会话已登记，内核加载完成后仍是当前会话才 attach——
   * 期间退出 / 抢占 / dispose 使代次失效即放弃；加载失败记错并退出会话，不留
   * 「有会话无编辑器」的僵尸态。
   */
  private attachWhenLoaded(descriptor: IEditSessionDescriptor, gen: number): void {
    void this.richLoader.load().then(
      (Ctor) => {
        if (!this.isCurrentSession(descriptor, gen)) return;
        // 目标可能已被 Delete/undo/API 删掉：不 attach 到不存在的控件，丢弃会话
        if (!this.engine.getModelById(descriptor.widgetId)) {
          this.exitActive({ discard: true });
          return;
        }
        // 用户已把焦点移到输入控件/宿主铬件：正常退出，不抢焦点
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        if (isEditableTarget(active) || isHostChromeTarget(active)) {
          this.exitActive();
          return;
        }
        this.attachRichSession(this.ensureRichEditor(Ctor), descriptor);
      },
      (err: unknown) => {
        console.error('[spinth:editor] 富文本内核加载失败，退出编辑会话', err);
        if (this.isCurrentSession(descriptor, gen)) this.exitActive();
      },
    );
  }

  private isCurrentSession(descriptor: IEditSessionDescriptor, gen: number): boolean {
    return this.session === descriptor && this.sessionGen === gen;
  }

  /**
   * html 会话 attach 的唯一出口（begin 已就绪 / 待装载续体 / kernelUndo 重同步
   * 共用）。attach 同步完成后 DOM 已布局——立即量框（LINE 空文字首帧即断线，
   * 不等节流）；getRect 可以依赖框尺寸（LINE 侧别文字：编辑框离线 = 框高 / 2 +
   * 留隙）——量到框后重取一次，矩形没变 editor.move 不动，其余描述符零行为变化。
   */
  private attachRichSession(editor: RichTextEditor, d: IEditSessionDescriptor): void {
    this.clearPendingOutsideExit();
    editor.attachAndRemember(d.getRect(), d.getContent(), 'edit', d.style as IEditorAttachStyle);
    d.onFrameChange?.(editor.layoutSize);
    editor.move(d.getRect());
    this.richFormatState$.next(
      d.allowRichFormat === false ? null : { widgetId: d.widgetId, ...editor.getFormatState() },
    );
  }

  /** 当前 html 编辑会话切换格式；plain/无会话/纯文本控件 no-op */
  toggleRichMark(mark: RichMarkKind): void {
    if (
      this.session?.kernel !== 'html' ||
      this.session.allowRichFormat === false ||
      !this.richEditor
    ) {
      return;
    }
    this.richEditor.toggleMark(mark);
  }

  exitActive(opts?: { discard?: boolean }): void {
    this.clearPendingOutsideExit();
    const s = this.session;
    if (!s) return;
    const discard = opts?.discard ?? false;
    if (this.throttleTimer) {
      window.clearTimeout(this.throttleTimer);
      this.throttleTimer = 0;
    }
    let isEmpty: boolean;
    if (s.kernel === 'html') {
      if (discard) {
        this.pendingUpdate = null; // 丢弃 pending（html 路径 Esc 当前都是 flush，契约仍须成立）
      } else {
        this.flushCommit();
      }
      const editor = this.richEditor;
      // 空文本判定读编辑器现值（flush 刚落库，与 model.text 一致）。待装载期退出
      // 没有编辑器：无内容可 flush，判定读描述符现值，空文本策略照常执行
      isEmpty = !htmlToPlainText(editor ? editor.getHTML() : s.getContent()).trim();
      if (isEmpty && !discard && s.emptyTextPolicy === 'delete-widget') {
        this.engine.removeByIds([s.widgetId]);
        this.selector.setSelected([]);
      }
      editor?.detach();
    } else {
      isEmpty = !(this.plainKernel?.currentValue ?? '').trim();
      this.plainKernel!.end(discard);
    }
    this.session = null;
    this.sessionGen++;
    this.richFormatState$.next(null);
    s.onExit?.(isEmpty, { discarded: discard });
    // 不在此 stopCapturing（子项，落地即撤）：SHAPE 撑高等
    // 编辑提交的锚定线重路由是**微任务相**写入（渲染后广播才 reattach），靠
    // captureTimeout 开窗并入同一撤销项——exit 时关窗会把它裂成第二个 undo
    // 项（autoHeight E2E：undo 一步高度不回）。「尾字与下一操作并项」的
    // 体验小账让位于 undo 裂项家族守卫（docs/03-render-and-interaction/selection-and-transform.md 急切重路由同款不变量）
    this.session$.next();
  }

  private armPendingOutsideExit(): void {
    if (this.pendingPointerHandler || typeof document === 'undefined') return;
    this.pendingPointerHandler = () => this.exitActive();
    document.addEventListener('pointerdown', this.pendingPointerHandler, true);
  }

  private clearPendingOutsideExit(): void {
    if (!this.pendingPointerHandler || typeof document === 'undefined') return;
    document.removeEventListener('pointerdown', this.pendingPointerHandler, true);
    this.pendingPointerHandler = null;
  }

  private scheduleCommit(html: string): void {
    // 同值过滤：与**模型现状**同值的 update 不调度——进编辑的 TipTap focus/
    // 规范化会产生一次「空 update」，空 commit 的测高会把用户拖大的便签压回
    // 单行内容高。精确相等优先（marks 变化内容
    // 相同也须 commit）；空文档内容级特判（'' ≡ '<p></p>'）。基准必须是模型
    // 现值而非会话起点快照——keep 策略件「输入→全删→退出」时全删 update 与
    // 起点快照双空特判命中被滤，删除静默丢失、退出后内容复活（实证）
    if (this.session && html === this.session.getContent()) return;
    if (
      this.session &&
      htmlToPlainText(html).trim() === '' &&
      htmlToPlainText(this.session.getContent()).trim() === ''
    ) {
      return;
    }
    this.pendingUpdate = html;
    if (this.throttleTimer) return;
    this.throttleTimer = window.setTimeout(() => {
      this.throttleTimer = 0;
      this.flushCommit();
    }, COMMIT_THROTTLE_MS);
  }

  /** 立即落库 pending 内容（退出会话前必须 flush，防丢尾字） */
  private flushCommit(): void {
    const html = this.pendingUpdate;
    this.pendingUpdate = null;
    if (html === null || !this.session) return;
    this.session.onCommit(html);
    // 提交可能撑高控件（STICKY 只撑不缩 / TEXT、SHAPE autoHeight）：编辑器框
    // 必须跟随新几何，不能停在旧高度（STICKY 全盖框尤甚）。getRect 可重复求值，
    // 矩形没变时 editor.move 内部短路。
    if (this.session.kernel === 'html' && this.richEditor) {
      this.richEditor.move(this.session.getRect());
    }
  }

  /** 编辑中撤销/重做：① 先 flush pending——
   *  34ms 节流窗里的尾字未落库，不 flush 会先回滚上一事务、timer 到点又把
   *  pending 写回，被撤销的内容「复活」；② 再 undo/redo；③ 重同步——DOM
   *  仍显示撤销前内容，下一次 onUpdate 会以 DOM 为准把 undo 冲掉，须把
   *  model 现值经 attachAndRemember 重灌（同 sameTarget 重入的 C3 路径）。
   *  plain 内核不经过这里：textarea 原生 undo 自洽（核实过不同款） */
  private kernelUndo(action: 'undo' | 'redo'): void {
    this.flushCommit();
    if (action === 'undo') this.history.undo();
    else this.history.redo();
    const s = this.session;
    if (s && this.richEditor) this.attachRichSession(this.richEditor, s); // 框高随内容变
  }

  override dispose(): void {
    this.clearPendingOutsideExit();
    if (this.throttleTimer) window.clearTimeout(this.throttleTimer);
    // 兜底：编辑中 dispose 也走统一退出序列（flush 尾字——原实现只清 timer 丢 pending）
    this.exitActive();
    super.dispose();
  }
}
