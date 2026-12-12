import { Container, Graphics, Text } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import {
  drawCompartmentFrame,
  renderCompartmentText,
} from '../../../widgets/compartment/compartmentPaint';
import { layoutCompartment } from '../../../widgets/compartment/compartmentLayout';
import type { CompartmentData } from '../../../types';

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
