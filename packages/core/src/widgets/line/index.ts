/**
 * 连线控件公共出口（供时序图等跨控件域消费，避免深层直引 line/anchor/* 与 line/route/* 内部模块）。
 */
export type { LineService } from './lineService';
export {
  DIVIDER_POLICY,
  MESSAGE_ASYNC_POLICY,
  MESSAGE_RETURN_POLICY,
  MESSAGE_SYNC_POLICY,
  axisAnchorPoint,
  axisAnchorWithInset,
  axisPortFor,
  isAxisHost,
  normalizeMessageJoins,
} from './anchor/lineAxisAnchor';
export { axisMessageKind } from './anchor/lineAxisMessage';
export { rewirePortsAfterResize, rewiredPorts } from './anchor/lineAxisResize';
export { nodeAnchorPoint } from './route/lineGeometry';
export { hitWidget } from './route/lineHitTest';
export { r2 } from './route/lineMath';
export { collectLineDatas } from './route/lineSelfLoopSpan';
