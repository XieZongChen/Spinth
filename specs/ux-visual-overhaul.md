# Spinth 交互与视觉体验全面升级规划（UX & Visual Overhaul）

> 本文档为进行中的大型体验升级总纲，聚焦**设计规范、交互状态机、模块边界与分批实施拆解**。
> 后续按批次产出独立实施 Prompt 交由执行代理落地，由架构与设计侧逐批审查；全部交付完成后，持久设计沉淀回 `docs/` 对应域文档并清理本提案。

---

## 1. 背景诊断与设计北极星

### 1.1 核心诊断

spinth 当前已完成单机本地优先基线与七类专业常见图底座（流程图、树形图、网络符号、容器/泳道、UML 时序、UML 类图/ER、BPMN 2.0），底层架构（Yjs 事务、正交避障、双内核文本、按需渲染）非常扎实；但用户感知层仍停留在**「工程功能验证态」**：

1. **视觉主次失衡**：17 个按钮平铺在底部超宽工具坞，44px 满宽硬边顶栏截断画布，缺少「画布是绝对主角」的轻盈悬浮感。
2. **图元生硬扁平**：便签无投影仅 4 色、形状默认 0 圆角且色板 tooltip 直接暴露裸 hex、容器像传统硬边方框、画布内文字硬编码系统 `sans-serif` 与 UI 字体割裂。
3. **选区与辅助线压迫感强**：单选叠 8% 蓝蒙层导致调色失真，8×8 直角方柄偏旧，2px 满屏横贯红参考线过于刺眼。
4. **高频肌肉记忆缺失**：无元素 Hover 轮廓、无 `Alt+拖拽` 复制、无 `Cmd+D` 智能连拍、`Cmd+A` 全选被禁用、无中键平移、多选不能批量改样式、无富文本格式按钮、新建画布后无法找回本机历史画布。

### 1.2 五条设计北极星

| 原则         | 具体含义                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| **画布优先** | 去除满宽硬边顶栏，全部铬件改为四角/底部轻盈悬浮岛，点阵画布自然延伸至视口四边                        |
| **高频分层** | 底部主坞收敛至 7–8 个高频白板核心工具；七类专业图收进带分组标题、中文名与搜索的图形库面板            |
| **零摩擦感** | 补齐 Hover 反馈、克隆/复写/全选/中键平移、多选批改、双击与直打编辑、1:1 放置预览等现代白板肌肉记忆   |
| **克制质感** | 统一轻阴影、微圆角、柔和双主题色板、语义色名、1px 局部对齐线、透明内区选框与实时尺寸胶囊             |
| **铁律不破** | 严守八条铁律与渲染同步六原则：写操作只走 Yjs、渲染只订阅 Yjs、rem 字号、WCAG AA 对比度、首屏 JS 预算 |

---

## 2. 现状问题全景矩阵

| 维度            | 当前痛点                                                            | 主要代码锚点                                                                     | 目标体验                                                          |
| --------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| **顶栏壳层**    | 满宽 44px 固定条 + 硬底边，显示不可编辑随机 8 位 `docId`            | `packages/app/src/App.tsx`                                                       | 左上/右上圆角悬浮岛，支持点击重命名画布标题、快速打开画布列表     |
| **底部工具坞**  | 14 工具 + 3 动作 = 17 钮平铺；原生 `title`；二级菜单无字图标墙      | `packages/react/src/components/Toolbar.tsx`、`ToolFlyout.tsx`                    | 精简 8 键主坞 + 自研 Tooltip；专业图进可搜索分组抽屉（图标+名称） |
| **画布导航**    | 缩放胶囊仅 `−/百分比/+`，无菜单、无网格显式入口、无快捷键表         | `packages/react/src/components/ZoomControl.tsx`                                  | 左下 Undo/Redo 岛；右下缩放菜单（预设倍率/网格/小地图/`?` 面板）  |
| **选区与手柄**  | 单选叠 8% 蓝蒙层污染选色；直角 8×8 方柄；无缩放实时尺寸提示         | `packages/core/src/common/selectionStyle.ts`、`rectEditorVm.ts`                  | 单选纯透明内区 + 1.5px 边线；圆形白心轻阴影手柄；实时 `W×H` 胶囊  |
| **参考线**      | 2px 满屏横贯实红线，拖拽时压迫感强                                  | `packages/core/src/platform/refLine/refLineVm.ts`                                | 1px 细品红/珊瑚红线，仅连接对齐对象区间并附微小端标               |
| **画布图元**    | 便签无投影仅 4 色；形状 0 圆角且裸 hex；容器直角；裸 `sans-serif`   | `stickyVm.ts`、`shapeVm.ts`、`frameVm.ts`、`mind/style.ts`                       | 柔和投影、微圆角、8–12 语义命名色板 + 自定义取色、统一字体族      |
| **浮动操作栏**  | 11 按钮无分组挤一排；Popover 色块无选中环；无富文本按钮；多选无样式 | `ActionBar.tsx`、`PopoverControl.tsx`、`boardActionBar.ts`                       | 分组分隔线 + 色块选中环 + `B/I/U/S` 富文本 + 多选批量改样式       |
| **核心手势**    | 无 Hover 轮廓、`Alt+拖`、`Cmd+D`、`Cmd+A`、中键平移、`grabbing`     | `selectorService.ts`、`selectorDragOps.ts`、`shortcuts.ts`、`viewportService.ts` | 全量补齐现代白板高频手势，空格临时平移不引起工具坞闪烁            |
| **编辑与创建**  | 单击已选即编辑易误触；无直打编辑；`ToolGhost` 仅 32px 图标标        | `ToolGhost.tsx`、`textService.ts`、`stickyService.ts`                            | 双击进编辑 + 选中图形/便签直打输入；1:1 半透明放置轮廓预览        |
| **多画布/模板** | 新建后无法找回本机历史画布；空画布仅两行灰字                        | `App.tsx`、`dbMaintenance.ts`                                                    | 「我的画布」本地管理抽屉 + 空画布 6 类专业图一键示例模板卡        |

