import * as Y from 'yjs';
import { z } from 'zod';
import { BaseModel } from '../../base/baseModel';
import { REPAIR_ORIGIN } from '../../base/dataProcessor';
import { LineSchema, type LineData } from '../../types';
import type { IRect } from '../../common/geometry';
import type { DataProcessor } from '../../base/dataProcessor';
import { WIDGET_REGISTRY } from '../../types';
import type { IWidgetCapabilities } from '../../types';
import { normalizeLinePoints } from './linePoints';

/** 连接线数据层：points 数组整体写（update 走全量 points 替换） */
export class LineModel extends BaseModel<LineData & IRect> {
  readonly capabilities: IWidgetCapabilities = WIDGET_REGISTRY.LINE.capabilities; // 注册表单源

  /** schema 只描述样式字段（几何在 yRect，parse 会 strip 掉），cast 仅弥合输出类型 */
  protected readonly schema = LineSchema as unknown as z.ZodType<LineData & IRect>;

  constructor(processor: DataProcessor) {
    super(processor);
  }

  /**
   * 旧/损坏 LINE 的 points 自愈：schema 清洗会删掉非法 points，缺 points 的线在
   * 渲染/包围盒/路由处会在 undefined 上取数组方法导致画板初始化失败。恢复时把
   * 缺失或非法 points 收敛为合法数组（尽量保留仍有限的点对），旧 Y.Array 形态
   * 由 schema 放行、原样保留。
   */
  override initializeY(yData: Y.Map<unknown>): void {
    const rawPoints = yData.get('points');
    super.initializeY(yData);
    if (yData.get('points') !== undefined) return;
    const repaired = normalizeLinePoints(rawPoints);
    this.processor.transact(() => yData.set('points', repaired), REPAIR_ORIGIN);
  }
}
