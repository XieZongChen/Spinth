import type { IWidgetData, TemplateId } from '../../types';
import type { ITreeNodeSpec } from '../../types/tree';
import { genId } from '../../common/id';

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
    color: '#eff6ff',
    borderColor: '#93c5fd',
    borderWidth: 1.5,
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
    color: '#64748b',
    strokeWidth: 1.5,
    startArrow: 'none',
    endArrow: 'solid',
    ...extra,
  } as IWidgetData;
}

function flowchart(z: Z): IWidgetData[] {
  const start = shape(z, 'stadium', 60, 172, 120, 56, '<p><strong>发起申请</strong></p>', {
    color: '#eef2ff',
    borderColor: '#a5b4fc',
  });
  const submit = shape(
    z,
    'round-rect',
    260,
    164,
    168,
    72,
    '<p><strong>提交审批</strong></p><p>填写事由与金额</p>',
  );
  const decision = shape(
    z,
    'diamond',
    508,
    146,
    164,
    108,
    '<p><strong>金额 &gt; 1 万？</strong></p>',
    { color: '#fffbeb', borderColor: '#fcd34d' },
  );
  const approve = shape(
    z,
    'round-rect',
    760,
    76,
    156,
    72,
    '<p><strong>审批通过</strong></p><p>归档并触发放款</p>',
    { color: '#ecfdf5', borderColor: '#6ee7b7' },
  );
  const reject = shape(
    z,
    'round-rect',
    760,
    252,
    156,
    72,
    '<p><strong>驳回修改</strong></p><p>退回申请人补充</p>',
    { color: '#fef2f2', borderColor: '#fca5a5' },
  );
  return [
    start,
    submit,
    decision,
    approve,
    reject,
    { ...(wire(z, start.id!, submit.id!, 'right', 'left') as object), text: '<p></p>' },
    { ...(wire(z, submit.id!, decision.id!, 'right', 'left') as object), text: '<p></p>' },
    {
      ...(wire(z, decision.id!, approve.id!, 'top', 'left', { color: '#059669' }) as object),
      text: '<p>符合条件</p>',
    },
    {
      ...(wire(z, decision.id!, reject.id!, 'bottom', 'left', {
        color: '#dc2626',
        dashed: true,
      }) as object),
      text: '<p>退回重填</p>',
    },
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