---

## 3. 整体信息架构与视觉规范蓝图

### 3.1 桌面端画布空间布局（目标态）

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  ╭───────────────────────────────╮              ╭─────────────────────────╮  │
│  │ [Logo] 未命名画布 ▾ │ ≡ 画布  │              │ ● 已保存  [导出]  [🌙] │  │
│  ╰───────────────────────────────╯              ╰─────────────────────────╯  │
│                                                                              │
│  ╭────────────────────╮                                                      │
│  │ 专业图表库（可折叠）│         （点阵无限画布延伸至视口四边）                │
│  │ [ 🔍 搜索图元... ]  │                                                      │
│  │ ▸ 流程图（20）      │           ╭──────────────────────────╮              │
│  │ ▸ 网络符号（13）    │           │ ActionBar（按功能分组）  │              │
│  │ ▸ 时序图（10）      │           ╰──────────────────────────╯              │
│  │ ▸ UML 类图 / ER     │                   ┌────────────┐                    │
│  │ ▸ BPMN 2.0          │                   ○ 选中元素    ○                    │
│  │ ▸ 容器与泳道        │                   └────────────┘                    │
│  ╰────────────────────╯                      [ 160 × 96 ]                    │
│                                                                              │
│  ╭─────────╮       ╭─────────────────────────────────╮     ╭──────────────╮  │
│  │ ↶ │ ↷ │       │ ↖  ✋  ▢  🗒  T  ↗  ✎  🧹 │ ⊞ ▾ │     │ − 100%▾ + │ ? │  │
│  ╰─────────╯       ╰─────────────────────────────────╯     ╰──────────────╯  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 统一视觉设计规范

#### 表面与层级（DOM 悬浮岛）

- **背景与磨砂**：悬浮岛使用半透明表面 + 轻度背景模糊（`bg-surface/92 backdrop-blur-md`），搭配细腻 1px 描边（`border-edge`）与分层阴影（`shadow-dock` / `shadow-pop`），浅/深双主题下均保持柔和层次感。
- **圆角阶梯**：悬浮主胶囊 `rounded-2xl`（`16px`）、面板/抽屉 `rounded-xl`（`12px`）、按钮项 `rounded-lg`（`8px`）、微徽标/快捷键 `rounded-md`（`6px`）。
- **间距与分组**：ActionBar 内不同语义区之间统一插入 `h-4 w-px bg-edge` 细分隔线，按钮尺寸保持 `28×28`（`h-7 w-7`）或 `32×32`（主工具 `36×36`），保证点击舒适度与 WCAG 2.5.8 目标下限（`>= 24×24`）。

#### 色板与命名规范（告别裸 Hex）

- **便签色板（8 色柔和纸感）**：暖黄 `#fff3b0`、浅杏 `#ffe0b2`、薄荷 `#d1fae5`、天蓝 `#dbeafe`、薰衣草 `#ede9fe`、樱粉 `#fce7f3`、雾灰 `#f1f5f9`、纯白 `#ffffff`；每一项带可读中文 `label`（如「暖黄」「薄荷绿」），不再拿 hex 当 label。
- **形状填充色板（10 色 + 无填充 + 自定义色）**：柔和浅色系（6 色）+ 中性色（纯白/浅灰/深炭黑）+ 强调色 + `none` 无填充 + 底部自定义取色入口（原生 `<input type="color">` 封装或轻 hex 输入）。
- **选中环统一**：所有 `PopoverControl` 与 `ToolFlyout` 的色块选中态统一使用 `ring-2 ring-accent ring-offset-2 ring-offset-surface`（或内嵌微小对勾图标），确保浅色/白色色块在浅色面板上同样清晰可辨。

#### 画布图元视觉语言

- **便签**：圆角 `8px`，移除生硬深色 1px 轮廓，改用柔和双层底影（PIXI 轻量预绘圆角投影矩形，零 Filter 性能开销），文字默认居中或舒适内边距 `16px`。
- **形状**：默认创建型支持微圆角（`round-rect` 默认 `8px` 圆角或 `rect` 保持直角的清晰区分），默认描边宽 `1.5px`、更克制的默认配色；所有图元文本默认字体从裸 `sans-serif` 统一为与 UI 协调的无衬线字体栈（并开放「无衬线 / 等宽 / 手写风」三档可选 `fontFamily`）。
- **选区与手柄**：
  - 悬停未选中图元：1px 浅强调蓝轮廓（`alpha: 0.65`），无填充；
  - 单选图元：1.5px 选中蓝边线，**无内部 8% 蒙层**；四角 `8px` 直径圆形白心手柄 + 1.5px 蓝边 + 轻阴影；
  - 框选橡皮筋：保持 `1px` 蓝边 + `8%` 透明蓝填充；
  - 缩放中：底边下方居中悬浮实时 `W × H` 蓝色胶囊（屏幕恒定字号 `11px`）。
