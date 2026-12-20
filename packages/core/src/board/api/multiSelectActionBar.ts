/**
 * 多选 ActionBar（docs/03-render-and-interaction/selection-and-transform.md）：
 * 「对齐与分布 ▾」收拢 + 公共样式交集。纯数据构建，不写文档；写回仍由
 * updateSelectedStyle 单事务完成（docs/01-architecture/overview.md）。
 */
import type { IActionBarItem, IActionBarOption } from '../../types';
import {
  LINE_PALETTE,
  SHAPE_BORDER_PALETTE,
  SHAPE_BORDER_WIDTH_OPTIONS,
  SHAPE_PALETTE,
  TEXT_COLOR_PALETTE,
  swatches,
} from '../../widgets/base/actionBarOptions';
import { FONT_SIZE_OPTIONS } from '../../widgets/text/textVm';
import { STICKY_COLOR_OPTIONS } from '../../widgets/sticky/stickyVm';
import type { IActionBarHost } from './boardHost';

type WidgetType = string;

const SHAPE_SET = new Set(['SHAPE', 'FRAME']);
const TEXT_CAPABLE = new Set(['SHAPE', 'STICKY', 'TEXT', 'LINE']);

const FONT_DEFAULTS: Record<string, string> = { SHAPE: '14', STICKY: '15', TEXT: '16', LINE: '12' };

function sameValue(values: string[]): string {
  if (values.length === 0) return '';
  return values.every((v) => v === values[0]) ? values[0]! : '';
}

function modelData(host: IActionBarHost, id: string): Record<string, unknown> | null {
  const data = host.engine?.getModelById(id)?.toJSON();
  return (data ?? null) as unknown as Record<string, unknown> | null;
}

function fieldValues(
  ids: string[],
  host: IActionBarHost,
  field: string,
  fallback: (type: WidgetType, data: Record<string, unknown>) => string,
): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const data = modelData(host, id);
    if (!data) return [];
    const raw = data[field];
    out.push(
      typeof raw === 'string' || typeof raw === 'number'
        ? String(raw)
        : fallback(String(data.type), data),
    );
  }
  return out;
}

function colorValues(ids: string[], host: IActionBarHost): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const data = modelData(host, id);
    if (!data) return [];
    const type = String(data.type);
    // 无填充优先于残留 color：SHAPE/FRAME 切无填充后 data.color 仍保留旧 hex
    if ((type === 'SHAPE' || type === 'FRAME') && data.fill === 'none') {
      out.push('none');
      continue;
    }
    if (typeof data.color === 'string') {
      out.push(data.color);
      continue;
    }
    out.push(
      type === 'STICKY' ? '#fff3b0' : type === 'SHAPE' || type === 'FRAME' ? '#e8f0fb' : '#1f2937',
    );
  }
  return out;
}

function colorItem(
  ids: string[],
  host: IActionBarHost,
  types: Set<WidgetType>,
): IActionBarItem | null {
  const all = (set: Set<string>): boolean => [...types].every((t) => set.has(t));
  let options: IActionBarOption[] | null = null;
  let label = '颜色';
  let icon = 'shape';
  if (all(new Set(['STICKY']))) {
    options = STICKY_COLOR_OPTIONS;
    label = '便签色';
    icon = 'sticky';
  } else if (all(SHAPE_SET)) {
    options = [...swatches(SHAPE_PALETTE), { id: 'none', label: '无填充', icon: 'border-none' }];
    label = '填充色';
  } else if (all(new Set(['SHAPE', 'STICKY', 'FRAME'])) && types.has('STICKY')) {
    options = swatches(SHAPE_PALETTE);
    label = '填充色';
  } else if (all(new Set(['LINE', 'PEN']))) {
    options = swatches(LINE_PALETTE);
    label = '线条色';
    icon = 'connector';
  }
  if (!options) return null;
  return {
    id: 'color',
    kind: 'popover',
    label,
    icon,
    group: 'style',
    value: sameValue(colorValues(ids, host)),
    options,
    allowCustomColor: true,
  };
}

