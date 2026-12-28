import { defineWidgetModel } from '../../traits/widgetModelTrait';

/** 生命线控件数据层（docs/04-widgets-and-diagrams/sequence-diagram.md）：schema 与校验同源，几何走 yRect */
export class LifelineModel extends defineWidgetModel('LIFELINE') {}
