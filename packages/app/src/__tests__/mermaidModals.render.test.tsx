// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';
import { MermaidError } from '@spinth/core/host';
import { MermaidExportModal } from '../project/MermaidExportModal';
import { MermaidImportModal } from '../project/MermaidImportModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  useSpinthStore.setState({ editable: true, selectedIds: [] });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function findButton(label: string): HTMLButtonElement {
  const btns = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button'));
  const found = btns.find((b) => b.textContent?.trim() === label);
  if (!found) throw new Error(`Button not found: ${label}`);
  return found;
}

describe('MermaidImportModal & MermaidExportModal', () => {
  it('previews and imports Mermaid source with selected preset options', async () => {
    vi.spyOn(spinthCommands, 'previewMermaid').mockResolvedValue({
      diagramType: 'flowchart',
      nodeCount: 4,
      edgeCount: 3,
      warnings: [],
    });
    const importSpy = vi.spyOn(spinthCommands, 'importMermaid').mockResolvedValue({
      diagramType: 'flowchart',
      createdIds: ['w1', 'w2'],
      nodeCount: 4,
      edgeCount: 3,
      warnings: [],
    });
    const onClose = vi.fn();

    act(() => root.render(<MermaidImportModal open onClose={onClose} />));
    // 首次打开即时预览，无需等待防抖定时器
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.body.querySelector('[role="status"]')?.textContent).toContain('流程图');

    act(() => findButton('极简工程').click());
    await act(async () => {
      findButton('导入到画布').click();
      await Promise.resolve();
    });

    expect(importSpy).toHaveBeenCalledTimes(1);
    expect(importSpy.mock.calls[0]?.[1]).toMatchObject({
      stylePreset: 'minimal',
      respectExplicitStyles: true,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows localized error message when preview fails', async () => {
    vi.spyOn(spinthCommands, 'previewMermaid').mockRejectedValue(
      new MermaidError('MERMAID_SYNTAX_ERROR', 'bad syntax', { line: 3 }),
    );

    act(() => root.render(<MermaidImportModal open onClose={() => undefined} />));
    await act(async () => {
      vi.advanceTimersByTime(220);
      await Promise.resolve();
    });

    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('第 3 行');
  });

  it('disables import button in readonly mode', async () => {
    useSpinthStore.setState({ editable: false });
    vi.spyOn(spinthCommands, 'previewMermaid').mockResolvedValue({
      diagramType: 'flowchart',
      nodeCount: 2,
      edgeCount: 1,
      warnings: [],
    });

    act(() => root.render(<MermaidImportModal open onClose={() => undefined} />));
    await act(async () => {
      await Promise.resolve();
    });
    expect(findButton('导入到画布').disabled).toBe(true);
  });

  it('exports Mermaid code and renders omission warning', async () => {
    vi.spyOn(spinthCommands, 'exportMermaid').mockResolvedValue({
      diagramType: 'sequence',
      code: 'sequenceDiagram\n  participant P1 as 网关',
      exportedCount: 1,
      omittedCount: 2,
      warnings: [{ code: 'WIDGET_OMITTED_ON_EXPORT', detail: '2' }],
    });

    act(() => root.render(<MermaidExportModal open onClose={() => undefined} />));
    await act(async () => {
      await Promise.resolve();
    });

    const textarea = document.body.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="导出的 Mermaid 代码"]',
    )!;
    expect(textarea.value).toContain('sequenceDiagram');
    expect(document.body.querySelector('[role="status"]')?.textContent).toContain(
      '2 个 Mermaid 无法表达的图元',
    );
  });
});
