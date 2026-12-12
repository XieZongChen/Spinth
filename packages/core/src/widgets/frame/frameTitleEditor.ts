import { Disposable } from '../../base/disposable';
import type {
  IDataEngineService,
  IEditSessionDescriptor,
  IEditingService,
  IHistoryService,
  IPlainEditorStyle,
  IVmEngineService,
  IViewportService,
} from '../../types';
import type { FrameData } from '../../types';
import type { IRect } from '../../common/geometry';
import type { FrameVm } from './frameVm';
import { resolveFrameTitleColor } from './frameVm';
import { clampSingleLineLabel } from '../../platform/textEngine/labelText';
import {
  FRAME_LANE_TITLE_MAX_CHARS,
  FRAME_TITLE_FONT,
  FRAME_TITLE_LINE_HEIGHT,
  frameLaneLayout,
  frameTitleRect,
  hitFrameLaneHeader,
} from './frameGeometry';

type PlainKeyEvent = Parameters<NonNullable<IEditSessionDescriptor['onPlainKeyDown']>>[0];

/**
 * 容器标题编辑协作者（docs/04-widgets-and-diagrams/containers-and-frames.md、docs/04-widgets-and-diagrams/bpmn.md）：
 * plain 内核（textarea）生命周期在 PlainTextKernel，本类只声明池标题 / 泳道标题
 * 的编辑事实——标题文字区几何（世界坐标实时求值，水平左对齐垂直居中）、单行
 * 键位（Enter 恒提交，不做 Shift+Enter 换行）、空标题 keep（容器不随文字删除）。
 * 只读早退在入口（editable$）。
 */
