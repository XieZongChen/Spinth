import { expect, type Page } from '@playwright/test';
import {
  backToCursor,
  docOf,
  dragWorld,
  engineAdd,
  framesOf,
  type FrameSnap,
  lineDoc,
  type LineSnap,
  linesOf,
  pressMessageTool,
  pressSequenceKind,
  rectOf,
  vmStates,
} from './sequenceE2e';

/**
 * 时序图「登录时序」样本（specs/sequence-diagram §11.3）：视觉基线 sequence-sample 与
 * Q-17 项目文件往返共用同一搭建。生命线 / 激活条批量建（engine.add，network /
 * container 样本先例）；消息 / 片段 / 分隔线一律经 UI 手势（裸 add 的线不触发
 * reattach）；消息文字 model.update 直写。坐标是世界坐标，整体比 spec 初稿上移 108
 * ——底部工具坞占页面 y 826–880，原坐标下生命线会画进坞身。
 */

const ACTIVATION_WIDTH = 10;
/** actor 头 / 矩形头的轴顶（自 bbox 顶起） */
const AXIS_TOP = { actor: 84, box: 48 } as const;

type Axis = { x: number; top: number };

const USER: Axis = { x: 300, top: AXIS_TOP.actor };
const CLIENT: Axis = { x: 620, top: AXIS_TOP.box };
const SERVER: Axis = { x: 940, top: AXIS_TOP.box };

export const SEQ_SAMPLE = {
  lifelines: [
    { id: 'sq-user', label: '用户', head: 'actor', x: 240, axis: USER },
    { id: 'sq-client', label: '客户端', x: 560, axis: CLIENT },
    { id: 'sq-server', label: '服务端', x: 880, axis: SERVER },
  ],
  /** 顶 y 12、高 720：底 732；截图区页面底 800，离工具坞顶沿（约 826）26px */
  top: 12,
  width: 120,
  height: 720,
  /** 条顶 188 比首条消息（192）高 4：端口按 4 位小数还原后 y = 191.98 < 192，
   *  条顶与消息同高时两端都判不到条，条边让位失效 */
  bars: [
    { id: 'sq-bar-client', lifelineId: 'sq-client', y: 188, height: 464 },
    { id: 'sq-bar-server', lifelineId: 'sq-server', y: 188, height: 164 },
  ],
  messages: [
    // 跨轴消息：from / to 是两端轴，y 是按下高度（终点高度锁定为起点高度）；
    // 自消息（from = to）在轴右侧按下，y → y2 纵向拖出，textRatio 把标签放到环的顶段上方（0.15 时左沿贴着服务端条边）
    // xs = 落定的 points 各点 x：该高度上有激活条的两端停在条边（轴 x），无条的轴内让出一个线端留隙（轴 ∓ 5）
    { from: USER, to: CLIENT, y: 112, kind: '同步消息', text: '输入账号密码', xs: [295, 625] },
    { from: CLIENT, to: SERVER, y: 192, kind: '同步消息', text: '登录请求', xs: [620, 940] },
    {
      from: SERVER,
      to: SERVER,
      y: 272,
      y2: 332,
      kind: '同步消息',
      text: '校验',
      textRatio: 0.2,
      xs: [940, 970, 970, 940],
    },
    { from: SERVER, to: CLIENT, y: 352, kind: '返回消息', text: '令牌', xs: [940, 620] },
    { from: CLIENT, to: USER, y: 480, kind: '返回消息', text: '进入首页', xs: [620, 295] },
    { from: CLIENT, to: USER, y: 592, kind: '返回消息', text: '提示失败', xs: [620, 295] },
  ],
  /** alt 片段 x 160…1040、y 412…652（标题带底 440；「进入首页」y 480 让标签不压标题带） */
  fragment: { x: 160, y: 412, x2: 1040, y2: 652, title: 'alt [令牌有效]' },
  /** else 分隔线：片段内部、两条分支消息之间 */
  divider: { x1: 180, x2: 1020, y: 532 },
} as const;

/** 内容 bbox x 136…1064 / y 0…756（世界 y −12 起外扩 24，顶到画布上沿）；页坐标 y = 世界 + 顶栏 44 */
export const SEQ_SAMPLE_CLIP = { x: 136, y: 44, width: 928, height: 756 } as const;

export interface SequenceSampleIds {
  lifelineIds: string[];
  barIds: string[];
  /** 六条消息，按搭建顺序 */
  messageIds: string[];
  dividerId: string;
  frameId: string;
}

/** 拉一条线，返回新线的文档真值（恰好新建一条）——sequenceFragment 的 drawLine 同款 */
async function drawLine(
  page: Page,
  from: [number, number],
  to: [number, number],
): Promise<LineSnap> {
  const before = new Set((await linesOf(page)).map((l) => l.id));
  await dragWorld(page, from[0], from[1], to[0], to[1]);
  const created = (await linesOf(page)).filter((l) => !before.has(l.id));
  expect(created, '应恰好新建一条线').toHaveLength(1);
  return (await lineDoc(page, created[0]!.id))!;
}

/** 文档直写（文字 / 标题 / 标签位置）；可选键只在给了值时写 */
async function updateDoc(page: Page, id: string, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ([widgetId, p]) => {
      (
        window as unknown as {
          __spinthDebug: {
            __debug: { engine: { getModelById(i: string): { update(q: unknown): void } } };
          };
        }
      ).__spinthDebug.__debug.engine
        .getModelById(widgetId)
        ?.update(p);
    },
    [id, patch],
  );
}

