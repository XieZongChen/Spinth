import { defineWidgetModel } from '../../traits/widgetModelTrait';

/** 矩形控件数据层（docs/04-widgets-and-diagrams/widget-system.md）：schema 与校验同源，几何走 yRect */
export class ShapeModel extends defineWidgetModel('SHAPE') {}
