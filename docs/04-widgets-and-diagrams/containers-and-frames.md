# 容器、子元素归属与多泳道（`FRAME`）

## 1. 功能定位与与编组的正交边界

`FRAME` 是具备渲染实体（标题带 + 背景 + 边框）与几何归属能力的容器控件，作为跨职能泳道图、UML 时序图组合片段、UML 包/命名空间以及 BPMN 池与多泳道的统一底座。

容器与编组（Group）是两套严格正交的语义，绝不混用：

| 维度           | 编组（`groupId`）                  | 容器（`FRAME` + `parentId`）                    |
| -------------- | ---------------------------------- | ----------------------------------------------- |
| 本质           | 纯选择聚合层，无画布实体           | 画布实体，具备标题带、背景与边框                |
| 点选行为       | 点任一成员即选中整组               | 点子元素直选子元素本身，点容器标题/边框才选容器 |
| 移动/删除/复制 | 选区已是全集，平铺操作             | 选区仅含容器，执行时级联携带子元素              |
| 层级关系       | 建组时一次性归拢 zOrder            | 容器 `zOrder` 恒低于其全部子元素                |
| 共存规则       | 容器不可编组（`groupable: false`） | 容器内部的子元素可自由互相编组                  |

**明确边界**：单层归属（不做嵌套容器）、不裁剪越界子元素、不因创建容器自动吞并画布既有元素、缩放容器不缩放子元素。

## 2. 数据模型与归属不变量

### 2.1 `FrameSchema` 与 `ParentIdField`

- **`FrameSchema`**：`title`（单行纯文本）、`color`（背景色）、`fill`（`solid | none`）、`borderColor` / `borderWidth` / `borderStyle`（`solid | dashed | none`）、`headerSide`（`'top'` 顶部标题带 / `'left'` 左侧表头列）、`titleColor`、以及 optional `lanes?: string[]`（最多 8 条，仅 `headerSide === 'left'` 且 `lanes.length >= 2` 生效）。
- **`ParentIdField`**：optional `parentId` 混入自由元素 schema（`SHAPE / TEXT / STICKY / IMAGE / PEN / SYMBOL / COMPARTMENT / LINE`）；`FRAME`、树形图、`LIFELINE`、`ACTIVATION` 不带该字段。

### 2.2 归属六大不变量

1. **单层性**：`parentId` 只能指向存活 `FRAME`，`FRAME` 自身无 `parentId`。
2. **连线排除**：连线（自由与锚定）不参与归属判定与容器级联，位置由锚定系统拥有。
3. **层级不变量**：容器 `zOrder` 恒小于其全部子元素（归属写入与图层命令后经 `clampFrameZOrder` 钳制；粘贴时容器先入批）。
4. **孤儿容忍**：父容器被删除或隔离时不主动擦除子元素 `parentId`，读取侧按顶层处理，保证 undo 恢复父容器后归属自动复活。
5. **单一写入口**：仅 `FrameService` 可写入 `parentId`（创建时全含、拖放/粘贴落点三态、右键「移出容器」）；undo/redo 还原不重判。
6. **单撤销原子性**：归属写入与触发操作同处一个 Yjs 事务或同一撤销捕获窗。

### 2.3 落点几何三态判据（`frameOps.resolveParentUpdate`）

采用世界 AABB 与滞回带判定，避免拖动跨边时抖动改父：

1. 当前已有存活父容器且仍完全包含元素 → 保持不变；
2. 否则查找完全包含元素的所有存活容器，取 `zOrder` 最上者设为新父；
3. 否则若与当前父容器完全不相交 → 清父（写 `parentId: undefined`）；
4. 其余相交状态 → 保持原状。

## 3. 几何、多泳道布局与命中设计

常量与几何单源位于 `frameGeometry.ts`（默认尺寸 `320×220`，最小 `40×40`）：

- **单泳道容器**：`headerSide === 'top'` 顶部标题带高 `28px`；`headerSide === 'left'` 左侧表头列宽 `112px`。
- **多泳道容器（`headerSide === 'left'` 且 `lanes.length >= 2`）**：
  - 左侧采用双列水平表头：池表头列宽 `88px`（`FRAME_POOL_HEADER_WIDTH`）+ 次级泳道表头列宽 `88px`（`FRAME_LANE_HEADER_WIDTH`），泳道按容器高度等分，泳道间绘制贯通水平分割线；
  - 所有泳道共用同一池容器的单层 `parentId` 归属，不引入嵌套容器。
- **命中区域**：`FrameVm.hitTestPoint` 仅命中「**池标题带 ∪ 泳道表头带 ∪ 边框环**」（边框环宽为 `8 / vpScale`、世界值上限 `32px`）。容器内部空白不拦截指针，保证拖入与点选内部子元素无阻。
- **框选口径**：仅当容器被框选矩形**完全包含**时入选；入选容器的子元素从选区中归并剔除，且若容器子元素包含已选编组成员则容器不入选（不拆组）。

## 4. 交互设计：级联操作、标题编辑与预设体系

- **级联移动 / 删除 / 复制**：通过 `composeCascadeLookup` 与激活条随行钩子合成统一 `IFrameLookup`——拖动、键盘微移、删除、复制/剪切容器时自动携带全部存活子元素（选区仍保持展开前集合）；拖拽预览中的子元素同步排除出参考线参照集。
- **对齐与分布**：容器本身不参与多选对齐/分布（避免子元素脱节），容器内部子元素照常参与。
- **右键「移出容器」**：选中集存在 `parentId` 时显示，统一经 `FrameService.detachSelection` 清父。
- **标题与泳道名编辑**：双击或再点已选中标题/泳道表头进入 `EditingService` `plain` 内核（`nodeKey: 'title'` 或 `'lane:i'`；单行、Enter 恒提交、Esc 丢弃、空名保留；编辑时仅隐藏对应标题防止重影）。
- **ActionBar**：单选容器提供背景色、边框色、边框线型、边框宽度、标题位置（顶/左）五项；`headerSide === 'left'` 时额外提供「泳道」数量切换（`1 / 2 / 3 / 4`，单步撤销，保留已有泳道名）。
- **跨图种预设机制（`FrameService.createPreset`）**：
  - 普通容器工具（快捷键 `C`）无预设，默认置顶创建；
  - 时序图组合片段（`alt / opt / loop / par`、`fill: 'none'`）、UML 包（`package`）、BPMN 单/多泳道池复用 `FrameService` 处理器并注入 `createPreset`（带预设创建的容器默认置底防遮挡）；
  - 各复合工具服务严格按**自身预设引用归属**清理 `createPreset`，离开工具或切换图元时互不误杀。