export class FrameTitleEditor extends Disposable {
  /** 本协作者发起的会话（editingWidgetId 语义；begin 后赋值） */
  private myEditing: string | null = null;
  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly editing: IEditingService | null,
  ) {
    super();
  }

  get isEditing(): boolean {
    return this.myEditing !== null;
  }

  get editingWidgetId(): string | null {
    return this.myEditing;
  }

  /** 进入标题编辑。返回 false = 未开会话（只读 / 非容器 / 服务未组装）。
   *  world 命中泳道表头时进该道 plain 编辑，否则按池标题处理。 */
  enterTitleEdit(id: string, world?: { x: number; y: number }): boolean {
    if (!this.editing) return false;
    if (!this.viewport.editable$.value) return false; // 只读早退
    const data = this.frameData(id);
    const vm = this.vmEngine.getVmById(id) as FrameVm | undefined;
    if (!data || data.type !== 'FRAME' || !vm) return false;
    if (world) {
      const lane = hitFrameLaneHeader(
        { x: world.x - data.x, y: world.y - data.y },
        data.width,
        data.height,
        data.headerSide ?? 'top',
        data.lanes,
      );
      if (lane !== null) return this.enterLaneEdit(id, lane);
    }
    let committed = false;
    this.editing.begin({
      widgetId: id,
      kernel: 'plain',
      nodeKey: 'title',
      // 实时求值（数据驱动）：34ms 节流落库后 kernel 重取 getRect 跟随
      getRect: (): IRect => this.worldTitleRect(id),
      getContent: () => this.frameData(id)?.title ?? '',
      style: this.titleStyle(data, this.localTitleRect(data)),
      plainCursor: 'end',
      onCommit: (text) => {
        // 重取（undo 删除后闭包 data 失效）；同值跳过
        const m = this.engine.getModelById(id);
        const cur = this.frameData(id)?.title ?? '';
        if (m && cur !== text) {
          m.update({ title: text } as never);
          committed = true;
        }
      },
      emptyTextPolicy: 'keep', // 空标题不删容器（§4.10）
      onEnter: () => vm.setTitleEditing(true),
      onExit: (_isEmpty, meta) => this.finishEdit(vm, null, committed, meta),
      onPlainKeyDown: this.plainKeyDown,
    });
    this.myEditing = id;
    return true;
  }

  /** 进入某条泳道表头的 plain 编辑（nodeKey lane:i；提交仅改该道名称） */
  enterLaneEdit(id: string, laneIndex: number): boolean {
    if (!this.editing) return false;
    if (!this.viewport.editable$.value) return false; // 只读早退
    const data = this.frameData(id);
    const vm = this.vmEngine.getVmById(id) as FrameVm | undefined;
    if (!data || data.type !== 'FRAME' || !vm) return false;
    const layout = frameLaneLayout(data.width, data.height, data.headerSide ?? 'top', data.lanes);
    const lane = layout?.laneRects[laneIndex];
    if (!lane) return false;
    let committed = false;
    this.editing.begin({
      widgetId: id,
      kernel: 'plain',
      nodeKey: `lane:${laneIndex}`,
      getRect: (): IRect => this.worldTitleRect(id, laneIndex),
      getContent: () => this.frameData(id)?.lanes?.[laneIndex] ?? '',
      style: this.titleStyle(data, lane.titleRect),
      plainCursor: 'end',
      onCommit: (text) => {
        const m = this.engine.getModelById(id);
        const cur = this.frameData(id);
        if (!m || !cur) return;
        const clean = clampSingleLineLabel(text, FRAME_LANE_TITLE_MAX_CHARS);
        const lanes = [...(cur.lanes ?? [])];
        if (laneIndex >= lanes.length || lanes[laneIndex] === clean) return;
        lanes[laneIndex] = clean;
        m.update({ lanes } as never);
        committed = true;
      },
      emptyTextPolicy: 'keep', // 空泳道名保留，不删泳道
      onEnter: () => vm.setEditingLane(laneIndex),
      onExit: (_isEmpty, meta) => this.finishEdit(vm, laneIndex, committed, meta),
      onPlainKeyDown: this.plainKeyDown,
    });
    this.myEditing = id;
    return true;
  }

  /** 退出标题编辑；commit=true 落库；false = Esc 丢弃（pending 不落库） */
  exitTitleEdit(commit: boolean): void {
    this.editing?.exitActive(commit ? undefined : { discard: true });
  }

  private readonly plainKeyDown = (e: PlainKeyEvent): boolean => {
    if (e.isComposing) return false; // 输入法合成中不抢键
    // 标题单行：Enter 恒提交退出（不做 Shift+Enter 换行，§4.10）
    if (e.key === 'Enter') {
      e.preventDefault();
      this.exitTitleEdit(true);
      return true;
    }
    // 编辑态 Cmd/Ctrl + ± = 缩放画布（treeNodeEditor 同款转发）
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
  };

  private finishEdit(
    vm: FrameVm | undefined,
    laneIndex: number | null,
    committed: boolean,
    meta: { discarded: boolean },
  ): void {
    this.myEditing = null;
    if (laneIndex === null) vm?.setTitleEditing(false);
    else vm?.setEditingLane(null);
    if (!meta.discarded && committed) this.history.stopCapturing(); // 一次编辑一步 undo
  }

  private localTitleRect(d: FrameData & IRect, laneIndex?: number): IRect {
    const side = d.headerSide ?? 'top';
    const layout = frameLaneLayout(d.width, d.height, side, d.lanes);
    if (!layout) return frameTitleRect(d.width, d.height, side);
    if (laneIndex === undefined) return layout.poolTitleRect;
    return layout.laneRects[laneIndex]?.titleRect ?? layout.poolTitleRect;
  }

  private worldTitleRect(id: string, laneIndex?: number): IRect {
    const d = this.frameData(id);
    if (!d) return { x: 0, y: 0, width: 0, height: 0 };
    const tr = this.localTitleRect(d, laneIndex);
    return { x: d.x + tr.x, y: d.y + tr.y, width: tr.width, height: tr.height };
  }

  private titleStyle(d: FrameData & IRect, rect: IRect): IPlainEditorStyle {
    return {
      fontSize: FRAME_TITLE_FONT,
      lineHeightPx: FRAME_TITLE_LINE_HEIGHT,
      color: resolveFrameTitleColor(d),
      // 底层标题已隐藏：透明底直接透出 PIXI 标题带与 0x0f172a@0.025 微灰 tint，
      // 不再用容器色补一块亮色矩形
      background: 'transparent',
      // 对齐画布 PIXI.Text 的 'normal' 字重（标题视觉规格不是 500）
      fontWeight: '400',
      paddingX: 0,
      paddingY: 0,
      maxWidth: rect.width,
    };
  }

  private frameData(id: string): (FrameData & IRect) | undefined {
    return this.engine.getModelById(id)?.toJSON() as (FrameData & IRect) | undefined;
  }
}