- **智能对齐参考线**：线宽由 `2px` 降为 `1px`（屏幕恒定），色值采用柔和品红/珊瑚红（`#f43f5e`），线段起止裁剪为**参与对齐元素外接矩形的联合区间**（不再横穿整屏），两端绘制 `3px` 垂直端标；等间距胶囊维持清晰紧凑样式。

---

## 4. 分批实施路线图（3 阶段 · 8 批次）

各批次严格解耦、独立可测、可单独提交与评审；依赖关系如下：

```text
[P0 交互底座] Batch 1（高频手势/Hover/全选/克隆/中键）
      │
      ├──► [P0 画布视觉] Batch 2（选区/手柄/尺寸胶囊/1px 局部参考线）
      │
      ├──► [P0 图元质感] Batch 3（便签/形状/容器/脑图质感 + 色板语义名 + 字体）
      │
      └──► [P0 壳层重构] Batch 4（悬浮岛顶栏 + 精简主坞 + 图表库抽屉 + Zoom 菜单 + 快捷键表）
                │
                ├──► [P1 效率增强] Batch 5（ActionBar 分组 + 富文本工具 + 多选批改样式）
                ├──► [P1 编辑预览] Batch 6（双击/直打编辑 + 1:1 放置幽灵预览）
                └──► [P1 资产与冷启动] Batch 7（本地画布管理器 + 空画布一键模板）
                          │
                          └──► [P2 进阶能力] Batch 8（元素锁定 + 格式刷 + 小地图 + 旋转/多选缩放）
```

---

### Batch 1（P0）：高频白板肌肉记忆与交互底座

**目标**：消除「不好用、不跟手」的最大体感缺口，让画布基础操作对齐主流白板直觉。

#### 1. 功能与交互规格

- **元素 Hover 轮廓高亮（`HoverVm`）**：
  - `cursor` 模式下非拖拽/非框选时，指针移过任意未选中图元，在 `optionLayer` 渲染 `1px`（`/scale` 补偿）柔和选中蓝轮廓（`alpha: 0.65`，零填充）；
  - 针对 `FRAME`（仅标题带与边框环命中）与 `LIFELINE`（支持 `getSelectionOutline()` 探针）沿用同源轮廓几何；
  - 拖拽、框选、编辑态、只读态、指针移出画布时自动隐藏；同 id 短路不重复重绘。
- **全选（`Cmd/Ctrl + A`）**：
  - `KeyboardService` 注册 `edit.selectAll`（`cmd+a` / `ctrl+a`），阻止浏览器默认文本全选，选中当前画布全部可选图元（排除已锁定件，若后续引入锁定）；
  - `ContextMenu.tsx` 解除「全选」的 `disabled: true`，画布为空时禁用、非空时可用；
  - `BoardPublicApi` 公开 `selectAll()` 并在 `BOARD_PUBLIC_MEMBERS` 登记。
- **复写（`Cmd/Ctrl + D`）与智能连拍**：
  - 在选中集上执行深拷贝克隆（复用剪贴板快照 + 内部连线引用重映射纯函数，确保复制「两形状+连线」时连线自动指向新副本，且单事务一步撤销）；
  - 默认偏移 `(+24, +24)`（世界坐标）；若用户连续执行 `Cmd+D → 拖移到 (dx, dy) → 再按 Cmd+D`，按最近一次相对位移 `(dx, dy)` 自动等距连拍；切换选区或编辑其他内容后重置记忆位移。
- **`Alt / Option + 拖拽` 克隆**：
  - `SelectorService` 在拖拽起点（首次越过 `DRAG_TRACTION_SCREEN`）检测到 `e.altKey === true` 时，立即克隆选中集（含容器级联与内部连线重映射），原件留在原地不动，拖拽预览与松手落库作用于新副本；整个克隆 + 移动合并为单一 Yjs 事务（一步 `Cmd+Z` 撤销克隆）；
  - 若拖拽中途取消（`Esc` / `pointercancel`），回滚并移除临时副本（或采用纯预览幽灵直至松手再单事务写库，优先**松手单事务落库**以严格遵守「交互期零写库」铁律！）。
- **视口平移体验升级**：
  - 支持**鼠标中键（`button === 1`）按住拖拽平移**，无需切换工具；
  - 空格键（`Space`）临时平移改为直接激活视口 `drag` 插件 + 切换画布 `grab / grabbing` 光标，**不再改写 `cursorMode$`**（消除底部工具坞反复闪烁跳橙色的问题）；
  - `hand` 模式或临时抓手按下期间光标切为 `grabbing`，松开恢复 `grab`。

#### 2. 涉及文件与契约

- `packages/core/src/platform/selection/hoverVm.ts`（新建）
- `packages/core/src/platform/selector/selectorService.ts`、`selectorDragOps.ts`
- `packages/core/src/platform/clipboard/`（提取纯快照克隆与重映射 helper 供 `duplicate` 与 `Alt+drag` 复用）
- `packages/core/src/platform/keyboard/shortcuts.ts`、`keyboardService.ts`
- `packages/core/src/platform/viewport/viewportService.ts`、`viewportPointerInput.ts`
- `packages/core/src/board/api/boardPublicApi.ts`、`boardCommands.ts`
- `packages/react/src/store/commands.ts`、`packages/react/src/components/ContextMenu.tsx`

#### 3. 验收与测试要点

