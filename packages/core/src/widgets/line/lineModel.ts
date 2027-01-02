import * as Y from 'yjs';
import { z } from 'zod';
import { BaseModel } from '../../base/baseModel';
import { LineSchema, type LineData } from '../../types';
import type { IRect } from '../../common/geometry';
import type { DataProcessor } from '../../base/dataProcessor';
import { WIDGET_REGISTRY } from '../../types';
import type { IWidgetCapabilities } from '../../types';

/** 连接线数据层：points 数组整体写（update 走全量 points 替换） */
export class LineModel extends BaseModel<LineData & IRect> {
  readonly capabilities: IWidgetCapabilities = WIDGET_REGISTRY.LINE.capabilities; // 注册表单源

  /** schema 只描述样式字段（几何在 yRect，parse 会 strip 掉），cast 仅弥合输出类型 */
  protected readonly schema = LineSchema as unknown as z.ZodType<LineData & IRect>;

  constructor(processor: DataProcessor) {
    super(processor);
  }

  /**
   * 损坏条目隔离：schema 清洗会删除非法字段；points 是 LINE 的必需字段，清洗后
   * 仍缺失说明该记录不可渲染/命中/路由。这里直接拒绝建模（抛错交给 DataEngine
   * 记入隔离区并跳过），不做数据修补或兼容转换，单个坏记录不得拖垮画板初始化。
   */
  override initializeY(yData: Y.Map<unknown>): void {
    super.initializeY(yData);
    if (yData.get('points') === undefined) {
      throw new Error('[LineModel] 缺少合法 points（按损坏条目隔离）');
    }
  }
}
