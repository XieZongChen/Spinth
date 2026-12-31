# widgets/ — 控件（每种一个子目录，三件套）

`widgets/` 只承载 `WIDGET_REGISTRY` 注册的持久化控件切片；非持久化工具与复合图编排见 [`../tools/README.md`](../tools/README.md)。

每种控件由三件套构成（规格见 `docs/04-widgets-and-diagrams/widget-system.md`）：

- `xxxModel.ts` — 数据层：持有 `yData: Y.Map`（唯一数据源，`toJSON` 实时投影）；zod schema；`initialize/initializeY` 双路径。
- `xxxVm.ts` — 视图层：持有 PIXI `root`；`observeDeep` 订阅 → `setState` → diff → `render`；实现 `hitTest` 与交互几何覆写。
- `xxxService.ts` — 交互层：注册全局指针回调（按 `cursorMode`）；工具态与创建流程。

可选的 `xxxActionBar.ts` 仅产出纯数据 `IActionBarItem[]`，无副作用。

现有 11 个标准切片：

- 基础控件：`shape/`（20 型 + 图形内文字 + 任务角标）、`sticky/`、`text/`、`line/`、`pen/`、`image/`。
- 常见图专题：`tree/`（树形图族：`MIND_MAP` / `ORG_CHART`）、`symbol/`（`SYMBOL` 19 个内置矢量图标）、`frame/`（`FRAME` 容器与多泳道）、`sequence/`（`LIFELINE`、`ACTIVATION` 与时序复合工具）、`compartment/`（`COMPARTMENT` 分栏控件）。

横向能力复用骨架见 [`../traits/README.md`](../traits/README.md)；各图种专题设计见仓库根 `docs/04-widgets-and-diagrams/`。