- 单测：纯函数覆盖智能连拍位移记忆/重置、克隆引用重映射、`HoverVm` 显隐与短路。
- E2E：验证 Hover 轮廓出现/消失、`Cmd+A` 选中全部并可删除、`Cmd+D` 含连线克隆与一步撤销、`Alt+拖` 原件不动+新件落位+一步撤销、中键拖拽平移、按住 `Space` 平移不改变工具坞激活钮。
- 回归守卫：确认 `Alt+拖` 在拖拽途中零 Yjs 写入（严守铁律 3），不影响现有 `renderSync.test.ts`。

---

### Batch 2（P0）：选区、手柄、尺寸胶囊与 1px 局部参考线

**目标**：让画布交互视觉从「粗糙蓝框+满屏红线」升级为精致现代白板水准。

#### 1. 功能与交互规格

- **选区框去蒙层**：
  - `selectionStyle.ts`：单选/多选外框 `SELECTION_FILL_ALPHA` 置为 `0`（仅 `SelectorVm` 框选橡皮筋保留 `0.08` 淡蓝填充），边框线宽收敛为 `1.5px`（屏幕恒定），圆角保持克制（`2px` 或贴合外框直角以对齐四角手柄）。
- **圆形白心轻投影手柄**：
  - `rectEditorVm.ts`：四角手柄改为半径 `4.5px`（直径 `9px`，`/scale` 补偿）圆形白心 + `1.5px` 选中蓝描边 + 底部 `1px` 极淡暗影环；hover 手柄时轻度放大至 `5.5px` 半径提供触觉反馈。
- **实时尺寸胶囊（`W × H`）**：
  - 缩放拖拽期间，在选区底边中点下方 `10px`（屏幕恒定）显示蓝色圆角数字胶囊（如 `160 × 96`，取整世界像素），松手自动隐藏；支持暗/浅双主题高对比白字。
- **1px 局部智能参考线**：
  - `refLineService.ts` / `refLineMath.ts`：对齐命中结果除了输出对齐轴坐标 `pos`，同时输出该对齐线上全部参与矩形的跨度区间 `[spanStart, spanEnd]`；
  - `refLineVm.ts`：线宽 `1px`（`/scale` 补偿），色值 `#f43f5e`，只绘制 `[spanStart - 6/scale, spanEnd + 6/scale]` 局部线段，并在对齐端点画 `3px` 小十字/端标；
  - 保留等间距桥线与数字胶囊，视觉协调统一为同色系或柔和珊瑚橙。

#### 2. 涉及文件与契约

- `packages/core/src/common/selectionStyle.ts`
- `packages/core/src/platform/selection/selectionVm.ts`
- `packages/core/src/platform/rectEditor/rectEditorVm.ts`、`rectEditorService.ts`
- `packages/core/src/platform/refLine/refLineMath.ts`、`refLineService.ts`、`refLineVm.ts`

#### 3. 验收与测试要点

- 单测：更新 `refLineService.test.ts` 验证对齐线跨度区间计算；确认 `renderSync.test.ts` 全绿。
- E2E：验证缩放期 `W × H` 尺寸胶囊出现且读数与目标尺寸一致、松手隐藏；验证单选图形时选区无内部蓝蒙层。
- 视觉基线：本批若仅改动选中态/参考线（非静态截图态），现有 `visual.spec.ts` 基线零破坏；若有影响须显式评估。

---

### Batch 3（P0）：画布图元质感、语义色板与字体统一

**目标**：让画布上创建出来的便签、图形、容器、思维导图一眼显得现代、柔和、有呼吸感。

#### 1. 功能与交互规格

- **便签视觉与色板升级**：
  - `STICKY_COLOR_PALETTE` 从 4 色扩充至 **8 色柔和纸感色板**，每项配语义中文名（暖黄/浅杏/薄荷绿/天空蓝/薰衣草/樱花粉/雾灰/纯白），旧文档 4 色及历史语义名 100% 兼容；
  - `stickyVm.ts`：圆角升至 `8px`，移除 `darkenHex(..., 0.22)` 生硬描边，改用柔和双层底影（在 `bg` 底层绘制 2 层偏移极淡黑色圆角矩形模拟纸张悬浮阴影，纯 Graphics 零 Filter 开销；深色模式下适度加深阴影与微弱亮边保证辨识度）；内边距 `16px`。
- **形状默认样式与语义色板**：
  - `SHAPE_PALETTE` 扩至 10 色柔和现代色板，所有色块项具备可读中文 `label`（消除 Tooltip 裸 hex 码）；
  - ActionBar 颜色面板底部增加轻量**自定义颜色入口**（打开原生取色器或直接输入 `#RRGGBB`，校验合法 6 位 hex 后写入）；
  - 保留老文档零迁移原则（已有数据的 `shapeType / color / borderWidth` 渲染不变）；工具默认值可优化新创建矩形的观感（如默认 `round-rect` 或更柔和的边框色与 `1.5px` 描边）。
- **容器（Frame）现代卡片化**：
  - `frameVm.ts`：常规容器增加柔和圆角（`10px`，多泳道 BPMN 池保持规范直角以免失真），标题带采用更轻盈的柔和底色或精致内边距，边框默认色更克制（浅色 `#cbd5e1` / 深色适配）。
- **思维导图轻量化视觉**：
  - `mind/style.ts`：中心主题从厚重 `#1f2937` 升级为现代品牌强调色或更优雅的圆角卡片（带轻阴影），节点圆角 `8px`，一级分支色板调校为高辨识度柔和饱和色，层级间距更舒展。
