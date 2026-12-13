import type { z } from 'zod';
import { BaseModel } from '../../base/baseModel';
import type { IRect } from '../../common/geometry';
import type { DataProcessor } from '../../platform/dataEngine/dataProcessor';
import { WIDGET_REGISTRY, type IWidgetCapabilities, type IWidgetData } from '../../types';

type RegistryKey = keyof typeof WIDGET_REGISTRY;
type SchemaOf<K extends RegistryKey> = (typeof WIDGET_REGISTRY)[K]['schema'];
type ModelData<K extends RegistryKey> = z.infer<SchemaOf<K>> & IRect & IWidgetData;

/** 声明式 Model 工厂：capabilities/schema 从 WIDGET_REGISTRY 单源取；
 *  schema 的 rect 输出类型适配只在这里做一次（Model 文件不再手写 cast）。 */
export function defineWidgetModel<K extends RegistryKey>(type: K) {
  return class Model extends BaseModel<ModelData<K>> {
    readonly capabilities: IWidgetCapabilities = WIDGET_REGISTRY[type].capabilities;
    protected readonly schema = WIDGET_REGISTRY[type].schema as unknown as z.ZodType<ModelData<K>>;
    constructor(processor: DataProcessor) {
      super(processor);
    }
  };
}
