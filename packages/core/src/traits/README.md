# traits/ — 横向能力层

`traits/` 收敛跨多个纵向控件复用的横向能力，文件名统一以 `Trait.ts` 结尾，仅可依赖 `types / common / base`，禁止反向依赖 `platform / widgets / tools / board`。

- 契约与守卫 Trait：`resizeShapedTrait`、`connectionPolicyTrait`、`axisHostTrait`、`anchorDelegateTrait`、`connectorTrait`、`selectionOutlineTrait`、`inlineEditableTrait`；消费方经对应守卫函数识别能力，不手写 `'xxx' in vm` 或具体控件类型字面量。
- 数据与静态特征 Trait：`containableTrait`、`cloneableTrait`、`styleableTrait`、`assetHolderTrait`；基于 `WIDGET_REGISTRY` 静态声明或数据字段做特征查询与重映射。
- 横向复用骨架 Trait：`widgetModelTrait`、`rectWidgetTrait`、`dragCreateTrait`、`multiKindToolTrait`、`plainEditTrait`、`actionBarTrait`；为控件切片提供模型定义、交互几何、创建/编辑与属性栏选项的统一模板。

实现方 Vm 须显式 `implements I*Trait`；能力查询统一走对应 Trait 的守卫或纯函数（规格见 `docs/04-widgets-and-diagrams/widget-system.md`）。