- **画布字体统一与三档字体族**：
  - 画布文字默认字体从裸 `sans-serif` 统一为与 UI 一致的无衬线字体栈（`'Nunito Variable', 'Nunito', -apple-system, 'PingFang SC', sans-serif`）；
  - 在 `TypoFields` schema 中可选新增 `fontFamily?: 'sans' | 'mono' | 'hand'`（optional 零迁移），支持在 ActionBar 切换无衬线 / 等宽代码 / 手写体风格，PIXI 渲染、Canvas 测量与 TipTap 编辑器三处同源消费。

#### 2. 涉及文件与契约

- `packages/core/src/types/`（`TypoFields` 可选 `fontFamily` zod schema）
- `packages/core/src/actionBarOptions.ts`（语义色名表、扩展色板、字体族选项）
- `packages/core/src/widgets/sticky/stickyVm.ts`、`stickyService.ts`
- `packages/core/src/widgets/shape/shapeVm.ts`、`shapeStyle.ts`、`shapeService.ts`
- `packages/core/src/widgets/frame/frameVm.ts`、`frameGeometry.ts`
- `packages/core/src/widgets/tree/kinds/mind/style.ts`
- `packages/core/src/platform/textEngine/measure.ts`、`docDisplay.ts`、`richTextEditor.ts`
- `packages/react/src/components/PopoverControl.tsx`（支持自定义取色入口）

#### 3. 验收与测试要点

- 对比度守卫：所有新增色板上的默认自适应字色须通过 `contrastRatio >= 4.5` 单测校验。
- 视觉基线：本批改变便签/形状/容器/脑图静态渲染效果，**需要同步更新 `visual.spec.ts` 双平台基线（`darwin` + `linux`）**并在评审中人工对比前后截图。
- 兼容性：既有旧文档字段（如旧 4 色便签、缺省 `fontFamily`、缺省 `borderWidth`）加载无报错、不崩布局。

---

### Batch 4（P0）：悬浮岛壳层、精简主工具坞与专业图表库面板

**目标**：彻底告别「后台管理顶栏 + 17 键超宽底坞」，建立清晰、现代、轻盈的桌面白板界面骨架。

#### 1. 功能与交互规格

- **四角悬浮岛壳层（替代 44px 满宽顶栏）**：
  - **左上悬浮岛**（`fixed/absolute top-3 left-3`）：品牌标 + **可编辑画布标题**（单击或双击进入行内重命名，持久化到本机画布元数据）+ 主菜单按钮（整合：新建画布、导出/导入 `.spinth.zip`、导出画布 PNG、网格吸附开关、本地存储详情）；
  - **右上悬浮岛**（`top-3 right-3`）：精简保存状态入口（点击开 `StoragePanel`）+ 主题切换按钮 + 只读徽标（仅只读态出现）；
  - **坐标偏移审计（CRITICAL）**：移除顶部 44px `<header>` 后，`<main>` 占满整个 `100dvh` 视口，`TOPBAR_HEIGHT`（若仍被 E2E 或坐标换算引用）必须同步归零并全量核查 `toScreenPoint` / `ActionBar` / `TreeAddButtons` / `ContextMenu` 定位公式，绝不留 44px 偏差！
- **精简主工具坞（底部居中）+ 独立 Undo/Redo 岛（左下）**：
  - **左下浮岛**：`撤销`、`重做` 两键（带快捷键 Tooltip）；
  - **底部主坞（8 核心工具 + 专业图库入口）**：`选择 (V)`、`抓手 (H)`、`形状 (R)`、`便签 (S)`、`文本 (T)`、`连线 (L)`、`画笔 (P)`、`橡皮 (E)` | 分隔线 | **`图表库 (D)`**（或展开左侧面板，默认整合树形图、容器/泳道、网络符号、时序图、类图/ER、BPMN）；
  - **主工具 Tooltip 统一**：全部主工具按钮接入自研 `Tooltip`（带名称 + 快捷键键帽，如 `矩形` `R`），废弃原生延迟 `title`；
  - 保留全部单字母快捷键（`N / C / M / O / Q / U / B`）照常可用，切到对应专业图工具时主坞右侧「图表库」按钮高亮并显示当前激活图元标。
- **可搜索、带分组标题与中文标签的专业图表库抽屉（左侧悬浮面板）**：
  - 宽度 `260px`、可一键收起/固定，顶部带**实时中文/英文关键词搜索框**（如搜「网关」「数据库」「泳道」「生命线」「1:N」立即过滤）；
  - 内部按图种折叠分组：基础形状（20 型）、树形图（脑图/组织架构）、容器与泳道、网络拓扑符号（13）、UML 时序图（10）、UML 类图与 ER、BPMN 2.0（含「校验流程」入口）；
  - 每个图元项采用「**图标 + 中文名**」2 列或 3 列网格卡片，彻底解决纯图标墙认不出的痛点；点击即选中该工具变体并可在画布创建。
- **右下角缩放岛升级 + 快捷键速查弹窗（`?`）**：
  - `ZoomControl` 点击百分比展开菜单：`缩小`、`放大`、`缩放至 50% / 100% / 200%`、`适应屏幕 (F)`、分隔线、`网格吸附开关`；
  - 缩放岛右侧紧邻 `?` 按钮（同时绑定 `?` 快捷键），弹出分类清晰的**快捷键速查面板**（数据源直接消费 `DEFAULT_SHORTCUTS`，单一事实源永不漂移；打 `data-spinth-ui-modal` 静默画布快捷键，`Esc` 关闭）。

