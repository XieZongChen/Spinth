import type { BoardPublicApi } from '@spinth/core';
import { useSpinthStore } from './spinthStore';

/**
 * 桥（docs/05-ui-and-platform/ui-layer.md）：SDK rxjs 输出流 → zustand 只读镜像。
 * 返回解除函数（Board 组件卸载时调用）。
 */
export function connectBoard(sdk: BoardPublicApi): () => void {
  const store = useSpinthStore;
  // 空态引导种子：初始化即同步 modelCount，避免刷新已有内容的文档时首帧误现空态引导
  store.setState({ modelCount: sdk.modelCount });
  // schema 缓存：vp 流（平移/缩放每帧）只重算 bounds，避免每帧重算 ActionBar schema 导致平移掉帧。
  // 失效由订阅点显式驱动（selected$/widgetsChanged$——选中内容或数据变化），
  // vp 流命中缓存 → zustand 浅比较（schema 引用不变）跳过 ActionBar 重渲
  let schemaCache: ReturnType<BoardPublicApi['getActionBarSchema']> | undefined;
  const invalidateSchema = (): void => {
    schemaCache = undefined;
  };
  const getSchema = (): ReturnType<BoardPublicApi['getActionBarSchema']> => {
    if (schemaCache !== undefined) return schemaCache;
    schemaCache = sdk.getActionBarSchema();
    return schemaCache;
  };
  const syncSchema = (): void => {
    const schema = getSchema();
    const world = sdk.getSelectionBounds();
    if (!schema || !world) {
      const cur = store.getState().actionBar;
      if (cur.schema === null && cur.bounds === null) return;
      store.setState({ actionBar: { schema: null, bounds: null } });
      return;
    }
    const a = sdk.toScreenPoint({ x: world.x, y: world.y });
    const c = sdk.toScreenPoint({ x: world.x + world.width, y: world.y + world.height });
    store.setState({
      actionBar: {
        schema,
        bounds: { x: a.x, y: a.y, width: c.x - a.x, height: c.y - a.y },
      },
    });
  };
  // 视口流轻路径：schema 命中缓存（引用不变）→ zustand 浅比较跳过 ActionBar 重渲
  // 脑图 +/- 按钮（拉取式同 ActionBar 模式）：焦点/树/视口/选中变化时重算
  const syncTreeButtons = (): void => {
    const next = sdk.getTreeAddButtons();
    if (next === null && store.getState().treeAddButtons === null) return;
    store.setState({ treeAddButtons: next });
  };
  const syncViewport = (): void => {
    store.setState({
      pageScale: sdk.vpScale$.value,
      vpBounds: { ...sdk.vpBounds$.value },
    });
    syncSchema();
    syncTreeButtons();
  };
  const subs = [
    sdk.docState$.subscribe((v) => store.setState({ docState: v })),
    sdk.treeGhostSuppressed$.subscribe((v) => store.setState({ treeGhostSuppressed: v })),
    sdk.wsState$.subscribe((v) => store.setState({ wsState: v })),
    sdk.editBlocked$.subscribe((v) => store.setState({ editBlocked: v })),
    sdk.persistState$.subscribe((v) => store.setState({ persistState: v })),
    sdk.storageStatus$.subscribe((v) => store.setState({ storageStatus: { ...v } })),
    sdk.cursorMode$.subscribe((v) => {
      // 树形图 kind 记忆（specs §10.1）：M/O 直达与类型菜单都经 setCursorMode，
      // 这里统一镜像——点树形图按钮回到上次 kind
      const treeKind = v === 'mind' || v === 'org' ? v : undefined;
      store.setState(treeKind ? { cursorMode: v, treeKind } : { cursorMode: v });
      syncTreeButtons();
    }),
    // 工具默认参数聚合（会话级，docs/04-widgets-and-diagrams/widget-system.md——Toolbar 常驻二级菜单/ToolGhost 消费）
    sdk.defaultToolOptions$.subscribe((v) =>
      store.setState({
        defaultToolOptions: Object.fromEntries(Object.entries(v).map(([k, m]) => [k, { ...m }])),
      }),
    ),
    sdk.editable$.subscribe((v) => store.setState({ editable: v })),
    sdk.selected$.subscribe((v) => {
      store.setState({ selectedCount: v.length, selectedIds: [...v] });
      invalidateSchema();
      syncSchema();
      syncTreeButtons();
    }),
    sdk.canUndo$.subscribe((v) => store.setState({ canUndo: v })),
    sdk.canRedo$.subscribe((v) => store.setState({ canRedo: v })),
    sdk.contextMenuOptions$.subscribe((v) => store.setState({ contextMenu: v })),
    // 视口流合一个同步出口：pageScale/vpBounds 镜像 + ActionBar/树按钮跟随
    sdk.vpScale$.subscribe(syncViewport),
    sdk.vpBounds$.subscribe(syncViewport),
    // 网格吸附开关（docs/04-widgets-and-diagrams/flowchart.md）：ContextMenu 勾选项消费
    sdk.gridSnap$.subscribe((v) => store.setState({ gridSnap: v })),
    // html 编辑态格式条（非 html 会话 null；不触发 schema 重算）
    sdk.richFormatState$.subscribe((v) => store.setState({ richFormatState: v })),
    sdk.hasStyleBrush$.subscribe(() => {
      invalidateSchema();
      syncSchema();
    }),
    sdk.widgetsChanged$.subscribe(() => {
      invalidateSchema();
      syncSchema();
      syncTreeButtons(); // 树结构/文本变化 → 节点几何重算（布局微任务先于此广播）
      // 空态引导：画布件数镜像——0→显示引导，首件即隐
      store.setState({ modelCount: sdk.modelCount });
    }),
    // 树形图焦点变化：浮动操作栏（含删除按钮）也要重算——根/子节点焦点切换不改
    // selected$（单选脑图始终是同一个 id），只刷 ＋ 按钮会让 ActionBar 停在旧节点上方。
    // invalidate 先行：schema 缓存按选中集键控，焦点切子节点→根时
    // 选中集不变、schema 却变（lineColor 等）——缓存不失效则 ActionBar 残留旧值
    sdk.treeFocusChanged$.subscribe(() => {
      invalidateSchema();
      syncSchema();
      syncTreeButtons();
    }),
    // 拖拽中隐藏（docs/05-ui-and-platform/ui-layer.md：拖拽中置 null），松手落库后 widgetsChanged$ 恢复；
    // 已处于全空态时短路，避免拖拽/缩放/旋转手势 60~120fps 每帧新建空对象触发订阅广播
    sdk.dragMove$.subscribe(() => {
      const cur = store.getState();
      if (
        cur.actionBar.schema === null &&
        cur.actionBar.bounds === null &&
        cur.treeAddButtons === null
      ) {
        return;
      }
      store.setState({ actionBar: { schema: null, bounds: null }, treeAddButtons: null });
    }),
  ];
  return () => subs.forEach((s) => s.unsubscribe());
}