function borderItem(
  ids: string[],
  host: IActionBarHost,
  types: Set<WidgetType>,
  id: string,
  label: string,
  icon: string,
  options: IActionBarOption[],
  field: string,
  fallback: string,
  allowCustomColor = false,
): IActionBarItem | null {
  if (![...types].every((t) => SHAPE_SET.has(t))) return null;
  return {
    id,
    kind: 'popover',
    label,
    icon,
    group: 'style',
    value: sameValue(fieldValues(ids, host, field, () => fallback)),
    options,
    ...(allowCustomColor ? { allowCustomColor: true } : {}),
  };
}

/** 多选 schema items（BoardActionBar 的 ids.length > 1 分支调用） */
export function buildMultiSelectItems(
  host: IActionBarHost,
  ids: string[],
  participants: number,
): IActionBarItem[] {
  const types = new Set(
    ids.map((id) => String(modelData(host, id)?.type ?? '')).filter((t) => t.length > 0),
  );
  const alignDisabled = participants < 2;
  const distDisabled = participants < 3;
  const items: IActionBarItem[] = [
    {
      id: 'alignDistribute',
      kind: 'popover',
      label: '对齐与分布',
      icon: 'obj-align-left',
      group: 'action',
      value: '',
      disabled: alignDisabled,
      options: [
        { id: 'align-left', label: '左对齐', icon: 'obj-align-left', disabled: alignDisabled },
        {
          id: 'align-hcenter',
          label: '水平居中对齐',
          icon: 'obj-align-hcenter',
          disabled: alignDisabled,
        },
        { id: 'align-right', label: '右对齐', icon: 'obj-align-right', disabled: alignDisabled },
        { id: 'align-top', label: '顶对齐', icon: 'obj-align-top', disabled: alignDisabled },
        {
          id: 'align-vcenter',
          label: '垂直居中对齐',
          icon: 'obj-align-vcenter',
          disabled: alignDisabled,
        },
        { id: 'align-bottom', label: '底对齐', icon: 'obj-align-bottom', disabled: alignDisabled },
        { id: 'dist-h', label: '横向分布', icon: 'obj-dist-h', disabled: distDisabled },
        { id: 'dist-v', label: '纵向分布', icon: 'obj-dist-v', disabled: distDisabled },
      ],
    },
  ];
  const g = host.group?.getGroupActionState() ?? { id: 'group' as const, disabled: true };
  items.push({
    id: g.id,
    kind: 'action',
    label: g.id === 'group' ? '编组' : '解组',
    icon: g.id === 'group' ? 'group' : 'ungroup',
    group: 'action',
    disabled: g.disabled,
  });

  // 模型缺失（桩/加载窗口）：只保留对齐与编组，不得把空能力集当「全类型支持」
  if (types.size === 0) return items;

  const color = colorItem(ids, host, types);
  if (color) items.push(color);
  const borderStyle = borderItem(
    ids,
    host,
    types,
    'borderStyle',
    '边框线型',
    'border-dashed',
    [
      { id: 'solid', label: '实线', icon: 'border-solid' },
      { id: 'dashed', label: '虚线', icon: 'border-dashed' },
      { id: 'none', label: '无边框', icon: 'border-none' },
    ],
    'borderStyle',
    'solid',
  );
  if (borderStyle) items.push(borderStyle);
  const borderColor = borderItem(
    ids,
    host,
    types,
    'borderColor',
    '边框色',
    'border-solid',
    swatches(SHAPE_BORDER_PALETTE),
    'borderColor',
    '#cbd5e1',
    true,
  );
  if (borderColor) items.push(borderColor);
  const borderWidth = borderItem(
    ids,
    host,
    types,
    'borderWidth',
    '边框宽',
    'line-width-2',
    SHAPE_BORDER_WIDTH_OPTIONS,
    'borderWidth',
    '1',
  );
  if (borderWidth) items.push(borderWidth);

  if ([...types].every((t) => TEXT_CAPABLE.has(t))) {
    items.push({
      id: 'fontSize',
      kind: 'popover',
      label: '字号',
      icon: 'text',
      group: 'text',
      value: sameValue(fieldValues(ids, host, 'fontSize', (type) => FONT_DEFAULTS[type] ?? '14')),
      options: FONT_SIZE_OPTIONS,
    });
    items.push({
      id: 'textColor',
      kind: 'popover',
      label: '文字色',
      icon: 'text',
      group: 'text',
      value: sameValue(fieldValues(ids, host, 'textColor', () => '#1f2937')),
      options: swatches(TEXT_COLOR_PALETTE),
      allowCustomColor: true,
    });
  }
  return items;
}
