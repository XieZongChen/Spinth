/**
 * ActionBar 样式补丁纯归一化：
 * 将 UI 选项 id 转为 schema 期望的值类型与语义键（不依赖任何服务状态，可独立单测）。
 */
export function normalizeStylePatch(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...patch };
  // 排版档位数值化（option id 是数字串，schema 期望 number；仅覆写已出现的键）
  if (patch.fontSize !== undefined) out.fontSize = Number(patch.fontSize);
  if (patch.strokeWidth !== undefined) out.strokeWidth = Number(patch.strokeWidth);
  if (patch.lineHeight !== undefined) out.lineHeight = Number(patch.lineHeight);
  if (patch.borderWidth !== undefined) out.borderWidth = Number(patch.borderWidth);
  // SHAPE 填充 popover 分流（docs/04-widgets-and-diagrams/flowchart.md）：
  // 「无填充」复用 color='none' → 转写 fill:'none'；显式 hex 色板 → fill 复位 'solid'。
  // LINE/PEN/STICKY 的 color 无 none 项，fill 键经各自 schema strip 无害。
  if (patch.color === 'none') {
    delete out.color;
    out.fill = 'none';
  } else if (typeof patch.color === 'string' && patch.color.startsWith('#')) {
    out.fill = 'solid';
  }
  // 线上文字位置（docs/04-widgets-and-diagrams/sequence-diagram.md）：'on' 转写 undefined（缺省 = 线上）
  if (patch.textSide === 'on') out.textSide = undefined;
  // 任务标记「无」（docs/04-widgets-and-diagrams/bpmn.md）：'none' 转写 undefined（缺省 = 无标记）
  if (patch.badge === 'none') out.badge = undefined;
  return out;
}
