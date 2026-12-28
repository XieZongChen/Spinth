import { defineWidgetModel } from '../../traits/widgetModelTrait';

/** 容器控件数据层（docs/04-widgets-and-diagrams/containers-and-frames.md）：schema 与校验同源，几何走 yRect */
export class FrameModel extends defineWidgetModel('FRAME') {}
