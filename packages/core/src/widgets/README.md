# widgets/ — 控件（每种一个子目录，三件套）

每种控件由三件套构成（规格见 `docs/04-widgets-and-diagrams/widget-system.md`）：

- `xxxModel.ts` — 数据层：持有 `yData: Y.Map`（唯一数据源，`toJSON` 实时投影）；zod schema；`initialize/initializeY` 双路径。
- `xxxVm.ts` — 视图层：持有 PIXI `root`；`observeDeep` 订阅 → `setState` → diff → `render`；实现 `hitTest` 与交互几何覆写。
- `xxxService.ts` — 交互层：注册全局指针回调（按 `cursorMode`）；工具态与创建流程。

现有子目录：

- 控件公共套件：`kit/`（模型定义工厂、矩形 Vm 基类、拖拽/多形态创建服务基类、通用 ActionBar 选项与编辑器辅助）。
- 基础控件：`shape/`（20 型 + 图形内文字 + 任务角标）、`sticky/`、`text/`、`line/`、`pen/`、`image/`、`eraser/`（纯工具型，无 Model/Vm，分段擦除）。
- 常见图专题：`tree/`（树形图族：`MIND_MAP` / `ORG_CHART`）、`symbol/`（`SYMBOL` 19 个内置矢量图标）、`frame/`（`FRAME` 容器与多泳道）、`sequence/`（`LIFELINE`、`ACTIVATION` 与时序复合工具）、`compartment/`（`COMPARTMENT` 分栏控件）、`uml/`（UML 类图 / ER 复合工具）、`bpmn/`（BPMN 2.0 复合工具与可选校验）。

各图种专题设计见仓库根 `docs/04-widgets-and-diagrams/`。