#### 2. 涉及文件与契约

- `packages/app/src/App.tsx`、`ProjectMenu.tsx`、`StorageStatusButton.tsx`、`ReadOnlyNotice.tsx`
- `packages/react/src/components/Toolbar.tsx`、`ToolFlyout.tsx`、`toolbarCompositeTools.ts`
- `packages/react/src/components/DiagramLibraryPanel.tsx`（新建：左侧可搜索图表库抽屉）
- `packages/react/src/components/ZoomControl.tsx`、`ShortcutHelpModal.tsx`（新建）
- `packages/react/src/components/Tooltip.tsx`（支持可选 `shortcut?: string` 键帽展示）
- `packages/core/src/platform/keyboard/shortcuts.ts`（导出分类元数据供快捷键面板消费）

#### 3. 验收与测试要点

- **E2E 选择器迁移清单**：必须保留或同步更新所有 `data-spinth-toolbar`、`data-spinth-zoom`、`data-spinth-project-menu`、`data-spinth-storage-button`、`data-spinth-doc-id` 等稳定钩子，并更新受 44px 顶栏移除影响的坐标/高度断言（如 `HEADER_H`、`a11yLayout.spec.ts` `Z1`、`textScale.spec.ts`）。
- 可访问性检查：全浮岛在浅/深双主题下通过 `a11y.spec.ts` 对比度矩阵；`rovingFocus` 与 `Tab` 序在 8 次内仍可达 `#stage-container`；200% 缩放（`Z1/Z2`）零越界、零裁字；`check-font-units.mjs` 100% rem 合规。

---

### Batch 5（P1）：ActionBar 分组重构、富文本工具条与多选批改样式

**目标**：让属性编辑区直观、高辨识度，释放底层 TipTap 富文本与批量编辑的生产力。

#### 1. 功能与交互规格

- **ActionBar 视觉分组与 Popover 选中环**：
  - `IActionBarItem` 新增可选 `group?: string`（或显式 `kind: 'divider'`），按「形态/类型 | 颜色与边框 | 排版与富文本 | 通用动作」插入 `h-4 w-px bg-edge` 分隔线；
  - `PopoverControl.tsx`：色块选项选中态渲染 `ring-2 ring-accent ring-offset-2 ring-offset-surface`（与 `ToolFlyout` 统一），图标/文字选项使用柔和主题高亮底；
  - 面板带轻微入场动效（遵守 `prefers-reduced-motion`）。
- **内联富文本格式按钮（`B / I / U / S` + 列表）**：
  - `EditingService` / `RichTextEditor` 暴露只读活动格式状态流 `richFormatState$`（`{ bold, italic, underline, strike, bulletList, orderedList }`）与命令 `toggleRichMark(mark)`；
  - 当正在编辑 `TEXT / STICKY / SHAPE`（html 内核激活）或选中富文本控件时，ActionBar 展示 `B / I / U / S` 切换按钮（点击时通过 `onPointerDown={e => e.preventDefault()}` 保护编辑器选区不失焦！）；
  - 校验 `@tiptap/extension-underline` 与 `htmlDoc.ts` / `docDisplay.ts` 渲染闭环，确保加粗/斜体/下划线/删除线退出编辑后在 PIXI 渲染完全一致。
- **多选批量修改样式**：
  - `boardActionBar.ts`：多选（`ids.length > 1`）时，除了保留 8 向对齐/分布与编组/解组（折叠进一个「对齐/分布 ▾」Popover 防止多选 ActionBar 过长！），自动计算选中集的**公共可编辑样式交集**：
    - 全为 `SHAPE` / `STICKY` / `FRAME` 等支持填充色的元素 → 展示「填充色」Popover（值一致显示该色，不一致显示多色混合态图标）；
    - 均支持边框或字号/字色 → 展示对应批量样式项；
  - `updateSelectedStyle` 在单次 Yjs 事务内批量更新全部选中件，支持一步 `Cmd+Z` 整体撤销。

#### 2. 涉及文件与契约

- `packages/core/src/types/`（`IActionBarItem`、`IRichFormatState`）
- `packages/core/src/platform/textEngine/richTextEditor.ts`、`editingService.ts`、`htmlDoc.ts`
- `packages/core/src/board/api/boardActionBar.ts`、`boardPublicApi.ts`
- `packages/core/src/board/commands/styleCommands.ts`（或对应样式分发命令文件）
- `packages/react/src/components/ActionBar.tsx`、`PopoverControl.tsx`、`store/spinthStore.ts`

#### 3. 验收与测试要点

- 单测：多选公共样式交集求值纯函数、批量更新单事务撤销、富文本 mark 状态同步。
- E2E：选中文本拖选局部文字点 ActionBar `B / I / U` 不丢焦且退出后 PIXI 渲染含对应 marks；多选 3 张便签一键改色 + 一步撤销。
- 首屏预算检查：确认不把 TipTap 引入首屏 `modulepreload`（`check-debug-bundle.mjs` + `check-bundle-budget.mjs` 必过）。

---

### Batch 6（P1）：自然文本编辑手感与 1:1 放置幽灵预览

**目标**：让“建元素 → 写文字”这一白板最高频循环零阻塞、所见即所得。

#### 1. 功能与交互规格

