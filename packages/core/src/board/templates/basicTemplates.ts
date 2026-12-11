import type { IWidgetData, TemplateId } from '../../types';
import type { ITreeNodeSpec } from '../../types/tree';
import { genId } from '../../utils/id';

type Z = () => string;

function shape(
  z: Z,
  shapeType: string,
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  extra: Record<string, unknown> = {},
): IWidgetData {
  return {
    id: genId(),
    type: 'SHAPE',
    zOrder: z(),
    shapeType,
    x,
    y,
    width,
    height,
    text,
    color: '#e8f0fb',
    borderColor: '#1f2937',
    ...extra,
  } as IWidgetData;
}

function wire(
  z: Z,
  startNodeId: string,
  endNodeId: string,
  startJoin: string,
  endJoin: string,
  extra: Record<string, unknown> = {},
): IWidgetData {
  return {
    id: genId(),
    type: 'LINE',
    zOrder: z(),
    points: [
      [0, 0],
      [1, 1],
    ],
    startNodeId,
    endNodeId,
    startJoin,
    endJoin,
    lineType: 'ELBOWED',
    ...extra,
  } as IWidgetData;
}

function flowchart(z: Z): IWidgetData[] {
  const start = shape(z, 'stadium', 80, 140, 120, 60, '<p>开始</p>');
  const submit = shape(z, 'rect', 260, 140, 140, 60, '<p>提交审批</p>');
  const decision = shape(z, 'diamond', 460, 120, 150, 100, '<p>金额 &gt; 1 万？</p>');
  const approve = shape(z, 'round-rect', 680, 50, 130, 60, '<p>通过</p>', { color: '#d1fae5' });
  const reject = shape(z, 'round-rect', 680, 230, 130, 60, '<p>驳回</p>', { color: '#fee2e2' });
  return [
    start,
    submit,
    decision,
    approve,
    reject,
    { ...(wire(z, start.id!, submit.id!, 'right', 'left') as object), text: '<p></p>' },
    { ...(wire(z, submit.id!, decision.id!, 'right', 'left') as object), text: '<p></p>' },
    { ...(wire(z, decision.id!, approve.id!, 'right', 'left') as object), text: '<p>是</p>' },
    { ...(wire(z, decision.id!, reject.id!, 'right', 'left') as object), text: '<p>否</p>' },
  ] as IWidgetData[];
}

const mindRoot: ITreeNodeSpec = {
  text: '产品规划',
  children: [
    {
      text: '用户研究',
      direction: 'left',
      children: [{ text: '访谈' }, { text: '问卷' }],
    },
    { text: '功能设计', children: [{ text: '流程' }, { text: '原型' }] },
    { text: '技术方案', direction: 'right', children: [{ text: '架构' }, { text: '风险' }] },
  ],
};

const orgRoot: ITreeNodeSpec = {
  text: 'CEO',
  children: [
    { text: '产品', children: [{ text: '产品组' }, { text: '设计组' }] },
    { text: '研发', children: [{ text: '前端组' }, { text: '后端组' }] },
    { text: '设计', children: [{ text: '品牌组' }] },
  ],
};

export function buildBasicTemplate(id: TemplateId, z: Z): IWidgetData[] | null {
  if (id === 'flowchart') return flowchart(z);
  if (id === 'mindmap') {
    return [
      {
        id: genId(),
        type: 'MIND_MAP',
        zOrder: z(),
        x: 300,
        y: 200,
        width: 700,
        height: 450,
        root: mindRoot,
        orientation: 'horizontal',
      } as IWidgetData,
    ];
  }
  if (id === 'orgchart') {
    return [
      {
        id: genId(),
        type: 'ORG_CHART',
        zOrder: z(),
        x: 360,
        y: 120,
        width: 560,
        height: 420,
        root: orgRoot,
      } as IWidgetData,
    ];
  }
  return null;
}
