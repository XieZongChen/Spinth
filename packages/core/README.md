# @spinth/core

本地优先的白板、思维导图与常见图 SDK（PIXI 8 + Yjs）：渲染 / 数据 / 交互引擎。

- **数据流铁律**：所有写操作只写 Yjs；所有渲染只订阅 Yjs；本地操作与未来协同走同一条路径。
- **控件三件套**：`widgets/<type>/` 各含 Model（zod schema）+ Vm（PIXI）+ Service
  （交互）——规格见 `docs/04-widgets-and-diagrams/widget-system.md`。
- **平台服务域**：`platform/` 每子目录一个服务域（dataEngine / vmEngine / viewport /
  selector / textEngine / projectFile / storage / tabSession 等），组合根（`board/`）显式装配；
  服务 token 在 `tokens.ts`，控件 token/工厂在 `widgetRuntime.ts`。
- **统一编辑会话**：`platform/textEngine/editingService`（双内核 descriptor 协议，
  `docs/03-render-and-interaction/text-and-editing.md`）统一承载全部文本、标签、标题、树节点与分栏编辑。
- **资产层**：`platform/dataEngine/assetStore` 内容寻址存储图片并配合纹理共享与保活池，
  文档仅存 `spinth-asset:<sha256>`（`docs/02-data-and-storage/assets.md`）。
- **协作者模式**：宿主 Service + 拆分协作者（窄回调），见 `line/`、`tree/` 等子域。

单测：`pnpm test`（仓库根）。完整分域设计文档见仓库根 [`docs/README.md`](../../docs/README.md)。