- **双击进编辑 + 选中即打字（Type-to-Edit）**：
  - 单选 `SHAPE / STICKY / TEXT` 时，直接按下可打印字符（非 `Cmd/Ctrl/Alt` 修饰组合、非已绑定快捷键？**注意冲突裁决**！）：
    - **明确的快捷键冲突规则**：单选 `SHAPE / STICKY` 时，**按 `Enter` 立即进入文本编辑**（行业最稳妥、零快捷键冲突！），或用户双击图元进入编辑；若希望支持纯字母直打，需在设计评审时确认是否仅对非工具键生效或统一用 **`Enter` + 双击**（推荐先落地 **双击 + `Enter` 进入编辑**，彻底消除与 `R/S/L/T/V/F` 单字母工具键的冲突，同时保留单击选中只做选中不误弹编辑框！）。
  - **新建便签 / 文本即刻可写**：单击放置新便签后自动选中并进入编辑态（光标就绪直接打字，`Esc` 退出并回选择或保持连续放置模式可选）。
- **1:1 半透明轮廓幽灵预览（`ToolGhost` 升级）**：
  - 当激活 `sticky`（`180×180`）、`shape`（默认 `120×80` 按当前 `shapeType`）、`frame`（默认容器框）、`mind / org`（根节点轮廓）时，`ToolGhost` 根据当前 `vpScale$` 渲染**真实缩放比例的半透明轮廓预览**（便签带当前默认底色 + 虚影投影，形状带当前选型轮廓），鼠标指哪落哪、真正所见即所得；
  - 缩放比例极端小或大时做合理可视下限保护；`pen / eraser / line` 维持轻量光标/笔刷圆圈提示。

#### 2. 涉及文件与契约

- `packages/core/src/platform/selector/selectorService.ts`、`selectorDragOps.ts`（区分单击选中与双击进编辑；`Enter` 进编辑）
- `packages/core/src/platform/keyboard/shortcuts.ts`（单选图元按 `Enter` 触发 `editSelectedText()`）
- `packages/core/src/widgets/sticky/stickyService.ts`
- `packages/react/src/components/ToolGhost.tsx`

#### 3. 验收与测试要点

- **重要 E2E 影响说明**：仓库现有部分测试（如 `textEditText.spec.ts`、`shape.spec.ts`）可能通过「单击已选中图形」触发编辑，调整触发手势时须同步核查并更新相关 E2E 用例，明确契约写入 `docs/03-render-and-interaction/text-and-editing.md`。
- 单测与 E2E：验证双击进编辑、`Enter` 进编辑、新建便签直打、`ToolGhost` 尺寸随 `vpScale$` 等比缩放且零 React 高频重渲染。

---

### Batch 7（P1）：本地画布管理器（My Boards）与空画布一键模板

**目标**：补齐单机产品的完整闭环——找得回每一块画布，并让新画布 1 秒开画。

#### 1. 功能与交互规格

- **本地画布注册表与「我的画布」抽屉**：
  - 在 `localStorage`（如 `spinth.boards.v1`）维护轻量画布索引 `{ docId, title, updatedAt, createdAt }`，并在打开抽屉时与 `listPersistedDocIds()`（IndexedDB 真实存在的 `spinth-doc:*` 库）做合并对账（兼容历史直接通过 `?doc=` 创建的旧画布）；
  - 抽屉支持：**按名称搜索**、**点击切换画布**、**行内重命名**、**新建空白画布**、**删除画布**（二次确认，删除对应 IndexedDB 库并避免误删当前正打开画布时自动跳转新画布）；
  - 画布标题修改即时同步至左上悬浮岛、抽屉列表与 `document.title`（`<标题> — spinth`）。
- **空画布一键专业图模板（Quick Start Cards）**：
  - 当 `modelCount === 0 && editable && !loading` 时，画布中央展示克制美观的轻卡片引导（可折叠/开始绘制任意元素即自动消失）：
    - 顶部一句欢迎提示 + 核心快捷键微条；
    - 下方 6 张一键模板按钮：**标准流程图**、**思维导图**、**组织架构图**、**UML 时序图**、**UML 类图 / ER**、**BPMN 订单流程**；
  - 点击任一模板，经单一 Yjs 事务写入对应预置示例图元并自动 `zoomToFit()` 居中展示（支持一步 `Cmd+Z` 清空撤回）；模板数据以纯 JSON 工厂形式按需动态 `import()`，**零首屏 JS 体积增加**。

#### 2. 涉及文件与契约

- `packages/core/src/platform/dataEngine/dbMaintenance.ts`（复用/暴露 `listPersistedDocIds` 与 `deletePersistedDoc(docId)`）
- `packages/core/src/board/templates/`（新建：按需动态加载的 6 类模板工厂，纯数据无 PIXI 依赖）
- `packages/core/src/board/api/boardPublicApi.ts`（公开 `applyTemplate(templateId)` 或经 `importSnapshot` 注入）
- `packages/app/src/boardRegistry.ts`（新建：本地画布标题与索引存储）
- `packages/app/src/BoardsDrawer.tsx`（新建：我的画布抽屉）
- `packages/app/src/EmptyCanvasTemplates.tsx`（新建：空画布模板引导卡片）

#### 3. 验收与测试要点

