# platform/ — 平台服务（引擎与横切能力）

按子目录组织，每个子目录 = 一个服务域，通常为 Service（逻辑）+ Vm（PIXI 视图）成对：

- `asset/`：二进制资产库（`AssetStoreService`、孤儿资产 GC、启动维护入口）与图片纹理缓存（`ImageTextureService`、空闲保活池）
- `dataEngine/`：Yjs 数据引擎（文档结构、DataProcessor 统一写入口、`DbProviderService` 持久化与压缩、replay）
- `vmEngine/`：VM 引擎（订阅 onModelCreated$/onModelRemoved$，工厂建 VM，挂载/卸载 PIXI 树）
- `viewport/`：视口（PIXI Application、pixi-viewport、按需渲染）
- `selector/`：选中体系（选框 `SelectionVm`、`MarqueeSession` 框选会话、阻尼拖拽、offset 法、对齐/编组）
- `interaction/`：交互协调域（`EditRouterService` 编辑路由、`GestureArbiterService` 手势优先级仲裁、`InteractionStateService` 交互忙态聚合）
- `hover/`：未选中悬停轮廓控制与渲染（`HoverService`、`HoverVm`）
- `refLine/`：参考线吸附、等间距
- `rectEditor/`：缩放手柄、旋转手柄、resize/rotate 数学
- `clipboard/`：双格式剪贴板
- `keyboard/`：声明式快捷键注册表（hotkeys-js）
- `history/`：撤销重做（Y.UndoManager 封装 + undo 栈治理）
- `textEngine/`：三态文本、测量引擎、纹理服务、统一编辑会话（`PlainTextKernel` / `RichTextKernel` 双内核 + `RichTextKernelLoader` 按需加载）
- `layer/`：zOrder 业务管理（fractional indexing）
- `spatial/`：空间索引与 culling（`SpatialIndexService`、`CullingService`）
- `contextMenu/`：右键菜单状态
- `collab/`：后置协同可选扩展（`NetworkService` 物理断网守卫、`AwarenessService` / `AwarenessVm` 协同光标、`PeerRenderer`；不进默认启动路径）

规格详见仓库根 [`docs/README.md`](../../../../docs/README.md) 各域设计文档。
