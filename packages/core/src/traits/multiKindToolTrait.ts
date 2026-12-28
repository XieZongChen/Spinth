import { BehaviorSubject } from 'rxjs';
import { Disposable } from '../base/disposable';
import type { IHostGeom } from '../common/geometry';
import type {
  CursorMode,
  FrameData,
  ILineDrawPolicy,
  IPointerHandlers,
  IViewportService,
  SmartFlowResolver,
} from '../types';

type FramePreset = () => Partial<FrameData>;

/** 多图元工具对容器服务的窄结构化宿主契约（零 widgets/ 依赖） */
export interface IMultiKindFrameHost {
  readonly handlers: IPointerHandlers;
  createPreset: FramePreset | null;
}

/** 多图元工具对连线服务的窄结构化宿主契约（零 widgets/ 依赖） */
export interface IMultiKindLineHost {
  readonly drawHandlers: IPointerHandlers;
  drawPolicyProbe: (() => ILineDrawPolicy | undefined) | null;
  reattach?(hostId: string, geom: IHostGeom): void;
  smartFlowResolver?: SmartFlowResolver | null;
}

/**
 * 多图元工具基类（BPMN/UML/Sequence）：kind 状态、handlers 六路转发、
 * FRAME preset 归属、line.drawPolicyProbe 的链式挂载/按引用还原。
 * 事件到达与 setKind 都先 syncTarget——preset 与子工具 kind 同步是语义。
 */
export abstract class MultiKindToolTrait<K extends string> extends Disposable {
  private kindState: K;
  readonly kind$: BehaviorSubject<K>;
  readonly handlers: IPointerHandlers;
  private ownedFramePreset: FramePreset | null = null;
  private prevProbe: (() => ILineDrawPolicy | undefined) | null = null;
  private installedProbe: (() => ILineDrawPolicy | undefined) | null = null;

  protected constructor(
    private readonly mode: CursorMode,
    defaultKind: K,
    protected readonly viewport: IViewportService,
    protected readonly frame: IMultiKindFrameHost | null,
    protected readonly line: IMultiKindLineHost | null,
  ) {
    super();
    this.kindState = defaultKind;
    this.kind$ = new BehaviorSubject<K>(defaultKind);
    this.handlers = {
      onPointerDown: (e) => this.syncTarget().onPointerDown?.(e),
      onPointerMove: (e) => this.syncTarget().onPointerMove?.(e),
      onPointerUp: (e) => this.syncTarget().onPointerUp?.(e),
      onPointerUpOutside: (e) => this.syncTarget().onPointerUpOutside?.(e),
      onPointerCancel: (e) => this.syncTarget().onPointerCancel?.(e),
      onRightClick: (e) => this.syncTarget().onRightClick?.(e),
    };
    this.addDisposable(() => this.clearOwnedFramePreset());
  }

  get currentKind(): K {
    return this.kindState;
  }

  /** 工具坞写入口：非法值/同值忽略；preset 与子工具 kind 立即同步 */
  setKind(kind: string): void {
    if (!this.isKind(kind) || kind === this.kindState) return;
    this.kindState = kind;
    this.kind$.next(kind);
    this.syncTarget();
  }

  protected abstract isKind(value: string): value is K;
  protected abstract resolveTarget(kind: K): IPointerHandlers;

  /** 子类声明该 kind 要挂的 FRAME 预设；null = 清掉自己写入的预设 */
  protected resolvePreset(_kind: K): FramePreset | null {
    return null;
  }

  /** 离开本工具模式时的额外收尾（基类已清 preset） */
  protected onModeExit(): void {}

  /** 子类在子工具构造完成后调用一次；resolveTarget 依赖这些字段 */
  protected syncTarget(): IPointerHandlers {
    const preset = this.resolvePreset(this.kindState);
    if (preset && this.frame) {
      this.frame.createPreset = preset;
      this.ownedFramePreset = preset;
    } else {
      this.clearOwnedFramePreset();
    }
    return this.resolveTarget(this.kindState);
  }

  /** 安装 drawPolicyProbe：保存上一层，dispose 时仅按引用还原自己装的那层 */
  protected attachDrawPolicyProbe(
    make: (prev: (() => ILineDrawPolicy | undefined) | null) => () => ILineDrawPolicy | undefined,
  ): void {
    if (!this.line) return;
    this.prevProbe = this.line.drawPolicyProbe ?? null;
    this.installedProbe = make(this.prevProbe);
    this.line.drawPolicyProbe = this.installedProbe;
    this.addDisposable(() => {
      if (this.line && this.line.drawPolicyProbe === this.installedProbe) {
        this.line.drawPolicyProbe = this.prevProbe;
      }
    });
  }

  initialize(): void {
    this.viewport.registerGlobalEventListener(this.mode, this.handlers);
    const modeSub = this.viewport.cursorMode$.subscribe((mode) => {
      if (mode === this.mode) return;
      this.clearOwnedFramePreset();
      this.onModeExit();
    });
    this.addDisposable(() => modeSub.unsubscribe());
  }

  private clearOwnedFramePreset(): void {
    if (this.frame && this.ownedFramePreset && this.frame.createPreset === this.ownedFramePreset) {
      this.frame.createPreset = null;
    }
    this.ownedFramePreset = null;
  }
}
