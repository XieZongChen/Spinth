import type { Observable } from 'rxjs';
import { Disposable } from '../../base/disposable';
import type { IDragCommit, IEditingService, ISelectorService } from '../../types';
import {
  createDuplicateState,
  noteSelection,
  recordClone,
  recordDragAfterClone,
  resetDuplicateState,
  stepForDuplicate,
  type IDuplicateState,
  type IDuplicateStep,
} from './duplicateStep';

/** 克隆端口（ClipboardService 的窄投影；单测免真剪贴板） */
export interface IClipboardClonePort {
  cloneByOffset(ids: string[], dx: number, dy: number): string[];
}

/** 复写编排所需的变换提交端口（RectEditorService 的窄投影；单测可省略） */
export interface IDuplicateTransformPort {
  readonly resizeCommitted$?: Observable<unknown>;
  readonly rotateCommitted$?: Observable<unknown>;
}

/**
 * 复写编排（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 持有智能等距状态；写库交给 ClipboardService 的单一克隆内核。
 * 拖拽 / 缩放 / 旋转提交与编辑会话由本服务自订阅收口，命令层显式重置其余非连拍写操作
 * ——不订阅 widgetsChanged$（克隆自身会触发）。
 */
export class DuplicateService extends Disposable {
  private state: IDuplicateState = createDuplicateState();

  constructor(
    private readonly clipboard: IClipboardClonePort,
    private readonly selector: Pick<ISelectorService, 'selected$'> & {
      readonly dragCommitted$?: Observable<IDragCommit>;
    },
    private readonly editingService?: Pick<IEditingService, 'session$'>,
    private readonly rectEditor?: IDuplicateTransformPort,
  ) {
    super();
  }

  initialize(): void {
    const reset = (): void => this.reset();
    const sel = this.selector;
    const ed = this.rectEditor;
    this.addDisposable(
      sel.selected$.subscribe((ids) => {
        this.state = noteSelection(this.state, ids);
      }),
    );
    // 不过滤 (0, 0) 零位移：非副本拖回原位同样需要重置步进记忆
    if (sel.dragCommitted$) {
      this.addDisposable(
        sel.dragCommitted$.subscribe(({ ids, dx, dy }) => this.onDragCommitted(ids, dx, dy)),
      );
    }
    for (const s of [this.editingService?.session$, ed?.resizeCommitted$, ed?.rotateCommitted$]) {
      if (s) this.addDisposable(s.subscribe(reset));
    }
  }

  /** 当前下一步位移（单测/调试读取） */
  get step(): IDuplicateStep {
    return stepForDuplicate(this.state);
  }

  /** Cmd+D / 右键「创建副本」：返回新副本 id（空选区/克隆失败 = []） */
  duplicateSelected(): string[] {
    const selected = this.selector.selected$.value;
    if (selected.length === 0) return [];
    const step = stepForDuplicate(this.state);
    const newIds = this.clipboard.cloneByOffset(selected, step.dx, step.dy);
    if (newIds.length === 0) return [];
    // cloneByOffset 会先 setSelected(newIds)（订阅已重置过），此处再记本次克隆
    this.state = recordClone(this.state, newIds, step);
    return newIds;
  }

  /** 元素拖拽落库：拖动副本集 → 记忆间距；非副本（含零位移）→ 重置 */
  onDragCommitted(ids: string[], dx: number, dy: number): void {
    this.state = recordDragAfterClone(this.state, ids, this.selector.selected$.value, dx, dy);
  }

  /** 外部克隆（Alt+拖拽落库）记入等距状态；零位移不污染默认步长 */
  recordExternalClone(newIds: string[], dx: number, dy: number): void {
    if (newIds.length === 0 || (dx === 0 && dy === 0)) return;
    this.state = recordClone(this.state, newIds, { dx, dy });
  }

  /** 撤销/删除/样式/几何/编辑等非连拍动作的显式重置 */
  reset(): void {
    this.state = resetDuplicateState();
  }
}
