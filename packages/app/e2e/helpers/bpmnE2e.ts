import { type Page } from '@playwright/test';

/**
 * BPMN 订单审批样本（docs/04-widgets-and-diagrams/bpmn.md）：engine.add 直建，坐标为世界坐标；
 * 视觉基线与 E2E 的平台闭环 / 校验用例共用。节点全部显式 parentId，流全部
 * pinned 固定折点——拖动池时由 lineAnchorFollow 跟随，不依赖路由重算。
 */

export const BPMN_SAMPLE_CLIP = { x: 0, y: 20, width: 1440, height: 540 } as const;

export const BPMN_SAMPLE_IDS = {
  customerPool: 'bpmn-pool-customer',
  orderPool: 'bpmn-pool-order',
  startSubmit: 'bpmn-start-submit',
  fillTask: 'bpmn-task-fill',
  waitEvent: 'bpmn-wait',
  doneEnd: 'bpmn-done',
  reviewTask: 'bpmn-task-review',
  gwApprove: 'bpmn-gw-approve',
  rejectEnd: 'bpmn-end-reject',
  chargeTask: 'bpmn-task-charge',
  shipTask: 'bpmn-sub-ship',
  archiveEnd: 'bpmn-end-archive',
  seqStartFill: 'bpmn-seq-start-fill',
  seqFillWait: 'bpmn-seq-fill-wait',
  seqWaitDone: 'bpmn-seq-wait-done',
  seqReviewGw: 'bpmn-seq-review-gw',
  seqGwCharge: 'bpmn-seq-gw-charge',
  seqGwReject: 'bpmn-seq-gw-reject',
  seqChargeShip: 'bpmn-seq-charge-ship',
  seqShipArchive: 'bpmn-seq-ship-archive',
  msgSubmit: 'bpmn-msg-submit',
  msgNotify: 'bpmn-msg-notify',
} as const;

export const BPMN_SAMPLE_MODEL_COUNT = 22;

type Widget = Record<string, unknown>;

async function engineAdd(page: Page, widgets: Widget[]): Promise<void> {
  await page.evaluate((ws) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug.engine;
    for (const w of ws) eng.add({ zOrder: eng.genInitialOrder(), ...w });
  }, widgets);
  await page.waitForTimeout(400);
}

const task = (
  id: string,
  parentId: string,
  text: string,
  badge: string,
  x: number,
  y: number,
): Widget => ({
  id,
  type: 'SHAPE',
  shapeType: 'round-rect',
  parentId,
  badge,
  text,
  color: '#ffffff',
  borderColor: '#1f2937',
  borderWidth: 1.5,
  borderStyle: 'solid',
  autoHeight: true,
  x,
  y,
  width: 140,
  height: 72,
});

const event = (
  id: string,
  parentId: string,
  symbol: string,
  label: string,
  color: string,
  x: number,
  y: number,
): Widget => ({
  id,
  type: 'SYMBOL',
  parentId,
  symbol,
  label,
  color,
  x,
  y,
  width: 100,
  height: 126,
});

const flow = (
  id: string,
  startNodeId: string,
  endNodeId: string,
  startJoin: string,
  endJoin: string,
  points: Array<[number, number]>,
  style: Record<string, unknown> = {},
): Widget => ({
  id,
  type: 'LINE',
  startNodeId,
  endNodeId,
  startJoin,
  endJoin,
  lineType: 'ELBOWED',
  pinned: true,
  color: '#4b5563',
  strokeWidth: 2,
  startArrow: 'none',
  endArrow: 'solid',
  dashed: false,
  points,
  ...style,
});

