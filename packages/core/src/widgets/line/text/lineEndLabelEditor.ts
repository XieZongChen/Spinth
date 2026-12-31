import { Disposable } from '../../../base/disposable';
import { markRender } from '../../../common/render';
import { clampSingleLineLabel } from '../../../platform/textEngine/labelText';
import { defaultLineTextColor } from '../../../common/theme';
import type {
  IDataEngineService,
  IEditingService,
  IHistoryService,
  IVmEngineService,
  IViewportService,
  LineData,
} from '../../../types';
import type { LineVm } from '../lineVm';
import { toPoints } from '../route/linePath';
import {
  END_LABEL_EDIT_MAX_WIDTH,
  END_LABEL_MAX_CHARS,
  LINE_END_LABEL_FONT_SIZE,
  LINE_END_LABEL_LINE_HEIGHT,
  endLabelEditRect,
  type LineEnd,
} from './lineEndLabel';
import type { ILineEditorHost } from './lineTextEditor';

export type { LineEnd };

/**
 * 连线两端标签编辑（docs/03-render-and-interaction/text-and-editing.md / docs/04-widgets-and-diagrams/uml-class-and-er.md）：plain 内核 descriptor
 * 工厂——固定端距法向锚点、单行、Enter 恒提交、空串写 undefined、只读早退。
 * 与中部线上文字（html 内核）共用 EditingService 全局单会话，nodeKey 区分两端。
 */
/** LineEndLabelEditor 构造核心依赖 */
export interface ILineEndLabelCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly history: IHistoryService;
}

/** LineEndLabelEditor 构造协作者依赖 */
export interface ILineEndLabelDeps {
  readonly editing: IEditingService | null;
  readonly host: ILineEditorHost;
}

export class LineEndLabelEditor extends Disposable {
  private myEditingId: string | null = null;
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly history: IHistoryService;
  private readonly editing: IEditingService | null;
  private readonly host: ILineEditorHost;

  constructor(core: ILineEndLabelCore, deps: ILineEndLabelDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.history = core.history;
    this.editing = deps.editing;
    this.host = deps.host;
  }

  get editingWidgetId(): string | null {
    return this.myEditingId;
  }

  /** 进入某端标签编辑；false = 只读 / 非 LINE / 服务未组装 */
  enterEndLabelEdit(id: string, end: LineEnd): boolean {
    if (!this.editing) return false;
    if (!this.viewport.editable$.value) return false; // 只读早退
    const data = this.lineData(id);
    const vm = this.vmEngine.getVmById(id) as LineVm | undefined;
    if (!data || data.type !== 'LINE' || !vm) return false;
    const nodeKey = end === 'start' ? 'startLabel' : 'endLabel';
    const field = end === 'start' ? 'startLabel' : 'endLabel';
    let committed = false;
    this.editing.begin({
      widgetId: id,
      kernel: 'plain',
      nodeKey,
      getRect: () => {
        const d = this.lineData(id);
        if (!d) return { x: 0, y: 0, width: 0, height: 0 };
        const text = end === 'start' ? (d.startLabel ?? '') : (d.endLabel ?? '');
        return endLabelEditRect(toPoints(d.points), end, text);
      },
      getContent: () => {
        const d = this.lineData(id);
        return d ? (end === 'start' ? (d.startLabel ?? '') : (d.endLabel ?? '')) : '';
      },
      style: {
        fontSize: LINE_END_LABEL_FONT_SIZE,
        lineHeightPx: LINE_END_LABEL_LINE_HEIGHT,
        color: this.lineData(id)?.textColor ?? defaultLineTextColor(),
        background: 'transparent',
        fontWeight: '400',
        textAlign: 'center',
        paddingX: 4,
        paddingY: 0,
        maxWidth: END_LABEL_EDIT_MAX_WIDTH,
      },
      plainCursor: 'end',
      onCommit: (text) => {
        const m = this.engine.getModelById(id);
        const d = this.lineData(id);
        if (!m || !d) return;
        const clean = clampSingleLineLabel(text, END_LABEL_MAX_CHARS);
        const current = end === 'start' ? (d.startLabel ?? '') : (d.endLabel ?? '');
        if (current === clean) return;
        m.update({ [field]: clean || undefined } as never);
        committed = true;
      },
      emptyTextPolicy: 'keep',
      onEnter: () => {
        (this.vmEngine.getVmById(id) as LineVm | undefined)?.setEndLabelEditing(end);
        this.host.hideEditOverlays();
      },
      onExit: (_isEmpty, meta) => {
        this.myEditingId = null;
        (this.vmEngine.getVmById(id) as LineVm | undefined)?.setEndLabelEditing(null);
        markRender();
        if (!meta.discarded && committed) this.history.stopCapturing();
        this.host.refreshHandles([id]);
      },
      onPlainKeyDown: (e) => {
        if (e.isComposing) return false;
        if (e.key === 'Enter') {
          e.preventDefault();
          this.exitEndLabelEdit(true);
          return true;
        }
        const meta = e.metaKey || e.ctrlKey;
        if (meta && (e.key === '=' || e.key === '+')) {
          e.preventDefault();
          this.viewport.zoomIn();
          return true;
        }
        if (meta && (e.key === '-' || e.key === '_')) {
          e.preventDefault();
          this.viewport.zoomOut();
          return true;
        }
        return false;
      },
    });
    this.myEditingId = id;
    return true;
  }

  /** commit=true 落库；false = Esc 丢弃（pending 不落库） */
  exitEndLabelEdit(commit = true): void {
    this.editing?.exitActive(commit ? undefined : { discard: true });
  }

  private lineData(id: string): (LineData & { points: Array<[number, number]> }) | undefined {
    return this.engine.getModelById(id)?.toJSON() as
      (LineData & { points: Array<[number, number]> }) | undefined;
  }
}
