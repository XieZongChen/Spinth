import { BehaviorSubject, type Observable } from 'rxjs';
import { Disposable } from '../../base/disposable';
import { genId } from '../../common/id';
import { isWidgetLocked, LOCKED_HINT_CODE } from '../../platform/selector/lockOps';
import { isInlineEditable } from '../../traits/inlineEditableTrait';
import type {
  IDataEngineService,
  IEditRouterRegistrar,
  IEditingService,
  IHistoryService,
  IPointerEventInfo,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import {
  TEXT_FONT_SIZE,
  TEXT_LINE_HEIGHT,
  TEXT_DEFAULT_WIDTH,
  TEXT_PADDING,
  TEXT_FONT_SIZE_STEPS,
} from './textVm';
import { textEditStyleOf } from './textEditSession';
import { createCanvasMeasurer, measureDoc } from '../../platform/textEngine/measure';
import { htmlToDoc } from '../../platform/textEngine/htmlDoc';

/** TextService 构造核心依赖 */
export interface ITextCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** TextService 构造协作者依赖 */
export interface ITextDeps {
  readonly editing: IEditingService;
  readonly editRouter?: IEditRouterRegistrar;
}

/**
 * 文本控件交互层（docs/03-render-and-interaction/text-and-editing.md）：
 * text 工具落点创建、纯文本粘贴建件，以及所有实现 IInlineEditableTrait 控件的
 * 统一编辑会话编排（样式跟随与高度重排均委托各控件纵向切片的会话契约）。
 */
export class TextService extends Disposable {
  /** 工具默认字号（会话级，docs/04-widgets-and-diagrams/widget-system.md） */
  private defaultFontSize = TEXT_FONT_SIZE;
  readonly defaultFontSize$ = new BehaviorSubject<number>(TEXT_FONT_SIZE);

  get defaultTextFontSize(): number {
    return this.defaultFontSize;
  }

  /** 工具坞二级菜单写通道（档位表内取值；非手势无编辑冲突面） */
  setDefaultFontSize(n: number): void {
    if (!TEXT_FONT_SIZE_STEPS.includes(n as (typeof TEXT_FONT_SIZE_STEPS)[number])) return;
    if (n === this.defaultFontSize) return;
    this.defaultFontSize = n;
    this.defaultFontSize$.next(n);
  }

  /** 本服务发起的会话 id（begin 后赋值——抢占旧会话的 onExit 不误清新值） */
  private myEditingId: string | null = null;
  /** 会话期排版订阅退订器（编辑中远端/程序化改排版 → 编辑器实时跟随，docs/03-render-and-interaction/text-and-editing.md C3） */
  private styleWatch: (() => void) | null = null;
  /** 当前会话已生效的排版（防回环：onCommit 的 model.update 也触发 observeDeep） */
  private lastSessionStyle: {
    fontSize: number;
    lineHeight: number;
    color: string;
    fontFamily: string | undefined;
    textAlign: 'left' | 'center' | 'right' | undefined;
  } | null = null;

  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;
  private readonly editing: IEditingService;

  constructor(core: ITextCore, deps: ITextDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    this.editing = deps.editing;
    if (deps.editRouter) {
      this.addDisposable(
        deps.editRouter.register('TEXT', ['dblclick', 'enter'], (id) => this.enterEdit(id)),
      );
    }
  }

  initialize(): void {
    this.viewport.registerGlobalEventListener('text', {
      onPointerDown: (e) => this.onPointerDown(e),
      onPointerUp: (e) => this.onPointerUp(e),
      onPointerUpOutside: (e) => this.onPointerUp(e),
    });
  }

  /** down 空占位：TEXT 是点击语义（无拖拽画框），up 才创建 */
  private onPointerDown(e: IPointerEventInfo): void {
    void e;
  }

  /** text 工具：点击落点创建并直接进入编辑 */
  private onPointerUp(e: IPointerEventInfo): void {
    const id = genId();
    // fontSize 仅在非默认档时显式落库，保持默认档无字段回落常量的数据语义
    const fs = this.defaultFontSize;
    this.engine.add({
      id,
      type: 'TEXT',
      zOrder: this.engine.genInitialOrder(),
      text: '<p></p>',
      ...(fs !== TEXT_FONT_SIZE ? { fontSize: fs } : {}),
      x: e.world.x - TEXT_PADDING,
      y: e.world.y - (fs * TEXT_LINE_HEIGHT) / 2,
      width: TEXT_DEFAULT_WIDTH,
      height: fs * TEXT_LINE_HEIGHT + TEXT_PADDING * 2,
    } as never);
    this.history.stopCapturing();
    this.selector.setSelected([id]);
    this.enterEdit(id);
    this.viewport.setCursorMode('cursor');
  }

  private readonly _hint = this.ownSubject<string>();
  /** 锁定拦截轻提示流（组合根订阅转发至工具提示通道） */
  readonly hint$: Observable<string> = this._hint;

  /** 外部触发进入编辑：所有实现 IInlineEditableTrait 的控件共用统一编辑会话 */
  enterEdit(id: string): void {
    const vm = this.vmEngine.getVmById(id);
    const model = this.engine.getModelById(id);
    if (!vm || !model || !isInlineEditable(vm)) return;
    if (isWidgetLocked(this.engine, id)) {
      this._hint.next(LOCKED_HINT_CODE);
      return;
    }
    this.beginSession(id);
  }

  /** 会话启动/样式跟随重入（同 target 的 begin 走 EditingService 的 sameTarget 短路） */
  private beginSession(id: string): void {
    const vm = this.vmEngine.getVmById(id);
    const model = this.engine.getModelById(id);
    if (!vm || !model || !isInlineEditable(vm)) return;
    const session = vm.getEditSession(model.toJSON());
    const st = session.style;
    this.lastSessionStyle = {
      fontSize: st.fontSize,
      lineHeight: st.lineHeight,
      color: st.color,
      fontFamily: st.fontFamily,
      textAlign: st.textAlign,
    };
    // 进入编辑前先落一帧，让创建后立即进编辑的底板/几何先就位
    vm.flushUpdate();
    this.editing.begin({
      widgetId: id,
      kernel: 'html',
      allowRichFormat: session.allowRichFormat,
      getRect: () => {
        vm.flushUpdate();
        return session.getRect(vm.getHostGeom());
      },
      getContent: () => session.getContent(model.toJSON()),
      style: {
        ...st,
        rotation: vm.getRotation() || undefined,
      },
      onCommit: (html) => {
        const curModel = this.engine.getModelById(id);
        const curVm = this.vmEngine.getVmById(id);
        if (!curModel || !curVm) return;
        session.commit(html, {
          model: curModel,
          localRect: curVm.getLocalRect(),
          transact: (fn) => this.engine.transact(fn),
        });
      },
      emptyTextPolicy: session.emptyTextPolicy,
      onEnter: () => vm.setTextEditing(true),
      onExit: () => {
        vm.setTextEditing(false);
        this.myEditingId = null;
        this.stopStyleWatch();
        this.lastSessionStyle = null;
      },
    });
    this.myEditingId = id;
    this.startStyleWatch(id, model);
  }

  /**
   * 编辑会话期的排版跟随（docs/03-render-and-interaction/text-and-editing.md C3）：
   * 排版字段变化 → 重算 style → 同 target 重 begin（编辑器不重建、新 style 重放）。
   * 防回环：onCommit 落库的 text 变更也触发 observeDeep——排版未变零操作。
   */
  private startStyleWatch(
    id: string,
    model: { yData: { observeDeep(h: () => void): void; unobserveDeep(h: () => void): void } },
  ): void {
    this.stopStyleWatch();
    const handler = (): void => {
      if (this.myEditingId !== id) return;
      const vm = this.vmEngine.getVmById(id);
      const m = this.engine.getModelById(id);
      if (!vm || !m || !isInlineEditable(vm)) return;
      const st = vm.getEditSession(m.toJSON()).style;
      if (
        this.lastSessionStyle &&
        this.lastSessionStyle.fontSize === st.fontSize &&
        this.lastSessionStyle.lineHeight === st.lineHeight &&
        this.lastSessionStyle.color === st.color &&
        this.lastSessionStyle.fontFamily === st.fontFamily &&
        this.lastSessionStyle.textAlign === st.textAlign
      ) {
        return;
      }
      this.beginSession(id);
    };
    model.yData.observeDeep(handler);
    this.styleWatch = () => model.yData.unobserveDeep(handler);
  }

  private stopStyleWatch(): void {
    this.styleWatch?.();
    this.styleWatch = null;
  }

  /** 外部改排版后的高度重排：仅对允许重排的编辑会话执行一次测量落库 */
  reflowHeight(id: string): void {
    const vm = this.vmEngine.getVmById(id);
    const model = this.engine.getModelById(id);
    if (!vm || !model || !isInlineEditable(vm)) return;
    const data = model.toJSON();
    const session = vm.getEditSession(data);
    if (!session.canReflowHeight) return;
    session.commit(session.getContent(data), {
      model,
      localRect: vm.getLocalRect(),
      transact: (fn) => this.engine.transact(fn),
    });
  }

  /** 纯文本粘贴建 TEXT（clipboardService.onPastePlainText 回调）：实测折行高度后落于视口中心 */
  pasteText(plain: string): void {
    const esc = (s: string): string =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const lines = plain.replace(/\r\n?/g, '\n').split('\n');
    const html = `<p>${lines.map(esc).join('<br>')}</p>`;
    const st = textEditStyleOf({});
    const m = measureDoc(
      {
        paragraphs: htmlToDoc(html),
        maxWidth: TEXT_DEFAULT_WIDTH - TEXT_PADDING * 2,
        style: {
          fontFamily: st.fontFamily ?? '',
          fontSize: st.fontSize,
          lineHeight: st.lineHeight,
          color: st.color,
        },
      },
      { measurer: createCanvasMeasurer() },
    );
    const height = m.height + TEXT_PADDING * 2;
    const b = this.viewport.vpBounds$.value;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const id = genId();
    this.engine.add({
      id,
      type: 'TEXT',
      zOrder: this.engine.genInitialOrder(),
      text: html,
      x: cx - TEXT_DEFAULT_WIDTH / 2,
      y: cy - height / 2,
      width: TEXT_DEFAULT_WIDTH,
      height,
    } as never);
    this.history.stopCapturing();
    this.selector.setSelected([id]);
  }

  exitEdit(): void {
    this.editing.exitActive();
  }

  get editingWidgetId(): string | null {
    return this.myEditingId;
  }
}
