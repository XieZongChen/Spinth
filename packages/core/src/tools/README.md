# tools/ — 非持久化工具与复合图编排

`tools/` 承载不注册 `WIDGET_REGISTRY`、无独立 `Model` / `Vm` 三件套的工具切片。工具通过组合下层控件与平台服务完成交互编排，不引入新的持久化控件类型。

依赖方向：`traits ← platform ← widgets ← tools ← board`。工具层可依赖 `widgets` 及以下各层，禁止依赖 `board/` 组合根与 `mermaid/`。

现有子目录：

- `eraser/`：分段擦除工具（`EraserService`、擦除光标）。
- `uml/`：UML 类图 / ER 复合图编排工具（`UmlService`、分栏创建服务与选项表）。
- `bpmn/`：BPMN 2.0 复合图编排工具（`BpmnService`、创建服务、选项表、校验与智能流布局）。

各图种设计见 `docs/04-widgets-and-diagrams/uml-class-and-er.md` 与 `docs/04-widgets-and-diagrams/bpmn.md`。
