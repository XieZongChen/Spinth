import { describe, expect, it } from 'vitest';
import { DisposableBag } from '../../base/disposable';
import type { IBoardTeardownHost } from '../../board/api/boardHost';
import { disposeBoard } from '../../board/assembly/boardTeardown';

/**
 * 画布全量销毁顺序快照（docs/01-architecture/overview.md）：
 * 锁定 disposeBoard 对 IBoardTeardownHost 全部可释放槽位的精确调用序列与幂等性，
 * 作为生命周期容器迁移逐项核验的基线。
 */
describe('disposeBoard 全量销毁顺序快照', () => {
  it('按三段契约释放全部槽位，且二次调用幂等不增长', () => {
    const order: string[] = [];
    const disposable = (name: string) => ({
      dispose: () => {
        order.push(`${name}.dispose`);
      },
    });

    const teardownBag = new DisposableBag();
    teardownBag.add(
      () => order.push('teardownBag:first'),
      { dispose: () => order.push('teardownBag:second') },
      () => order.push('teardownBag:third'),
    );

    const host = {
      disposed: false,
      initialized: true,
      editingService: {
        exitActive: () => order.push('editingService.exitActive'),
        dispose: () => order.push('editingService.dispose'),
      },
      cancelRichEditorPrefetch: () => order.push('cancelRichEditorPrefetch'),
      teardownBag,
      viewportPersist: disposable('viewportPersist'),
      bpmn: disposable('bpmn'),
      uml: disposable('uml'),
      compartment: disposable('compartment'),
      projectFile: disposable('projectFile'),
      storageStatus: disposable('storageStatus'),
      keyboard: disposable('keyboard'),
      clipboard: disposable('clipboard'),
      layer: disposable('layer'),
      shapeService: disposable('shapeService'),
      symbolService: disposable('symbolService'),
      frame: disposable('frame'),
      lifeline: disposable('lifeline'),
      sequence: disposable('sequence'),
      culling: disposable('culling'),
      network: disposable('network'),
      awarenessVm: disposable('awarenessVm'),
      awareness: disposable('awareness'),
      textRender: disposable('textRender'),
      rectEditor: disposable('rectEditor'),
      refLine: disposable('refLine'),
      textService: disposable('textService'),
      lineService: disposable('lineService'),
      penService: disposable('penService'),
      eraserService: disposable('eraserService'),
      stickyService: disposable('stickyService'),
      imageService: disposable('imageService'),
      treeService: disposable('treeService'),
      contextMenu: disposable('contextMenu'),
      edgeScroll: disposable('edgeScroll'),
      hover: disposable('hover'),
      selectorDblClick: disposable('selectorDblClick'),
      duplicate: disposable('duplicate'),
      selector: disposable('selector'),
      history: disposable('history'),
      vmEngine: disposable('vmEngine'),
      imageTextures: disposable('imageTextures'),
      assetStore: {
        close: () => order.push('assetStore.close'),
      },
      engine: disposable('engine'),
      viewport: disposable('viewport'),
      gridSnap: disposable('gridSnap'),
      registry: disposable('registry'),
      cascade: null,
      spatial: null,
      styleBrush: null,
      group: null,
    } as unknown as IBoardTeardownHost;

    disposeBoard(host);

    const expected = [
      'editingService.exitActive',
      'cancelRichEditorPrefetch',
      'teardownBag:third',
      'teardownBag:second',
      'teardownBag:first',
      'viewportPersist.dispose',
      'bpmn.dispose',
      'uml.dispose',
      'compartment.dispose',
      'projectFile.dispose',
      'storageStatus.dispose',
      'keyboard.dispose',
      'clipboard.dispose',
      'layer.dispose',
      'shapeService.dispose',
      'symbolService.dispose',
      'frame.dispose',
      'lifeline.dispose',
      'sequence.dispose',
      'culling.dispose',
      'network.dispose',
      'awarenessVm.dispose',
      'awareness.dispose',
      'textRender.dispose',
      'rectEditor.dispose',
      'refLine.dispose',
      'textService.dispose',
      'editingService.dispose',
      'lineService.dispose',
      'penService.dispose',
      'eraserService.dispose',
      'stickyService.dispose',
      'imageService.dispose',
      'treeService.dispose',
      'contextMenu.dispose',
      'edgeScroll.dispose',
      'hover.dispose',
      'selectorDblClick.dispose',
      'duplicate.dispose',
      'selector.dispose',
      'history.dispose',
      'vmEngine.dispose',
      'imageTextures.dispose',
      'assetStore.close',
      'engine.dispose',
      'viewport.dispose',
      'gridSnap.dispose',
      'registry.dispose',
    ];

    expect(order).toEqual(expected);
    expect(host.disposed).toBe(true);
    expect(host.initialized).toBe(false);
    expect(host.cancelRichEditorPrefetch).toBeNull();
    expect(host.viewportPersist).toBeNull();
    expect(host.selectorDblClick).toBeNull();

    // 二次调用完全幂等：已记录序列不增长
    disposeBoard(host);
    expect(order).toEqual(expected);
  });
});
