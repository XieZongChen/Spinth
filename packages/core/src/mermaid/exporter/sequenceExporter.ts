import type { ActivationData, IWidgetData, LifelineData, LineData } from '../../types';
import type { IRect } from '../../common/geometry';
import { htmlToPlainText } from '../ir';

type LifelineWidget = LifelineData & IRect;
type ActivationWidget = ActivationData & IRect;
type LineWidget = LineData & IRect;

function messageY(line: LineWidget): number {
  const first = line.points[0];
  return first ? first[1] : line.y;
}

function formatSeqArrow(line: LineWidget): string {
  if (line.dashed) {
    return line.endArrow === 'solid' ? '-->>' : '-->';
  }
  return line.endArrow === 'solid' ? '->>' : '->';
}

export function exportSequenceMermaid(widgets: IWidgetData[]): {
  code: string;
  exportedCount: number;
  omittedCount: number;
} {
  const lifelines: LifelineWidget[] = [];
  const activations: ActivationWidget[] = [];
  const lines: LineWidget[] = [];
  let omittedCount = 0;

  for (const w of widgets) {
    if (w.type === 'LIFELINE') lifelines.push(w);
    else if (w.type === 'ACTIVATION') activations.push(w);
    else if (w.type === 'LINE') lines.push(w);
    else omittedCount++;
  }

  lifelines.sort((a, b) => a.x - b.x || a.y - b.y);
  const idMap = new Map<string, string>();
  const out: string[] = ['sequenceDiagram'];

  lifelines.forEach((l, idx) => {
    const pid = `P${idx + 1}`;
    idMap.set(l.id, pid);
    const kind = l.head === 'actor' ? 'actor' : 'participant';
    const label = (l.label || pid).replace(/[\r\n]/g, ' ').trim();
    out.push(`  ${kind} ${pid} as ${label}`);
  });

  const validMessages = lines
    .filter(
      (l) => l.startNodeId && l.endNodeId && idMap.has(l.startNodeId) && idMap.has(l.endNodeId),
    )
    .sort((a, b) => messageY(a) - messageY(b));

  omittedCount += lines.length - validMessages.length;

  // 按消息 y 坐标与激活条纵轴范围匹配 activate / deactivate
  const startedActs = new Set<string>();
  const endedActs = new Set<string>();

  for (const msg of validMessages) {
    const y = messageY(msg);
    const fromId = idMap.get(msg.startNodeId!)!;
    const toId = idMap.get(msg.endNodeId!)!;
    const label = htmlToPlainText(msg.text ?? '')
      .replace(/[\r\n]/g, ' ')
      .trim();
    out.push(`  ${fromId}${formatSeqArrow(msg)}${toId}: ${label}`);

    for (const act of activations) {
      if (!act.lifelineId || !idMap.has(act.lifelineId)) continue;
      if (
        !startedActs.has(act.id) &&
        act.lifelineId === msg.endNodeId &&
        Math.abs(act.y - y) <= 20
      ) {
        startedActs.add(act.id);
        out.push(`  activate ${idMap.get(act.lifelineId)!}`);
      }
      const actBottom = act.y + act.height;
      if (
        startedActs.has(act.id) &&
        !endedActs.has(act.id) &&
        act.lifelineId === msg.startNodeId &&
        y >= actBottom - 36
      ) {
        endedActs.add(act.id);
        out.push(`  deactivate ${idMap.get(act.lifelineId)!}`);
      }
    }
  }

  for (const act of activations) {
    if (startedActs.has(act.id) && !endedActs.has(act.id) && act.lifelineId) {
      const pid = idMap.get(act.lifelineId);
      if (pid) out.push(`  deactivate ${pid}`);
    }
  }

  return {
    code: out.join('\n'),
    exportedCount: lifelines.length + validMessages.length + startedActs.size,
    omittedCount,
  };
}