- 单测：画布注册表与 IDB 列表对账合并逻辑、模板纯数据 schema 校验（全部通过对应 zod schema）。
- E2E：创建画布 A → 改名「架构草图」→ 新建画布 B → 打开画布抽屉看到 A 与 B → 切回 A 内容完整 → 删除 B 确认 IDB 清理；空画布点击「标准流程图」模板一键落图 + `Cmd+Z` 一步撤回至空画布。
- 预算检查：模板模块严格懒加载，确认 `scripts/check-bundle-budget.mjs` 维持原预算线。

---

### Batch 8（P2）：进阶生产力设施（锁定 / 格式刷 / 小地图 / 旋转与多选缩放）

**目标**：面向复杂大型图表（大型流程图、泳道图、类图）补齐高阶控制力。

#### 1. 功能与交互规格

- **元素锁定（`Cmd/Ctrl + Shift + L`）**：
  - 基础控件 schema 新增可选 `locked?: boolean`（optional 零迁移）；
  - 锁定元素不可拖动、不可缩放、不可删除、不可改样式、不响应框选纳入；单击可选中并仅在 ActionBar 显示「解锁」按钮 + 画布角部小锁图标；右键菜单同步提供「锁定 / 解锁」。
- **格式刷（`Cmd/Ctrl + Option + C / V`）**：
  - 复制当前单选元素的样式属性集（按类型白名单提取 `color / borderColor / borderWidth / borderStyle / fill / fontSize / textColor / align / lineHeight / fontFamily / strokeWidth`），粘贴应用到当前选中集（单事务一步撤销）；右键菜单与 ActionBar 同步提供入口。
- **可折叠画布小地图（Minimap）**：
  - 位于右下角缩放岛上方（默认收起或可记忆开关，通过缩放菜单或快捷键 `Shift+M` 切换）；
  - 使用轻量 2D `<canvas>` 订阅 `widgetsChanged$`（防抖 120ms）与 `vpBounds$`（rAF 节流）绘制全部元素缩略块与当前视口高亮框，支持点击/拖拽小地图快速漫游大图。
- **旋转手柄重新设计与多选整体缩放**：
  - 旋转手柄采用行业标准的**四角外侧悬浮旋转热区**（鼠标移至任意缩放角外侧 `8–16px` 出现弯箭头光标，不与四向连线点冲突、视觉零常驻圆点噪声），按住 `Shift` 按 `15°` 吸附，拖拽中显示角度微胶囊（如 `45°`）；
  - 多选 2+ 可缩放元素时，在联合选区外框展示四角缩放手柄，拖拽按联合外框等比缩放所有成员位置与尺寸，单事务落库。

#### 2. 涉及文件与契约

- `packages/core/src/types/`（`locked?: boolean`）
- `packages/core/src/platform/selector/`、`rectEditor/`（锁定守卫、外侧角旋转热区、多选等比缩放数学）
- `packages/core/src/platform/clipboard/styleBrush.ts`（新建：纯样式提取与粘贴映射）
- `packages/react/src/components/Minimap.tsx`（新建）

#### 3. 验收与测试要点

- 单测：多选缩放几何数学与锚定线跟随、`styleBrush` 跨类型白名单过滤、锁定守卫在拖拽/删除/全选/框选全链路拦截。
- E2E：锁定底板后在其上框选子元素不受影响 + 解锁恢复；格式刷跨图形复制样式；小地图点击跳转视口；角外侧旋转 + `Shift` 15° 吸附。

---

## 5. 跨批次红线、门禁与协同工作流

### 5.1 不可妥协的工程红线

1. **数据流铁律**：任何 Hover、预览、克隆拖拽、尺寸胶囊、小地图绘制在交互中**严禁写 Yjs**；所有持久化落库必须在松手/提交时经 `Model / DataProcessor` 单事务写入，确保一次操作 = 一步 `Cmd+Z`。
2. **文件规模纪律**：所有新增或修改的非测试源码严格 `< 400` 行，超出即拆纯逻辑/视图协作者。
3. **可访问性与字号护栏**：DOM 铬件字号 100% 使用 `rem`（`check-font-units.mjs`）；浅/深双主题文本对比度 `>= 4.5:1`、控件/边框 `>= 3:1`（`a11y.spec.ts`）；模态面板必挂 `data-spinth-ui-modal`，常驻可聚焦铬件必挂 `data-spinth-ui`。
4. **首屏性能预算**：富文本内核与模板数据必须保持动态懒加载，`scripts/check-bundle-budget.mjs` 与 `scripts/check-debug-bundle.mjs` 全绿。
5. **渲染同步六原则**：任何涉及拖拽/缩放/选区框的改动（Batch 1、2、8）必须通过 `renderSync.test.ts`、`adsorber.test.ts`、`refLineService.test.ts`。

### 5.2 分批协作与审查流程

1. **出 Prompt（架构侧）**：按本规划一次只下发 **1 个 Batch** 的实施 Prompt，写明输入范围、目标文件、数据契约、边界条件、单测/E2E 清单与禁止越界项。
2. **编码与自检（执行代理）**：按「types → 纯逻辑+单测 → PIXI/React 视图 → Service 接线 → E2E」顺序实施，小步多次 commit，提交前必过 `pnpm verify:log` + 相关 E2E。
3. **逐批审查（架构侧）**：重点核查交互手感、双主题对比度、渲染同步六原则、防假绿测试、代码体量与无回归，确认无误后推送并进入下一 Batch。
4. **收尾归档**：全部目标批次交付后，将持久设计同步写入 `docs/` 对应域文档并删除本 `specs/ux-visual-overhaul.md` 文件。