/** 在已打开的画板上搭出登录时序样本，返回各件 id */
export async function buildSequenceSample(page: Page): Promise<SequenceSampleIds> {
  const s = SEQ_SAMPLE;
  // 生命线 + 激活条一批建完（条先于消息：消息落定时按条边让位）
  await engineAdd(page, [
    ...s.lifelines.map((l) => ({
      id: l.id,
      type: 'LIFELINE',
      label: l.label,
      ...('head' in l ? { head: l.head } : {}),
      x: l.x,
      y: s.top,
      width: s.width,
      height: s.height,
    })),
    ...s.bars.map((b) => ({
      id: b.id,
      type: 'ACTIVATION',
      lifelineId: b.lifelineId,
      x: s.lifelines.find((l) => l.id === b.lifelineId)!.axis.x - ACTIVATION_WIDTH / 2,
      y: b.y,
      width: ACTIVATION_WIDTH,
      height: b.height,
    })),
  ]);

  // 六条消息：每条前 V 回选择工具清选区（操作栏浮在刚画的消息上方，会吞轴上按下）
  const messageIds: string[] = [];
  for (const m of s.messages) {
    await backToCursor(page);
    await pressMessageTool(page, m.kind);
    const press = [m.from.x + (m.from === m.to ? 2 : 0), m.y] as [number, number];
    const release = [m.to.x, 'y2' in m ? m.y2 : m.y] as [number, number];
    const line = await drawLine(page, press, release);
    messageIds.push(line.id);
  }
  for (const [i, m] of s.messages.entries()) {
    await updateDoc(page, messageIds[i]!, {
      text: `<p>${m.text}</p>`,
      ...('textRatio' in m ? { textRatio: m.textRatio } : {}),
    });
  }

  // alt 片段：拖框落定后选中并回选择工具；标题直写守卫文本
  await backToCursor(page);
  await page.keyboard.press('Escape');
  await pressSequenceKind(page, 'alt');
  const f = s.fragment;
  await dragWorld(page, f.x, f.y, f.x2, f.y2);
  const frames = await framesOf(page);
  expect(frames, '应恰好新建一个片段').toHaveLength(1);
  const frame = frames[0]!;
  await updateDoc(page, frame.id, { title: f.title });

  // else 分隔线：两端自由，片段内部空白不被吸走
  await page.keyboard.press('Escape');
  await pressSequenceKind(page, '分隔线');
  const d = s.divider;
  const divider = await drawLine(page, [d.x1, d.y], [d.x2, d.y]);

  await page.waitForTimeout(400);
  return {
    lifelineIds: s.lifelines.map((l) => l.id),
    barIds: s.bars.map((b) => b.id),
    messageIds,
    dividerId: divider.id,
    frameId: frame.id,
  };
}

/** |a − b| < tol（端口 4 位小数还原高度的容差） */
function near(a: number, b: number, tol = 0.1): void {
  expect(Math.abs(a - b), `${a} 应约等于 ${b}（±${tol}）`).toBeLessThan(tol);
}

/**
 * 样本的 fail-fast 断言：清点 + 逐件的文档真值。基线静默缺件 / 锚错比截图 diff 更早
 * 暴露；Q-17 往返后也用它核对形状没变。
 */
export async function expectSequenceSample(page: Page, ids: SequenceSampleIds): Promise<void> {
  const s = SEQ_SAMPLE;
  const states = await vmStates(page);
  const count = (t: string) => states.filter((x) => x.type === t).length;
  expect({
    lifeline: count('LIFELINE'),
    line: count('LINE'),
    frame: count('FRAME'),
    activation: count('ACTIVATION'),
  }).toEqual({ lifeline: 3, line: 7, frame: 1, activation: 2 });

  for (const [i, m] of s.messages.entries()) {
    const self = m.from === m.to;
    const doc = (await lineDoc(page, ids.messageIds[i]!))!;
    expect(doc, `消息 ${i + 1}「${m.text}」`).toMatchObject({
      type: 'LINE',
      startNodeId: s.lifelines.find((l) => l.axis === m.from)!.id,
      endNodeId: s.lifelines.find((l) => l.axis === m.to)!.id,
      text: `<p>${m.text}</p>`,
      textSide: 'above',
      // 跨轴消息是两点直线；自消息是 4 点环
      lineType: self ? 'ELBOWED' : 'STRAIGHT',
      startArrow: 'none',
      endArrow: m.kind === '同步消息' ? 'solid' : 'arrow',
      dashed: m.kind === '返回消息',
    });
    near(doc.points[0]![1], m.y);
    near(doc.points.at(-1)![1], 'y2' in m ? m.y2 : m.y);
    // 条边让位 / 轴内留隙：各点 x 逐值（端口还原只影响 y）
    expect(doc.points.map((p) => p[0])).toEqual(m.xs);
  }

  const divider = (await lineDoc(page, ids.dividerId))!;
  expect(divider).toMatchObject({
    type: 'LINE',
    startNodeId: null,
    endNodeId: null,
    lineType: 'STRAIGHT',
    startArrow: 'none',
    endArrow: 'none',
    dashed: true,
  });
  expect(divider.points).toEqual([
    [s.divider.x1, s.divider.y],
    [s.divider.x2, s.divider.y],
  ]);

  const frame = states.find((x) => x.id === ids.frameId)! as unknown as FrameSnap;
  expect(rectOf(frame)).toEqual([
    s.fragment.x,
    s.fragment.y,
    s.fragment.x2 - s.fragment.x,
    s.fragment.y2 - s.fragment.y,
  ]);
  expect(await docOf(page, ids.frameId)).toMatchObject({
    title: s.fragment.title,
    fill: 'none',
  });
}
