import { Container, Graphics, Text } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  drawCompartmentFrame,
  renderCompartmentText,
  resolveCompartmentColors,
} from '../../../widgets/compartment/compartmentPaint';
import { layoutCompartment } from '../../../widgets/compartment/compartmentLayout';
import type { CompartmentData } from '../../../types';
import { setTextTheme } from '../../../platform/textEngine/theme';

afterEach(() => setTextTheme('light'));

const data: CompartmentData = {
  id: 'c1',
  type: 'COMPARTMENT',
  zOrder: 'a0',
  variant: 'class',
  header: 'User',
  sections: ['- id', '+ save()'],
  color: '#ffffff',
  headerBg: '#eef2ff',
  borderColor: '#1f2937',
  borderWidth: 1.5,
};

describe('drawCompartmentFrame 绘制顺序（审查修正）', () => {
  it('底色/头区 → 外框描边 → 分割线；头区底边直角补齐', () => {
    const calls: string[] = [];
    const rects: number[][] = [];
    const g = {
      clear: () => calls.push('clear'),
      roundRect: () => {
        calls.push('roundRect');
        return g;
      },
      rect: (...args: number[]) => {
        calls.push('rect');
        rects.push(args);
        return g;
      },
      fill: () => {
        calls.push('fill');
        return g;
      },
      stroke: () => {
        calls.push('stroke');
        return g;
      },
    };
    const layout = layoutCompartment(data, 200, 132);
    drawCompartmentFrame(g as never, data, layout, null, 132);
    const strokeAt = calls.indexOf('stroke');
    expect(calls[0]).toBe('clear');
    expect(strokeAt).toBeGreaterThan(0);
    // 外框描边前有 3 次 fill：外框底、头区圆角、头区底部直角
    expect(calls.filter((c, i) => c === 'fill' && i < strokeAt)).toHaveLength(3);
    // 头区底部直角在描边前，分割线在描边后
    expect(calls.indexOf('rect')).toBeLessThan(strokeAt);
    expect(calls.lastIndexOf('rect')).toBeGreaterThan(strokeAt);
    expect(rects).toContainEqual([0, 8, 200, layout.headerRect.height - 8]);
  });

  it('class 长文本按栏底裁剪：section Text 挂 Graphics mask', () => {
    const layer = new Container();
    const long = { ...data, sections: [Array.from({ length: 10 }, () => 'line').join('\n')] };
    const layout = layoutCompartment(long, 200, 40);
    renderCompartmentText(layer, long, layout, null, 40);
    const sectionText = layer.children.find(
      (c): c is Text => c instanceof Text && c.text.includes('line'),
    );
    expect(sectionText).toBeDefined();
    expect(sectionText!.mask).toBeInstanceOf(Graphics);
    expect(sectionText!.style.wordWrap).toBe(true);
  });

  it('整栏落在外框下方：不挂文字、不产生无 mask 的越界节点', () => {
    const layer = new Container();
    const data2 = { ...data, sections: ['first', 'second'] };
    const layout = layoutCompartment(data2, 200, 40);
    renderCompartmentText(layer, data2, layout, null, 40);
    const texts = layer.children.filter((c): c is Text => c instanceof Text);
    expect(texts.some((t) => t.text === 'first')).toBe(true);
    expect(texts.some((t) => t.text === 'second')).toBe(false);
    const first = texts.find((t) => t.text === 'first')!;
    expect(first.mask).toBeInstanceOf(Graphics);
  });

  it('头区与底色相同 → 不画头区填充，描边后仍有分割线', () => {
    const calls: string[] = [];
    const g = {
      clear: () => calls.push('clear'),
      roundRect: () => {
        calls.push('roundRect');
        return g;
      },
      rect: () => {
        calls.push('rect');
        return g;
      },
      fill: () => {
        calls.push('fill');
        return g;
      },
      stroke: () => {
        calls.push('stroke');
        return g;
      },
    };
    const plain = { ...data, headerBg: '#ffffff' };
    drawCompartmentFrame(g as never, plain, layoutCompartment(plain, 200, 132), null, 132);
    expect(calls.filter((c) => c === 'fill')).toHaveLength(3); // 底 + 两条分割线
    expect(calls.indexOf('stroke')).toBeLessThan(calls.lastIndexOf('rect'));
  });
});
describe('表头编辑保留构造型（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('editingPart=header：«interface» 仍渲染，只隐藏被编辑器接管的 header', () => {
    const layer = new Container();
    const withStereo = { ...data, stereotype: 'interface' };
    const layout = layoutCompartment(withStereo, 200, 132);
    renderCompartmentText(layer, withStereo, layout, 'header', 132);
    const texts = layer.children.filter((c): c is Text => c instanceof Text).map((t) => t.text);
    expect(texts.some((t) => t.includes('«interface»'))).toBe(true);
    expect(texts.includes('User')).toBe(false);
  });
});

describe('深色模式分栏默认配色（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('浅色模式解析结果逐字段保持原值', () => {
    expect(resolveCompartmentColors(data)).toEqual({
      fill: '#ffffff',
      border: '#1f2937',
      headerBg: '#eef2ff',
      headerText: '#333333',
      bodyText: '#333333',
      muted: '#6b7280',
      badgePkBg: '#fef3c7',
      badgePkText: '#92400e',
      badgeFkBg: '#e2e8f0',
      badgeFkText: '#334155',
    });
  });

  it('深色模式映射默认填充与边框，正文/表头文字按有效底色派生为浅字', () => {
    setTextTheme('dark');
    const plain = { ...data } as Partial<CompartmentData>;
    delete plain.headerBg;
    delete plain.borderColor;
    expect(resolveCompartmentColors(plain as CompartmentData)).toMatchObject({
      fill: '#26262f',
      border: '#45454f',
      headerBg: '#26262f',
      headerText: '#ffffff',
      bodyText: '#ffffff',
      muted: '#cbd5e1',
    });
    // 显式等于常量的大小写变体也按默认边框处理
    expect(resolveCompartmentColors({ ...data, borderColor: '#1F2937' }).border).toBe('#45454f');
    // 用户显式非内置彩色填充与边框保留
    expect(
      resolveCompartmentColors({ ...data, color: '#dbeafe', borderColor: '#2563eb' }),
    ).toMatchObject({
      fill: '#dbeafe',
      border: '#2563eb',
      bodyText: '#333333',
    });
    // 内置浅语义头区与柔和浅边框（如 uml-er 模板）投影为暗色材质，表头字色同步翻白
    expect(
      resolveCompartmentColors({
        ...data,
        variant: 'entity',
        headerBg: '#eff6ff',
        borderColor: '#93c5fd',
      }),
    ).toMatchObject({
      fill: '#26262f',
      headerBg: '#1e2a3d',
      headerText: '#ffffff',
      border: '#60a5fa',
    });
  });
});