/** 2 池 3 泳道：客户（单泳道）+ 订单中心（销售 / 财务），10 节点 8 顺序流 2 消息流 */
export async function buildBpmnSample(page: Page): Promise<void> {
  const ids = BPMN_SAMPLE_IDS;
  await engineAdd(page, [
    {
      id: ids.customerPool,
      type: 'FRAME',
      title: '客户',
      headerSide: 'left',
      fill: 'solid',
      color: '#ffffff',
      borderColor: '#64748b',
      borderStyle: 'solid',
      x: 20,
      y: 100,
      width: 760,
      height: 220,
    },
    {
      id: ids.orderPool,
      type: 'FRAME',
      title: '订单中心',
      headerSide: 'left',
      lanes: ['销售', '财务'],
      fill: 'solid',
      color: '#ffffff',
      borderColor: '#64748b',
      borderStyle: 'solid',
      x: 820,
      y: 80,
      width: 600,
      height: 460,
    },
    event(ids.startSubmit, ids.customerPool, 'bpmn-start-event', '提交订单', '#16a34a', 170, 110),
    task(ids.fillTask, ids.customerPool, '填写订单', 'bpmn-user', 330, 137),
    event(
      ids.waitEvent,
      ids.customerPool,
      'bpmn-intermediate-event',
      '等待通知',
      '#d97706',
      520,
      110,
    ),
    event(ids.doneEnd, ids.customerPool, 'bpmn-end-event', '完成', '#dc2626', 660, 110),
    task(ids.reviewTask, ids.orderPool, '审核订单', 'bpmn-user', 1000, 137),
    event(ids.gwApprove, ids.orderPool, 'bpmn-gateway-exclusive', '通过?', '#b45309', 1170, 110),
    event(ids.rejectEnd, ids.orderPool, 'bpmn-end-event', '已驳回', '#dc2626', 1290, 110),
    task(ids.chargeTask, ids.orderPool, '扣款开票', 'bpmn-service', 1000, 357),
    task(ids.shipTask, ids.orderPool, '发货履约', 'bpmn-subprocess', 1170, 357),
    event(ids.archiveEnd, ids.orderPool, 'bpmn-end-event', '归档', '#dc2626', 1320, 330),
    flow(ids.seqStartFill, ids.startSubmit, ids.fillTask, 'right', 'left', [
      [270, 173],
      [330, 173],
    ]),
    flow(ids.seqFillWait, ids.fillTask, ids.waitEvent, 'right', 'left', [
      [470, 173],
      [520, 173],
    ]),
    flow(ids.seqWaitDone, ids.waitEvent, ids.doneEnd, 'right', 'left', [
      [620, 173],
      [660, 173],
    ]),
    flow(ids.seqReviewGw, ids.reviewTask, ids.gwApprove, 'right', 'left', [
      [1140, 173],
      [1170, 173],
    ]),
    flow(ids.seqGwCharge, ids.gwApprove, ids.chargeTask, 'bottom', 'top', [
      [1220, 236],
      [1220, 280],
      [1070, 280],
      [1070, 357],
    ]),
    flow(ids.seqGwReject, ids.gwApprove, ids.rejectEnd, 'right', 'left', [
      [1270, 173],
      [1290, 173],
    ]),
    flow(ids.seqChargeShip, ids.chargeTask, ids.shipTask, 'right', 'left', [
      [1140, 393],
      [1170, 393],
    ]),
    flow(ids.seqShipArchive, ids.shipTask, ids.archiveEnd, 'right', 'left', [
      [1310, 393],
      [1320, 393],
    ]),
    flow(
      ids.msgSubmit,
      ids.fillTask,
      ids.reviewTask,
      'bottom',
      'left',
      [
        [400, 209],
        [400, 260],
        [960, 260],
        [960, 173],
        [1000, 173],
      ],
      {
        dashed: true,
        startArrow: 'hollow-circle',
        endArrow: 'hollow-triangle',
        text: '提交申请',
        textSide: 'above',
      },
    ),
    flow(
      ids.msgNotify,
      ids.archiveEnd,
      ids.waitEvent,
      'top',
      'top',
      [
        [1370, 330],
        [1285, 330],
        [1285, 90],
        [570, 90],
        [570, 110],
      ],
      {
        dashed: true,
        startArrow: 'hollow-circle',
        endArrow: 'hollow-triangle',
        text: '完成通知',
        textSide: 'above',
      },
    ),
  ]);
}

export async function expectBpmnSample(page: Page): Promise<void> {
  const models = await page.evaluate(
    () =>
      (
        window as unknown as {
          __spinthDebug: { __debug: { vmStates: Array<Record<string, unknown>> } };
        }
      ).__spinthDebug.__debug.vmStates,
  );
  if (models.length !== BPMN_SAMPLE_MODEL_COUNT) {
    throw new Error(`BPMN 样本模型数应为 ${BPMN_SAMPLE_MODEL_COUNT}，实际 ${models.length}`);
  }
}
