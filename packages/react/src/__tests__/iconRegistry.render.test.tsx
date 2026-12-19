// @vitest-environment jsdom
/**
 * 图标注册表 golden（Icon 拆分护栏）：语义名清单逐字冻结 + 每个名字都渲染出
 * 装饰性 svg（aria-hidden / focusable=false / 默认 18×18）。注册表的完整性由
 * `Record<IconName, …>` 的类型检查保证，这里守的是**对外契约**——拆文件、换图标
 * 集都不许悄悄增删改名（改名 = 使用方 Toolbar / ToolFlyout / ActionBar 的
 * icon 字面量静默落到占位圆点；新名字进来也要在这份清单上过目）。
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Icon, type IconName } from '../components/Icon';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 语义名清单（按 IconName 联合的声明序；增删改名都要过这里） */
const ICON_NAMES: readonly IconName[] = [
  'select',
  'hand',
  'shape',
  'eraser',
  'text',
  'connector',
  'pen',
  'sticky',
  'mindmap',
  'collapse',
  'expand',
  'tree',
  'orgchart',
  'frame',
  'sequence',
  'uml',
  'sequence-message-sync',
  'sequence-message-async',
  'sequence-message-return',
  'sequence-activation',
  'sequence-divider',
  'sequence-actor',
  'undo',
  'redo',
  'trash',
  'zoom-in',
  'zoom-out',
  'zoom-fit',
  'copy',
  'cut',
  'paste',
  'bring-front',
  'send-back',
  'select-all',
  'sun',
  'moon',
  'add',
  'remove',
  'line-straight',
  'line-elbow',
  'line-curve',
  'arrow-none',
  'arrow-open',
  'arrow-solid',
  'arrow-diamond',
  'arrow-hollow-triangle',
  'arrow-dashed-hollow-triangle',
  'arrow-dashed-open',
  'arrow-hollow-diamond',
  'arrow-hollow-circle',
  'arrow-er-one',
  'arrow-er-zero-one',
  'arrow-er-many',
  'arrow-er-zero-many',
  'border-solid',
  'border-dashed',
  'border-none',
  'shape-rect',
  'shape-round-rect',
  'shape-ellipse',
  'shape-diamond',
  'symbol',
  'symbol-net-server',
  'symbol-net-router',
  'symbol-net-switch',
  'symbol-net-firewall',
  'symbol-net-cloud',
  'symbol-net-load-balancer',
  'symbol-net-internet',
  'symbol-net-user',
  'symbol-net-database',
  'symbol-net-storage',
  'symbol-data-queue',
  'symbol-doc-file',
  'symbol-doc-folder',
  'symbol-bpmn-start-event',
  'symbol-bpmn-intermediate-event',
  'symbol-bpmn-end-event',
  'symbol-bpmn-gateway-exclusive',
  'symbol-bpmn-gateway-parallel',
  'symbol-bpmn-gateway-inclusive',
  'bpmn',
  'bpmn-check',
  'bpmn-task',
  'bpmn-user-task',
  'bpmn-service-task',
  'bpmn-subprocess',
  'bpmn-pool',
  'bpmn-pool-lanes',
  'shape-triangle-up',
  'shape-triangle-down',
  'shape-parallelogram-right',
  'shape-parallelogram-left',
  'shape-eng-database',
  'shape-eng-queue',
  'shape-eng-file',
  'shape-eng-folder',
  'shape-stadium',
  'shape-document',
  'shape-hexagon',
  'shape-predefined-process',
  'shape-trapezoid-up',
  'shape-trapezoid-down',
  'shape-delay',
  'shape-off-page',
  'line-width-1',
  'line-width-1.5',
  'line-width-2',
  'line-width-4',
  'line-width-8',
  'pen-width-2',
  'pen-width-4',
  'pen-width-8',
  'pen-width-12',
  'image-down',
  'align-left',
  'align-center',
  'align-right',
  'eraser-size-4',
  'eraser-size-8',
  'eraser-size-16',
  'eraser-size-24',
  'eraser-size-40',
  'obj-align-left',
  'obj-align-hcenter',
  'obj-align-right',
  'obj-align-top',
  'obj-align-vcenter',
  'obj-align-bottom',
  'obj-dist-h',
  'obj-dist-v',
  'group',
  'ungroup',
  'link',
  'download',
  'upload',
  'more',
  'chevron-down',
  'chevron-right',
  'library',
  'search',
  'help',
  'grid',
  'close',
  'check',
  'copy-plus',
  'pipette',
  'paint-roller',
];

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function renderIcons(names: readonly IconName[]): SVGSVGElement[] {
  act(() => {
    root.render(
      <>
        {names.map((n) => (
          <Icon key={n} name={n} />
        ))}
      </>,
    );
  });
  return [...host.querySelectorAll('svg')];
}

describe('Icon 注册表 golden', () => {
  it('语义名清单逐字不变（148 个）', () => {
    expect(ICON_NAMES).toHaveLength(148);
    expect(new Set(ICON_NAMES).size).toBe(148); // 无重名
  });

  it('每个语义名都渲染出带绘制内容的装饰性 svg', () => {
    const svgs = renderIcons(ICON_NAMES);
    expect(svgs).toHaveLength(ICON_NAMES.length);
    for (const [i, svg] of svgs.entries()) {
      expect(svg.getAttribute('aria-hidden'), ICON_NAMES[i]).toBe('true');
      expect(svg.getAttribute('focusable'), ICON_NAMES[i]).toBe('false');
      expect(svg.getAttribute('width'), ICON_NAMES[i]).toBe('18');
      expect(svg.getAttribute('height'), ICON_NAMES[i]).toBe('18');
      // 注册表完备由 Record<IconName, …> 的类型检查保证；这里只守「渲染出来有东西」
      // （不拿形状判占位：eraser-size-8 这类合法图标本来就与占位同形）
      expect(svg.children.length, ICON_NAMES[i]).toBeGreaterThan(0);
    }
  });

  it('size / strokeWidth 透传；className 透传', () => {
    act(() => {
      root.render(<Icon name="select" size={24} strokeWidth={1.5} className="x" />);
    });
    const svg = host.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('24');
    expect(svg.getAttribute('height')).toBe('24');
    expect(svg.getAttribute('stroke-width')).toBe('1.5');
    // lucide 组件自带 lucide 类名，className 是追加
    expect(svg.getAttribute('class')?.split(/\s+/)).toContain('x');
  });
});
