import { Disposable, type IDisposable } from '../../base/disposable';
import type { IPoint } from '../../common/geometry';
import type {
  GestureDownHandler,
  IGestureArbiterReader,
  IGestureArbiterRegistrar,
} from '../../types';

interface IGestureEntry {
  readonly priority: number;
  readonly seq: number;
  readonly handler: GestureDownHandler;
}

/**
 * 画布指针按下手势仲裁器：
 * 按优先级降序（同优先级按注册先后稳定排序）分发指针按下事件，
 * 首个返回 true 的处理器短路后续低优先级处理器。
 */
export class GestureArbiterService
  extends Disposable
  implements IGestureArbiterRegistrar, IGestureArbiterReader
{
  private entries: IGestureEntry[] = [];
  private nextSeq = 0;

  register(priority: number, handler: GestureDownHandler): IDisposable {
    const entry: IGestureEntry = { priority, seq: this.nextSeq++, handler };
    this.entries.push(entry);
    this.entries.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
    return {
      dispose: () => {
        const idx = this.entries.indexOf(entry);
        if (idx !== -1) this.entries.splice(idx, 1);
      },
    };
  }

  handlePointerDown(world: IPoint): boolean {
    for (const entry of this.entries) {
      if (entry.handler(world)) return true;
    }
    return false;
  }

  override dispose(): void {
    super.dispose();
    this.entries = [];
  }
}
