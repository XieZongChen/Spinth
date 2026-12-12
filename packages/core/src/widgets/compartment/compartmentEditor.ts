import { Disposable } from '../../base/disposable';
import { markRender } from '../../common/render';
import type {
  CompartmentData,
  IDataEngineService,
  IEditingService,
  IHistoryService,
  IVmEngineService,
  IViewportService,
} from '../../types';
import { layoutCompartment, HEADER_TEXT_H, SECTION_LINE_H } from './compartmentLayout';
import { resolveCompartmentColors } from './compartmentPaint';
import type { CompartmentVm } from './compartmentVm';

export type CompartmentEditingPart = 'header' | number;

/**
 * COMPARTMENT 逐栏编辑（docs/04-widgets-and-diagrams/uml-class-and-er.md）：plain descriptor 工厂。
 * header 单行（Enter 提交）；section 多行（Enter 换行、Cmd/Ctrl+Enter 提交）；
 * 空栏 keep；提交后由 Service reflowHeight 按 autoHeight 重排。
 */
export class CompartmentEditor extends Disposable {
  private myEditingId: string | null = null;

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly editing: IEditingService | null,
    private readonly reflow: (id: string) => void,
  ) {
    super();
  }

  get editingWidgetId(): string | null {
    return this.myEditingId;
  }

  enterPartEdit(id: string, part: CompartmentEditingPart): boolean {
    if (!this.editing) return false;
    if (!this.viewport.editable$.value) return false; // 只读早退
    const data = this.data(id);
    const vm = this.vmEngine.getVmById(id) as CompartmentVm | undefined;
    if (!data || data.type !== 'COMPARTMENT' || !vm) return false;
    const isHeader = part === 'header';
    const nodeKey = isHeader ? 'header' : `section:${part}`;
    let committed = false;
    this.editing.begin({
      widgetId: id,
      kernel: 'plain',
      nodeKey,
      getRect: () => {
        const d = this.data(id);
        if (!d) return { x: 0, y: 0, width: 0, height: 0 };
        const layout = layoutCompartment(d, d.width, d.height);
        // layout 是控件局部坐标（0 起）；plain kernel 的 getRect 要世界坐标
        if (isHeader) {
          const r = layout.headerTextRect;
          return { x: d.x + r.x, y: d.y + r.y, width: r.width, height: r.height };
        }
        const index = Math.min(part, Math.max(0, layout.sectionRects.length - 1));
        const r = layout.sectionRects[index]!;
        return { x: d.x + r.x, y: d.y + r.y, width: r.width, height: r.height };
      },
      getContent: () => {
        const d = this.data(id);
        if (!d) return '';
        return isHeader ? d.header : (d.sections[part] ?? '');
      },
      style: {
        fontSize: isHeader ? 13 : 12,
        lineHeightPx: isHeader ? HEADER_TEXT_H : SECTION_LINE_H,
        color: isHeader
          ? resolveCompartmentColors(data).headerText
          : resolveCompartmentColors(data).bodyText,
        background: isHeader
          ? resolveCompartmentColors(data).headerBg
          : resolveCompartmentColors(data).fill,
        fontWeight: isHeader ? '600' : '400',
        textAlign: isHeader ? 'center' : 'left',
        paddingX: isHeader ? 0 : 8,
        paddingY: isHeader ? 0 : 4,
        // PlainTextKernel 已 box-sizing:border-box 且 paddingX=8：width 已是整栏
        // 宽，maxWidth 再 -16 会与 padding 双重扣减、内容区被压成 width-32。
        maxWidth: Math.max(0, data.width),
      },
      plainCursor: 'end',
      onCommit: (text) => {
        const m = this.engine.getModelById(id);
        const d = this.data(id);
        if (!m || !d) return;
        if (isHeader) {
          const clean = text.replace(/\r?\n/g, ' ').trim();
          if (d.header === clean) return;
          m.update({ header: clean } as never);
        } else {
          const clean = text.replace(/\r\n?/g, '\n');
          const sections = [...d.sections];
          while (sections.length <= part) sections.push('');
          if (sections[part] === clean) return;
          sections[part] = clean;
          m.update({ sections } as never);
        }
        committed = true;
        this.reflow(id);
      },
      emptyTextPolicy: 'keep',
      onEnter: () => {
        (this.vmEngine.getVmById(id) as CompartmentVm | undefined)?.setEditingPart(part);
      },
      onExit: (_isEmpty, meta) => {
        this.myEditingId = null;
        (this.vmEngine.getVmById(id) as CompartmentVm | undefined)?.setEditingPart(null);
        markRender();
        if (!meta.discarded && committed) this.history.stopCapturing();
      },
      onPlainKeyDown: (e) => {
        if (e.isComposing) return false;
        if (isHeader && e.key === 'Enter') {
          e.preventDefault();
          this.exitPartEdit(true);
          return true;
        }
        const meta = e.metaKey || e.ctrlKey;
        if (!isHeader && meta && e.key === 'Enter') {
          e.preventDefault();
          this.exitPartEdit(true);
          return true;
        }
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

  exitPartEdit(commit = true): void {
    this.editing?.exitActive(commit ? undefined : { discard: true });
  }

  private data(
    id: string,
  ): (CompartmentData & { x: number; y: number; width: number; height: number }) | undefined {
    return this.engine.getModelById(id)?.toJSON() as
      (CompartmentData & { x: number; y: number; width: number; height: number }) | undefined;
  }
}
