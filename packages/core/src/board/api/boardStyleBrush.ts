import { BehaviorSubject } from 'rxjs';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
} from '../../types';
import { filterUnlockedIds } from '../../platform/selector/lockOps';
import { isHollowFill } from '../../traits/styleableTrait';
import {
  extractStyleBrush,
  filterStylePatchForType,
  type IStyleBrush,
} from '../../platform/clipboard/styleBrush';

/** 格式刷内存态与批量粘贴（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 *  只持有最近一次单选提取的样式，不持久化、不进入 Yjs。 */
export class BoardStyleBrush {
  readonly hasStyleBrush$ = new BehaviorSubject(false);
  private brush: IStyleBrush | null = null;

  constructor(
    private engine: IDataEngineService,
    private selector: ISelectorService,
    private viewport: IViewportService,
    private history: IHistoryService,
  ) {}

  get hasStyleBrush(): boolean {
    return this.brush !== null;
  }

  /** 只读态允许复制（不写文档）；仅单选。 */
  copyStyleFromSelected(): boolean {
    const ids = this.selector.selected$.value;
    if (ids.length !== 1) return false;
    const brush = extractStyleBrush(this.engine.getModelById(ids[0]!)?.toJSON());
    if (!brush) return false;
    this.brush = brush;
    this.hasStyleBrush$.next(true);
    return true;
  }

  /** 批量粘贴：跳过锁定目标、按目标类型过滤、单事务 + 一次撤销。 */
  pasteStyleToSelected(): boolean {
    if (!this.viewport.editable$.value || !this.brush) return false;
    const ids = filterUnlockedIds(this.engine, this.selector.selected$.value);
    if (ids.length === 0) return false;
    const writes: Array<{ id: string; patch: Record<string, unknown> }> = [];
    for (const id of ids) {
      const model = this.engine.getModelById(id);
      if (!model) continue;
      const data = model.toJSON() as unknown as { type: string; fill?: string; color?: unknown };
      const patch = filterStylePatchForType(this.brush, data.type as never);
      if (Object.keys(patch).length === 0) continue;
      if (isHollowFill(data) && typeof patch.color === 'string' && patch.fill === undefined) {
        patch.fill = 'solid';
      }
      writes.push({ id, patch });
    }
    if (writes.length === 0) return false;
    this.engine.transact(() => {
      for (const w of writes) this.engine.getModelById(w.id)?.update(w.patch as never);
    });
    this.history.stopCapturing();
    return true;
  }
}
