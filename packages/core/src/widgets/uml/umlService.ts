import { BehaviorSubject } from 'rxjs';
import { Disposable } from '../../base/disposable';
import type { FrameService } from '../frame/frameService';
import type { LineService } from '../line/lineService';
import type { ILineDrawPolicy } from '../line/anchor/lineAxisAnchor';
import type { CompartmentService } from '../compartment/compartmentService';
import type {
  IDataEngineService,
  IHistoryService,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
} from '../../types';
import {
  UML_DEFAULT_KIND,
  UML_DRAW_POLICIES,
  UML_PACKAGE_PRESET,
  isUmlElementKind,
  isUmlKind,
  isUmlRelationKind,
  type UmlKind,
} from './umlOptions';
import { UmlCompartmentCreateService } from './umlCompartmentCreateService';

type UmlFrame = Pick<FrameService, 'handlers' | 'createPreset'>;
type UmlLine = Pick<LineService, 'drawHandlers' | 'drawPolicyProbe'>;

/**
 * UML / ER 工具（docs/04-widgets-and-diagrams/uml-class-and-er.md）：一个 CursorMode（'uml'）对应 4 种图元 + 10 种
 * 关系。本服务是 'uml' 模式的唯一指针注册者，事件到达时按 kind 转发：
 * class/interface/entity → 自有 COMPARTMENT 创建手势；package → FRAME 手势 + 预设；
 * 关系 → LINE 拉线管线 + 预设。离开模式或切种类清 FRAME 预设，防污染容器工具。
 */
export class UmlService extends Disposable {
  private kind: UmlKind = UML_DEFAULT_KIND;
  readonly kind$ = new BehaviorSubject<UmlKind>(UML_DEFAULT_KIND);
  private readonly compartmentTool: UmlCompartmentCreateService;
  private readonly prevProbe: (() => ILineDrawPolicy | undefined) | null;
  private readonly probe: () => ILineDrawPolicy | undefined;

  constructor(
    private readonly viewport: IViewportService,
    engine: IDataEngineService,
    history: IHistoryService,
    selector: ISelectorService,
    compartment: CompartmentService,
    private readonly frame: UmlFrame | null,
    private readonly line: UmlLine | null,
  ) {
    super();
    this.compartmentTool = new UmlCompartmentCreateService(
      viewport,
      engine,
      history,
      selector,
      compartment,
    );
    this.prevProbe = line?.drawPolicyProbe ?? null;
    this.probe = () => {
      if (this.viewport.cursorMode$.value !== 'uml') return this.prevProbe?.();
      return isUmlRelationKind(this.kind) ? UML_DRAW_POLICIES[this.kind] : undefined;
    };
    if (line) line.drawPolicyProbe = this.probe;
    this.targetOf(this.kind);
    this.addDisposable(() => {
      if (this.line && this.line.drawPolicyProbe === this.probe) {
        this.line.drawPolicyProbe = this.prevProbe;
      }
      this.clearOwnedFramePreset();
    });
  }

  get currentKind(): UmlKind {
    return this.kind;
  }

  setKind(kind: string): void {
    if (!isUmlKind(kind) || kind === this.kind) return;
    this.kind = kind;
    this.kind$.next(kind);
    this.targetOf(kind);
  }

  bindGridSnap(probe: () => boolean): void {
    this.compartmentTool.bindGridSnap(probe);
  }

  /** 只清自己写入的 package 预设；sequence 片段 / 外部预设不能被误杀 */
  private clearOwnedFramePreset(): void {
    if (this.frame?.createPreset === UML_PACKAGE_PRESET) {
      this.frame.createPreset = null;
    }
  }

  private targetOf(kind: UmlKind): IPointerHandlers {
    if (kind === 'package') {
      if (this.frame) this.frame.createPreset = UML_PACKAGE_PRESET;
      return this.frame?.handlers ?? {};
    }
    this.clearOwnedFramePreset();
    if (isUmlElementKind(kind)) {
      this.compartmentTool.setKind(kind);
      return this.compartmentTool.handlers;
    }
    return this.line?.drawHandlers ?? {};
  }

  readonly handlers: IPointerHandlers = {
    onPointerDown: (e) => this.targetOf(this.kind).onPointerDown?.(e),
    onPointerMove: (e) => this.targetOf(this.kind).onPointerMove?.(e),
    onPointerUp: (e) => this.targetOf(this.kind).onPointerUp?.(e),
    onPointerUpOutside: (e) => this.targetOf(this.kind).onPointerUpOutside?.(e),
    onPointerCancel: (e) => this.targetOf(this.kind).onPointerCancel?.(e),
    onRightClick: (e) => this.targetOf(this.kind).onRightClick?.(e),
  };

  initialize(): void {
    this.viewport.registerGlobalEventListener('uml', this.handlers);
    const modeSub = this.viewport.cursorMode$.subscribe((mode) => {
      if (mode !== 'uml') this.clearOwnedFramePreset();
    });
    this.addDisposable(() => modeSub.unsubscribe());
  }
}
