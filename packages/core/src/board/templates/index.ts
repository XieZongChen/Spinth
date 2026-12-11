import type { IWidgetData, TemplateId } from '../../types';
import { buildBasicTemplate } from './basicTemplates';
import { buildDiagramTemplate } from './diagramTemplates';

/** 6 套模板纯数据工厂：动态 import 唯一入口；zOrder 回调保持引擎全局序。 */
export function buildTemplateWidgets(id: TemplateId, nextZ: () => string): IWidgetData[] {
  return buildBasicTemplate(id, nextZ) ?? buildDiagramTemplate(id, nextZ) ?? [];
}
