import { Suspense } from 'react';
import { spinthCommands } from '../../store/commands';
import { useSpinthStore } from '../../store/spinthStore';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { lazyRetry } from '../lazyUi';

const Panel = lazyRetry(() =>
  import('./ContextMenuPanel').then((m) => ({ default: m.ContextMenuPanel })),
);

/** 右键菜单按需加载：未打开时不请求面板 chunk。 */
export function ContextMenu() {
  const options = useSpinthStore((s) => s.contextMenu);
  const gridSnap = useSpinthStore((s) => s.gridSnap);
  const modelCount = useSpinthStore((s) => s.modelCount);
  const editable = useSpinthStore((s) => s.editable);
  const selectedCount = useSpinthStore((s) => s.selectedCount);
  if (!options.show) return null;
  return (
    <OverlayErrorBoundary name="右键菜单" onError={() => spinthCommands.closeContextMenu()}>
      <Suspense fallback={null}>
        <Panel
          options={options}
          gridSnap={gridSnap}
          modelCount={modelCount}
          editable={editable}
          selectedCount={selectedCount}
        />
      </Suspense>
    </OverlayErrorBoundary>
  );
}
