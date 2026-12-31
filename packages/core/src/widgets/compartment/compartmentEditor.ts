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
import { beginPlainWidgetEdit, finishPlainWidgetEdit } from '../../traits/plainEditTrait';
import type { CompartmentVm } from './compartmentVm';

export type CompartmentEditingPart = 'header' | number;

/**
 * COMPARTMENT 逐栏编辑（docs/04-widgets-and-diagrams/uml-class-and-er.md）：plain descriptor 工厂。
 * header 单行（Enter 提交）；section 多行（Enter 换行、Cmd/Ctrl+Enter 提交）；
 * 空栏 keep；提交后由 Service reflowHeight 按 autoHeight 重排。
 */
/** CompartmentEditor 构造核心依赖 */
export interface ICompartmentEditorCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly history: IHistoryService;
}

/** CompartmentEditor 构造协作者依赖 */
export interface ICompartmentEditorDeps {
  readonly editing: IEditingService | null;
  readonly reflow: (id: string) => void;
}

export class CompartmentEditor {
  private myEditingId: string | null = null;
  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly history: IHistoryService;
  private readonly editing: IEditingService | null;
  private readonly reflow: (id: string) => void;

  constructor(core: ICompartmentEditorCore, deps: ICompartmentEditorDeps) {
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.history = core.history;
    this.editing = deps.editing;
    this.reflow = deps.reflow;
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
    const opened = beginPlainWidgetEdit({
      editing: this.editing,
      viewport: this.viewport,
      widgetId: id,
      nodeKey,
      onSubmit: () => this.exitPartEdit(true),
      multiLine: !isHeader,
      descriptor: {
        getRect: () => {
          const d = this.data(id);
          if (!d) return { x: 0, y: 0, width: 0, height: 0 };
          const layout = layoutCompartment(d, d.width, d.height);
          if (isHeader) {
            const r = layout.headerTextRect;
            return { x: d.x + r.x, y: d.y + r.y, width: r.width, height: r.height };
          }
          const index = Math.min(part, Math.max(0, layout.sectionRects.length - 1));
          const r = layout.sectionRects[index]!;
          return {
            x: d.x + r.x + 2,
            y: d.y + r.y,
            width: Math.max(0, r.width - 4),
            height: r.height,
          };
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
          // 对应栏 PIXI 文字已隐藏：透明层直接透出卡片/ER 表头底色，并兼容深色主题。
          background: 'transparent',
          fontWeight: isHeader ? '600' : '400',
          textAlign: isHeader ? 'center' : 'left',
          paddingX: isHeader ? 0 : 6,
          paddingY: isHeader ? 0 : 4,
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
          finishPlainWidgetEdit(this.history, meta, committed, () => {
            this.myEditingId = null;
            (this.vmEngine.getVmById(id) as CompartmentVm | undefined)?.setEditingPart(null);
            markRender();
          });
        },
      },
    });
    if (!opened) return false;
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
