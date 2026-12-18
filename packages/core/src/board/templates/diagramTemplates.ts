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
  const client = lifelines[0]!;
  const gateway = lifelines[1]!;
  const order = lifelines[2]!;
  const axis = (l: (typeof lifelines)[number]): number => l.x + 60;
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
  const activation = (lifelineId: string, x: number, y: number, height: number): IWidgetData =>
    ({
      id: genId(),
      type: 'ACTIVATION',
      zOrder: z(),
      lifelineId,
      x,
      y,
      width: 14,
      height,
    }) as IWidgetData;
  nodes.push(
    activation(gateway.id, axis(gateway) - 7, 200, 160),
    activation(order.id, axis(order) - 7, 245, 70),
  );
  const message = (
    start: (typeof lifelines)[number],
    end: (typeof lifelines)[number],
    y: number,
    extra: Record<string, unknown> = {},
  ): IWidgetData => {
    const port = Number(((y - 136) / 344).toFixed(4));
    const forward = axis(start) < axis(end);
    return line(
      z,
      [
        [axis(start), y],
        [axis(end), y],
      ],
      {
        startNodeId: start.id,
        endNodeId: end.id,
        startJoin: forward ? 'right' : 'left',
        endJoin: forward ? 'left' : 'right',
        startPort: port,
        endPort: port,
        lineType: 'STRAIGHT',
        ...extra,
      },
    );
  };
  nodes.push(
    message(client, gateway, 200, { text: '<p>HTTP 请求</p>', textSide: 'above' }),
    message(gateway, order, 245, { text: '<p>创建订单</p>', textSide: 'above' }),
    message(order, gateway, 315, {
      dashed: true,
      text: '<p>订单号</p>',
      textSide: 'above',
    }),
    message(gateway, client, 360, { dashed: true, text: '<p>响应</p>', textSide: 'above' }),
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
    sections: ['PK id: int\nname: string\nemail: string'],
    x: 100,
    y: 140,
    width: 200,
    height: 136,
  } as IWidgetData;
  const orders = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'entity',
    header: 'Order',
    sections: ['PK id: int\nFK user_id: int\ntotal: decimal'],
    x: 430,
    y: 130,
    width: 200,
    height: 136,
  } as IWidgetData;
  const items = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'class',
    header: 'OrderItem',
    sections: ['+ id: int\n+ order_id: int\n+ price: decimal', '+ subtotal(): decimal'],
    x: 760,
    y: 130,
    width: 210,
    height: 156,
  } as IWidgetData;
  return [
    users,
    orders,
    items,
    anchorLine(z, users.id!, orders.id!, { endArrow: 'er-many', startLabel: '1', endLabel: 'N' }),
    anchorLine(z, orders.id!, items.id!, {
      endArrow: 'diamond',
      startLabel: '1',
      endLabel: 'N',
    }),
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
    width: 960,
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
    label: '开始',
    x: 290,
    y: 190,
    width: 40,
    height: 40,
    parentId: pool.id,
  } as IWidgetData;
  const submit = shape(z, 'round-rect', 390, 180, 160, 60, '<p>提交订单</p>', {
    badge: 'bpmn-user',
    parentId: pool.id,
  });
  const approve = shape(z, 'round-rect', 590, 360, 160, 60, '<p>审批订单</p>', {
    badge: 'bpmn-user',
    parentId: pool.id,
  });
  const gateway = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-gateway-exclusive',
    x: 800,
    y: 365,
    width: 50,
    height: 50,
    parentId: pool.id,
  } as IWidgetData;
  const end = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-end-event',
    label: '通过',
    x: 920,
    y: 370,
    width: 40,
    height: 40,
    parentId: pool.id,
  } as IWidgetData;
  return [
    pool,
    start,
    submit,
    approve,
    gateway,
    end,
    anchorLine(z, start.id!, submit.id!),
    anchorLine(z, submit.id!, approve.id!, { startJoin: 'bottom', endJoin: 'top' }),
    anchorLine(z, approve.id!, gateway.id!),
    anchorLine(z, gateway.id!, end.id!, { text: '<p>通过</p>' }),
    anchorLine(z, gateway.id!, submit.id!, {
      startJoin: 'top',
      endJoin: 'right',
      text: '<p>退回修改</p>',
    }),
  ];
}

export function buildDiagramTemplate(id: TemplateId, z: Z): IWidgetData[] | null {
  if (id === 'sequence') return sequence(z);
  if (id === 'uml-er') return umlEr(z);
  if (id === 'bpmn') return bpmn(z);
  return null;
}
