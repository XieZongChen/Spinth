// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error -- 仓库根 .mjs 无类型声明（负向夹具只用 ok/svg/error 字段）
import { validateAsset } from '../../../../../../scripts/build-symbol-glyphs.mjs';
import { SYMBOL_GLYPHS, SYMBOL_KINDS } from '../../../widgets/symbol/symbolGlyphs.generated';
import {
  BPMN_SYMBOL_OPTIONS,
  isBpmnSymbolKind,
  SYMBOL_OPTIONS,
} from '../../../widgets/symbol/symbolService';

/**
 * 符号字形表护栏（docs/04-widgets-and-diagrams/symbols-and-network.md）：清单双向覆盖 + 生成期
 * 约束的运行时复核（生成脚本硬校验之外的第二道闸——防手改生成文件）。
 */
describe('SYMBOL_GLYPHS / SYMBOL_KINDS / SYMBOL_OPTIONS', () => {
  it('SYMBOL_KINDS 与 SYMBOL_GLYPHS 键一一对应', () => {
    expect([...SYMBOL_KINDS]).toEqual(Object.keys(SYMBOL_GLYPHS));
  });

  it('两池与字形表双向覆盖（19 = 13 网络/存储/文档 + 6 BPMN）', () => {
    // 符号工具坞仍只显示网络/存储/文档 13 项（docs/04-widgets-and-diagrams/bpmn.md 分池）
    expect(SYMBOL_OPTIONS).toHaveLength(13);
    expect(BPMN_SYMBOL_OPTIONS).toHaveLength(6);
    const all = [...SYMBOL_OPTIONS, ...BPMN_SYMBOL_OPTIONS];
    const optionIds = all.map((o) => o.id);
    expect(new Set(optionIds).size).toBe(19); // 无重复 id
    const glyphIds = Object.keys(SYMBOL_GLYPHS);
    for (const id of optionIds) expect(glyphIds).toContain(id);
    for (const kind of SYMBOL_KINDS) expect(optionIds).toContain(kind);
    // 图标两两互异：ActionBar 二级面板靠图标/文字分辨
    const icons = all.map((o) => o.icon);
    expect(icons.every((i) => typeof i === 'string' && i.length > 0)).toBe(true);
    expect(new Set(icons).size).toBe(19);
    // 顺序抽检：网络池首尾 + BPMN 池首尾
    expect(optionIds[0]).toBe('net-server');
    expect(optionIds[12]).toBe('doc-folder');
    expect(optionIds[13]).toBe('bpmn-start-event');
    expect(optionIds[18]).toBe('bpmn-gateway-inclusive');
  });

  it('isBpmnSymbolKind 按域判定（前缀兜底后续新增 bpmn-* 资产）', () => {
    for (const o of BPMN_SYMBOL_OPTIONS) expect(isBpmnSymbolKind(String(o.id))).toBe(true);
    expect(isBpmnSymbolKind('bpmn-boundary-event')).toBe(true);
    for (const o of SYMBOL_OPTIONS) expect(isBpmnSymbolKind(String(o.id))).toBe(false);
    expect(isBpmnSymbolKind('unknown')).toBe(false);
  });

  it('每个字形是 <svg 且不含禁用 token（生成脚本白名单的运行时复核）', () => {
    const forbidden = [
      'style=',
      '<defs',
      'href',
      'xlink',
      '<use',
      '<image',
      '<text',
      'transform',
      'class=',
      'id=',
      // polyline/polygon：PIXI GraphicsContext.svg 对 points 解析有缺陷
      // （docs/04-widgets-and-diagrams/symbols-and-network.md 资产约束修订），一律 path 表达
      '<polyline',
      '<polygon',
      'points=',
    ];
    for (const [kind, svg] of Object.entries(SYMBOL_GLYPHS)) {
      expect(svg.startsWith('<svg'), kind).toBe(true);
      for (const token of forbidden) {
        expect(svg.includes(token), `${kind} 含禁用 token ${token}`).toBe(false);
      }
      // 颜色只允许 tint 乘法基色 #ffffff（currentColor 生成期归一）
      const colors = svg.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
      expect(
        colors.every((c) => c === '#ffffff'),
        `${kind} 出现非法硬编码色`,
      ).toBe(true);
    }
  });

  it('生成器负向夹具：非法 SVG 逐类拒收（docs/04-widgets-and-diagrams/symbols-and-network.md）', () => {
    const ok = (raw: string) => validateAsset('fixture', raw);
    // polyline/polygon（PIXI points 解析缺陷，§4.3 修订）
    expect(ok('<svg viewBox="0 0 48 48"><polyline points="1,1 2,2"/></svg>').ok).toBe(false);
    expect(ok('<svg viewBox="0 0 48 48"><polygon points="1,1 2,2 3,3"/></svg>').ok).toBe(false);
    // 硬编码色 / transform / 错 viewBox / 超尺寸 / 白名单外属性
    expect(
      ok('<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="13" stroke="#ff0000"/></svg>').ok,
    ).toBe(false);
    expect(ok('<svg viewBox="0 0 48 48"><g transform="translate(1)"/></svg>').ok).toBe(false);
    expect(ok('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg>').ok).toBe(false);
    // 6KB 上限：'M1 1L2 2' 8 字节 ×800 = 6.4KB 超限
    expect(ok(`<svg viewBox="0 0 48 48"><path d="${'M1 1L2 2'.repeat(800)}"/></svg>`).ok).toBe(
      false,
    );
    expect(
      ok('<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="13" opacity="0.5"/></svg>').ok,
    ).toBe(false);
    // 正向基线：合法资产 ok 且 currentColor 归一 #ffffff
    const good = ok(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="13" stroke="currentColor"/></svg>',
    );
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.svg).toContain('#ffffff');
      expect(good.svg).not.toContain('currentColor');
    }
  });

  it('光学包围盒归一化（docs/04-widgets-and-diagrams/symbols-and-network.md：含描边 bounds 落 2..46、底 ≥45、最大边 ≥40）', async () => {
    // bounds 实测含 stroke 外扩（描边 2 → 几何 ±1）——阈值按光学口径直取
    const { GraphicsContext } = await import('pixi.js');
    for (const [kind, svg] of Object.entries(SYMBOL_GLYPHS)) {
      const ctx = new GraphicsContext().svg(svg);
      const b = ctx.bounds;
      const issues: string[] = [];
      // 浮点容差 0.1（弧端点计算有 ~1e-6 抖动）
      if (b.minX < 1.9 || b.maxX > 46.1)
        issues.push(`x ${b.minX.toFixed(1)}..${b.maxX.toFixed(1)}`);
      if (b.maxY < 45) issues.push(`底 ${b.maxY.toFixed(1)} < 45（未贴底边）`);
      if (b.maxY > 46.5) issues.push(`底 ${b.maxY.toFixed(1)} 越界`);
      const maxSide = Math.max(b.maxX - b.minX, b.maxY - b.minY);
      if (maxSide < 40) issues.push(`最大边 ${maxSide.toFixed(1)} < 40（内容太小）`);
      if (Math.abs((b.minX + b.maxX) / 2 - 24) > 1.5)
        issues.push(`水平中心 ${((b.minX + b.maxX) / 2).toFixed(1)} 偏离 24`);
      expect(issues, `${kind}: ${issues.join('；')}`).toEqual([]);
    }
  });

  it('生成产物与 assets 实时一致（spawn --check；改生成文件/资产未重建即红）', () => {
    // 路径从本文件解析（cwd 随运行方式漂移：pnpm -r test 在 packages/core、
    // 根 pnpm test/test:coverage 在仓库根——曾致 CI coverage 步找不到脚本）
    const script = join(
      dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      '..',
      '..',
      '..',
      '..',
      'scripts',
      'build-symbol-glyphs.mjs',
    );
    const r = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
    expect(r.status, r.stderr || r.stdout).toBe(0);
  });
});
