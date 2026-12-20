import type { IWidgetData, TemplateId } from '../../types';
import { genId } from '../../common/id';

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
    endArrow: 'solid',
    lineType: 'STRAIGHT',
    color: '#64748b',
    strokeWidth: 1.5,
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
    color: '#eff6ff',
    borderColor: '#93c5fd',
    borderWidth: 1.5,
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
    { id: genId(), x: 140, label: '客户端' },
    { id: genId(), x: 480, label: 'API 网关' },
    { id: genId(), x: 820, label: '订单服务' },
  ];
  const client = lifelines[0]!;
  const gateway = lifelines[1]!;
  const order = lifelines[2]!;
  const headW = 132;
  const axis = (l: (typeof lifelines)[number]): number => l.x + headW / 2;
  const nodes: IWidgetData[] = lifelines.map((l) => ({
    id: l.id,
    type: 'LIFELINE',
    zOrder: z(),
    x: l.x,
    y: 80,
    width: headW,
    height: 420,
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
    activation(gateway.id, axis(gateway) - 7, 190, 220),
    activation(order.id, axis(order) - 7, 245, 110),
  );
  const message = (
    start: (typeof lifelines)[number],
    end: (typeof lifelines)[number],
    y: number,
    extra: Record<string, unknown> = {},
  ): IWidgetData => {
    const port = Number(((y - 116) / 384).toFixed(4));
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
    message(client, gateway, 190, { text: '<p>POST /api/orders</p>', textSide: 'above' }),
    message(gateway, order, 245, {
      color: '#2563eb',
      text: '<p>createOrder(payload)</p>',
      textSide: 'above',
    }),
    message(order, gateway, 355, {
      dashed: true,
      endArrow: 'arrow',
      text: '<p>orderId · 201</p>',
      textSide: 'above',
    }),
    message(gateway, client, 410, {
      dashed: true,
      endArrow: 'arrow',
      text: '<p>201 Created</p>',
      textSide: 'above',
    }),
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
    headerBg: '#eff6ff',
    borderColor: '#93c5fd',
    sections: ['PK id: int\nname: string\nemail: string'],
    x: 80,
    y: 120,
    width: 220,
    height: 144,
  } as IWidgetData;
  const orders = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'entity',
    header: 'Order',
    headerBg: '#ecfdf5',
    borderColor: '#6ee7b7',
    sections: ['PK id: int\nFK user_id: int\ntotal: decimal'],
    x: 420,
    y: 120,
    width: 220,
    height: 144,
  } as IWidgetData;
  const items = {
    id: genId(),
    type: 'COMPARTMENT',
    zOrder: z(),
    variant: 'class',
    header: 'OrderItem',
    headerBg: '#f5f3ff',
    borderColor: '#c4b5fd',
    sections: ['+ id: int\n+ order_id: int\n+ price: decimal', '+ subtotal(): decimal'],
    x: 760,
    y: 110,
    width: 230,
    height: 164,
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
    x: 60,
    y: 100,
    width: 1020,
    height: 400,
    color: '#f8fafc',
    borderColor: '#94a3b8',
    borderStyle: 'solid',
  } as IWidgetData;
  const start = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-start-event',
    label: '开始',
    x: 282,
    y: 182,
    width: 56,
    height: 62,
    parentId: pool.id,
  } as IWidgetData;
  const submit = shape(
    z,
    'round-rect',
    410,
    164,
    168,
    72,
    '<p><strong>提交订单</strong></p><p>填写商品与收货信息</p>',
    {
      badge: 'bpmn-user',
      parentId: pool.id,
    },
  );
  const approve = shape(
    z,
    'round-rect',
    620,
    364,
    168,
    72,
    '<p><strong>审批订单</strong></p><p>校验额度与风控</p>',
    {
      color: '#f5f3ff',
      borderColor: '#c4b5fd',
      badge: 'bpmn-user',
      parentId: pool.id,
    },
  );
  const gateway = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-gateway-exclusive',
    x: 856,
    y: 378,
    width: 56,
    height: 70,
    parentId: pool.id,
  } as IWidgetData;
  const end = {
    id: genId(),
    type: 'SYMBOL',
    zOrder: z(),
    symbol: 'bpmn-end-event',
    label: '通过',
    x: 976,
    y: 382,
    width: 56,
    height: 62,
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
    anchorLine(z, gateway.id!, end.id!, { color: '#059669', text: '<p>通过</p>' }),
    anchorLine(z, gateway.id!, submit.id!, {
      startJoin: 'top',
      endJoin: 'right',
      color: '#dc2626',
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
