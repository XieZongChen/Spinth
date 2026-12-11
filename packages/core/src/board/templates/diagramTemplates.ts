import type { IWidgetData, TemplateId } from '../../types';
import { genId } from '../../utils/id';

type Z = () => string;

function line(
  z: Z,
  points: Array<[number, number]>,
  extra: Record<string, unknown> = {},
): IWidgetData {
  return {
    id: genId(),
    type: 'LINE',
    zOrder: z(),
    points,
    startArrow: 'none',
    endArrow: 'arrow',
    lineType: 'STRAIGHT',
    strokeWidth: 2,
    ...extra,
  } as IWidgetData;
}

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

function anchorLine(
  z: Z,
  start: string,
  end: string,
  extra: Record<string, unknown> = {},
): IWidgetData {
  return line(
    z,
    [
      [0, 0],
      [1, 1],
    ],
    {
      startNodeId: start,
      endNodeId: end,
      startJoin: 'right',
      endJoin: 'left',
      lineType: 'ELBOWED',
      ...extra,
    },
  );
}

function sequence(z: Z): IWidgetData[] {
  const lifelines = [
    { id: genId(), x: 180, label: '客户端' },
    { id: genId(), x: 500, label: '网关' },
    { id: genId(), x: 820, label: '订单服务' },
  ];
  const nodes: IWidgetData[] = lifelines.map((l) => ({
    id: l.id,
    type: 'LIFELINE',
    zOrder: z(),
    x: l.x,
    y: 100,
    width: 120,
    height: 380,
    label: l.label,
  })) as IWidgetData[];
  const activation = (id: string, x: number): IWidgetData =>
    ({ id, type: 'ACTIVATION', zOrder: z(), x, y: 220, width: 14, height: 100 }) as IWidgetData;
  nodes.push(
    activation(genId(), 243),
    {
      id: genId(),
      type: 'ACTIVATION',
      zOrder: z(),
      x: 563,
      y: 260,
      width: 14,
      height: 80,
    } as IWidgetData,
    line(
      z,
      [
        [240, 200],
        [540, 200],
      ],
      { text: '<p>HTTP 请求</p>', textSide: 'above' },
    ),
    line(
      z,
      [
        [560, 240],
        [850, 240],
      ],
      { text: '<p>创建订单</p>', textSide: 'above' },
    ),
    line(
      z,
      [
        [850, 300],
        [560, 300],
      ],
      { dashed: true, text: '<p>订单号</p>', textSide: 'above' },
    ),
    line(
      z,
      [
        [540, 340],
        [240, 340],
      ],
      { dashed: true, text: '<p>响应</p>', textSide: 'above' },
    ),
  );
  return nodes;
}

function umlEr(z: Z): IWidgetData[] {
  const users = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'entity',
    header: 'User',
    sections: ['PK id', 'name', 'email'],
    x: 100,
    y: 140,
    width: 200,
    height: 140,
  } as IWidgetData;
  const orders = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'entity',
    header: 'Order',
    sections: ['PK id', 'FK user_id', 'total'],
    x: 430,
    y: 120,
    width: 200,
    height: 160,
  } as IWidgetData;
  const items = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'class',
    header: 'OrderItem',
    sections: ['PK id', 'FK order_id', '+ subtotal()'],
    x: 760,
    y: 140,
    width: 210,
    height: 150,
  } as IWidgetData;
  return [
    users,
    orders,
    items,
    anchorLine(z, users.id!, orders.id!, { endArrow: 'er-many', startLabel: '1', endLabel: 'N' }),
    anchorLine(z, orders.id!, items.id!, { endArrow: 'diamond', startLabel: '1', endLabel: 'N' }),
  ];
}

function bpmn(z: Z): IWidgetData[] {
  const pool = {
    id: genId(),
    type: 'FRAME',
    zOrder: z(),
    title: '订单审批',
    headerSide: 'left',
    lanes: ['客户', '审批组'],
    x: 80,
    y: 120,
    width: 820,
    height: 360,
    color: '#f8fafc',
    borderColor: '#64748b',
    borderStyle: 'solid',
  } as IWidgetData;
  const start = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-start-event',
    x: 180,
    y: 230,
    width: 40,
    height: 40,
    parentId: pool.id,
  } as IWidgetData;
  const task = shape(z, 'round-rect', 320, 210, 180, 70, '<p>审批订单</p>', {
    badge: 'bpmn-user',
    parentId: pool.id,
  });
  const gateway = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-gateway-exclusive',
    x: 590,
    y: 220,
    width: 50,
    height: 50,
    parentId: pool.id,
  } as IWidgetData;
  const end = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-end-event',
    x: 760,
    y: 230,
    width: 40,
    height: 40,
    parentId: pool.id,
  } as IWidgetData;
  return [
    pool,
    start,
    task,
    gateway,
    end,
    anchorLine(z, start.id!, task.id!),
    anchorLine(z, task.id!, gateway.id!),
    anchorLine(z, gateway.id!, end.id!, { text: '<p>通过</p>' }),
  ];
}

export function buildDiagramTemplate(id: TemplateId, z: Z): IWidgetData[] | null {
  if (id === 'sequence') return sequence(z);
  if (id === 'uml-er') return umlEr(z);
  if (id === 'bpmn') return bpmn(z);
  return null;
}
