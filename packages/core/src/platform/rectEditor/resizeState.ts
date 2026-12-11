import type { IRect } from '../../common/geometry';
import type { HandleDir } from './resizeMath';

/** 单选缩放会话状态（从 RectEditorService 拆出，守 400 行）。 */
export interface ResizeState {
  vmId: string;
  dir: HandleDir;
  start: IRect;
  /** 最近一帧的目标矩形（松手落库用它，禁止从视觉反推） */
  lastNext: IRect;
  startRotation: number;
  ratio?: number;
  pointerId: number | undefined;
}
