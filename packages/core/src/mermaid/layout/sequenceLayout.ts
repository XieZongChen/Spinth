import {
  LIFELINE_ACTOR_HEAD_HEIGHT,
  LIFELINE_HEAD_HEIGHT,
} from '../../widgets/sequence/lifelineGeometry';
import type { ISequenceIr } from '../ir';
import type { IRectBox } from './flowchartLayout';
import { estimateTextLineWidth, measureLifelineWidth } from './measureNode';

export interface ISequenceLifelineLayout {
  id: string;
  rect: IRectBox;
  axisX: number;
  headHeight: number;
}

export interface ISequenceMessageLayout {
  id: string;
  y: number;
  fromAxisX: number;
  toAxisX: number;
  startPort: number;
  endPort: number;
}

export interface ISequenceActivationLayout {
  participantId: string;
  rect: IRectBox;
}

export interface ISequenceLayoutResult {
  lifelines: Map<string, ISequenceLifelineLayout>;
  messages: ISequenceMessageLayout[];
  activations: ISequenceActivationLayout[];
  bounds: IRectBox;
}

const MIN_COL_GAP = 240;
const FIRST_MSG_OFFSET = 44;
const MSG_ROW_STEP = 56;
const BOTTOM_TAIL = 64;
const ACTIVATION_WIDTH = 14;
const HEAD_HEIGHT_BOX = LIFELINE_HEAD_HEIGHT;
const HEAD_HEIGHT_ACTOR = LIFELINE_ACTOR_HEAD_HEIGHT;

export function layoutSequence(ir: ISequenceIr): ISequenceLayoutResult {
  const widths = ir.participants.map((p) => measureLifelineWidth(p.label));
  const indexOf = new Map<string, number>();
  ir.participants.forEach((p, idx) => indexOf.set(p.id, idx));

  // 根据相邻参与者之间的最长消息标签动态拉宽列距，避免标签压住相邻生命线
  const colGaps: number[] = new Array(Math.max(0, ir.participants.length - 1)).fill(MIN_COL_GAP);
  for (const msg of ir.messages) {
    const a = indexOf.get(msg.from);
    const b = indexOf.get(msg.to);
    if (a === undefined || b === undefined || a === b) continue;
    const left = Math.min(a, b);
    const right = Math.max(a, b);
    const span = right - left;
    const needed = Math.ceil((estimateTextLineWidth(msg.label) + 72) / span);
    for (let k = left; k < right; k++) {
      colGaps[k] = Math.max(colGaps[k]!, needed);
    }
  }

  const maxHeadHeight = ir.participants.some((p) => p.head === 'actor')
    ? HEAD_HEIGHT_ACTOR
    : HEAD_HEIGHT_BOX;

  const msgStartY = maxHeadHeight + FIRST_MSG_OFFSET;
  const totalHeight = Math.max(
    280,
    msgStartY + Math.max(1, ir.messages.length) * MSG_ROW_STEP + BOTTOM_TAIL,
  );

  const lifelines = new Map<string, ISequenceLifelineLayout>();
  let curAxisX = Math.ceil((widths[0] ?? 132) / 2);
  let maxX = 0;

  ir.participants.forEach((p, idx) => {
    const w = widths[idx]!;
    if (idx > 0) {
      curAxisX += colGaps[idx - 1]!;
    }
    const x = Math.round(curAxisX - w / 2);
    const headHeight = p.head === 'actor' ? HEAD_HEIGHT_ACTOR : HEAD_HEIGHT_BOX;
    lifelines.set(p.id, {
      id: p.id,
      rect: { x, y: 0, width: w, height: totalHeight },
      axisX: Math.round(curAxisX),
      headHeight,
    });
    maxX = Math.max(maxX, x + w);
  });

  const clampPort = (y: number, headHeight: number): number => {
    const stemLen = Math.max(1, totalHeight - headHeight);
    const raw = (y - headHeight) / stemLen;
    return Number(Math.max(0.02, Math.min(0.98, raw)).toFixed(4));
  };

  const messages: ISequenceMessageLayout[] = ir.messages.map((msg, idx) => {
    const y = msgStartY + idx * MSG_ROW_STEP;
    const fromL = lifelines.get(msg.from)!;
    const toL = lifelines.get(msg.to)!;
    return {
      id: msg.id,
      y,
      fromAxisX: fromL.axisX,
      toAxisX: toL.axisX,
      startPort: clampPort(y, fromL.headHeight),
      endPort: clampPort(y, toL.headHeight),
    };
  });

  const activations: ISequenceActivationLayout[] = [];
  for (const act of ir.activations) {
    const life = lifelines.get(act.participantId);
    if (!life) continue;
    const startY = msgStartY + act.startIndex * MSG_ROW_STEP;
    const endY = msgStartY + act.endIndex * MSG_ROW_STEP + 24;
    activations.push({
      participantId: act.participantId,
      rect: {
        x: Math.round(life.axisX - ACTIVATION_WIDTH / 2),
        y: startY,
        width: ACTIVATION_WIDTH,
        height: Math.max(36, endY - startY),
      },
    });
  }

  return {
    lifelines,
    messages,
    activations,
    bounds: { x: 0, y: 0, width: maxX, height: totalHeight },
  };
}
