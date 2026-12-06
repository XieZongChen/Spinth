import { z } from 'zod';
import { BaseModel } from '../../base/baseModel';
import { CompartmentSchema, type CompartmentData, WIDGET_REGISTRY } from '../../types';
import type { IRect } from '../../common/geometry';
import type { DataProcessor } from '../../platform/dataEngine/dataProcessor';
import type { IWidgetCapabilities } from '../../types';

/** 分栏控件数据层（docs/04-widgets-and-diagrams/uml-class-and-er.md）：schema 与校验同源，几何走 yRect。
 *  Model 校验面补 rect 四键（update 时 RECT_KEYS 已分流，不会被写入 yData），
 *  避免新增跨类型断言。 */
const ModelSchema = CompartmentSchema.extend({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

export class CompartmentModel extends BaseModel<CompartmentData & IRect> {
  readonly capabilities: IWidgetCapabilities = WIDGET_REGISTRY.COMPARTMENT.capabilities;

  protected readonly schema = ModelSchema;

  constructor(processor: DataProcessor) {
    super(processor);
  }
}
