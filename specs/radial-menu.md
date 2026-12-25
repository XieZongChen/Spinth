# 同心圆组件轮盘菜单（Radial Menu）需求规格

> 状态：草案（进行中提案，交付后沉淀入 `docs/` 并删除本文件）

## 1. 背景与目标

当前在画布上创建组件存在三条路径，均存在交互成本偏高的问题：

1. **底部主工具坞 + 二级弹出菜单**：承载 8 个核心工具，每次切换工具或形状子项需将指针长距离移动至屏幕底边再折返画布目标位置。
2. **左侧图表库抽屉**：承载 7 大组 60+ 专业图元，按 `D` 打开后指针仍需在画布与左侧面板之间跨屏往返。
3. **15 个单字母工具快捷键**：`V / H / R / N / C / T / L / P / E / S / M / O / Q / U / B` 记忆门槛高，且仅能切换大类模式（`CursorMode`），无法在指针原地直接指定具体子图元（如菱形、数据库符号、UML 类框、BPMN 网关）。

本需求在 `@spinth/app` UI 层引入**按住 `W` + 鼠标左键原地唤起的按需多同心圆轮盘菜单**，核心目标：

1. **零跨屏往返**：在指针当前位置就地唤起组件轮盘，激活目标组件后轮盘立即收起，`ToolGhost`（1:1 缩放感知轮廓幽灵）在原地即时呈现；松开 `W` 后直接左键点击或拖拽即可落库创建。
2. **单入口全覆盖**：仅使用 `W + 鼠标左键` 单一触发手势，通过「第 1 圈切大类 → 第 2 圈选子项 → 超量按需展开第 3 圈」的同心圆结构，一屏零翻页覆盖底坞核心工具与图表库全部 60+ 创建型图元。
3. **高容错手感**：内置内圈换类驻留防抖（Hover Intent）、外圈子项就近角度对齐、双模选定手势（点击选定 + 按住划选松手激活）以及圆心视口锁定夹取。
4. **零 Core 侵入与零首屏体积回归**：完全复用 `@spinth/core` 既有公开命令（`setCursorMode` / `setDefaultToolOption`）与单一图元选项数据源；轮盘渲染与数据层按需 `React.lazy` 懒加载，不突破 `scripts/bundle-budget.json` 首屏预算。

### 明确非目标（当前阶段）

- **不占用或改造鼠标右键**：画布右键继续由既有 `ContextMenuService` 独占服务，避免左右双轮盘心智负担及浏览器跨平台 `contextmenu` 时序差异。
- **不支持用户自定义轮盘布局或自定义改键**：快捷键体系保持声明式固定键位（对齐 [clipboard-and-shortcuts.md](../docs/03-render-and-interaction/clipboard-and-shortcuts.md) 口径）。
- **不将非创建型面板动作塞入轮盘**：如 BPMN「校验流程」等纯检查命令保留在图表库与工具二级菜单，轮盘仅收敛模式切换与组件创建子项。

---

## 2. 关键交互方案拍板

### 2.1 触发快捷键选型（为什么用 `W + 左键`）

| 候选方案           | 冲突与跨平台评估                                                                                                     | 结论         |
| :----------------- | :------------------------------------------------------------------------------------------------------------------- | :----------- |
| `Ctrl / Cmd + 点`  | macOS 系统层将 `Ctrl + 左键` 映射为原生右键点击；Windows 下单按 `Meta` 松开会呼出系统开始菜单                        | 排除         |
| `Alt / Shift + 点` | `Alt + 左键拖拽` 已用于画布克隆预览；`Shift + 左键` 已用于多选加减选与正交/等比约束                                  | 排除         |
| `` ` `` + 左键     | 键位空闲，但中文输入法开启时部分环境 `e.key` 会变为间隔号 `·`，可发现性弱于字母键                                    | 备选，不首选 |
| **`W + 左键`**     | 取 Wheel 首字母；在现有快捷键表中完全空闲；左手自然搭放热区、触控板单指点按友好；排除修饰键后与浏览器 `Mod+W` 零冲突 | **正式拍板** |

### 2.2 同心多环结构拍板（为什么优于单环翻页或左右键双轮盘）

圆周长随半径线性放大（$C = 2\pi r$），外圈天然具备成倍于内圈的扇区容量：

- **第 1 圈（大类环）**：固定 8 等分（每格 $45^\circ$），承载全站 8 个顶层分类，形成稳定的方位肌肉记忆；且支持**直接点击第 1 圈激活该大类的默认/上次工具**，高频操作仅需移动约 `48px`。
- **第 2 圈（子项主环）**：周长约为第 1 圈的 2 倍，上限 **10 项**。常规分类（常用白板、容器与泳道、树形图、UML 时序图）在 2 圈内即可 100% 装下。
- **第 3 圈（溢出扩展环，按需出现）**：周长约为第 1 圈的 2.9 倍，上限 **10 项**。仅当激活大类的子项总数 `> 10` 时才渲染第 3 圈（基础形状 20 项 = `10 + 10`，为全站最大分类），**永远不会出现第 4 圈**。

---

## 3. 几何参数与视觉排布规格

### 3.1 同心圆尺寸契约（适配 200% 页面缩放 `720×450` 视口）

依据 [typography-and-a11y.md](../docs/05-ui-and-platform/typography-and-a11y.md) 桌面 `1440×900` 页面 200% 缩放（逻辑视口 `720×450`）无裁切要求，3 圈全展开最大直径控制在 **`320px`**（半径 `160px`）：

| 圈层标识  | 内径 $r_{\text{in}}$ | 外径 $r_{\text{out}}$ | 径向厚度 | 中心线半径 $\bar{r}$ | 中心线周长 | 容量上限 | 职责说明                                     |
| :-------- | :------------------: | :-------------------: | :------: | :------------------: | :--------: | :------: | :------------------------------------------- |
| `center`  |        `0px`         |        `26px`         |  `26px`  |          —           |     —      |    1     | 中心死区：显示当前工具/关闭图标，点击关闭    |
| `ring1`   |        `28px`        |        `70px`         |  `42px`  |        `49px`        |  `308px`   |  固定 8  | 顶层大类环（悬停切外圈，点击激活默认子项）   |
| `ring2`   |        `74px`        |        `116px`        |  `42px`  |        `95px`        |  `597px`   |   `10`   | 子项主环（`<= 6` 项走局部扇弧，`>= 7` 整圆） |
| `ring3`   |       `120px`        |        `160px`        |  `40px`  |       `140px`        |  `880px`   |   `10`   | 按需溢出环（仅子项总数 `> 10` 时渲染）       |
| `outside` |      `> 160px`       |           —           |    —     |          —           |     —      |    —     | 轮盘外区域：按下点击即取消关闭轮盘           |

- **环间留白**：相邻同心环之间保留 `4px` 径向间隙，扇区与扇区之间保留约 `1.5°~2°`（或 `2px` 描边间隔）视觉分隔，确保相邻靶区边界清晰且单个扇区最小热区远大于 `24×24 CSS px`（通常 `>= 38×40px`）。
- **圆心一次性锁定夹取（防跳变不变量）**：
  - 唤起瞬间统一按 **3 圈最大外径 + 视口安全边距 + 标题胶囊预留高度** 计算夹取后圆心 $(c_x, c_y)$：
    - 水平夹取：`clamp(clientX, 172, viewportWidth - 172)`
    - 垂直夹取：`clamp(clientY, 172, viewportHeight - 196)`（底部或顶部为名称提示胶囊预留 `36px`；若视口极窄低于 `368px` 则退化为视口居中）
  - **硬约束**：同一次轮盘打开会话期间，无论用户在 2 圈分类与 3 圈分类之间如何切换，圆心 $(c_x, c_y)$ **严格锁定不变**，严禁随圈数增减动态挪动圆心（否则指针相对圆心的极坐标突变会引发悬停死循环抖动）。

### 3.2 极坐标角度与外圈就近排布规则

- **极坐标基准**：以正上方（12 点钟方向）为 $0^\circ$（$-\pi/2\text{ rad}$），顺时针递增至 $360^\circ$。
- **第 1 圈（`ring1`）**：8 个大类固定占用方位角中心 $\theta_k = k \times 45^\circ$（$k \in \{0, 1, \dots, 7\}$），扇区跨度 $[\theta_k - 22.5^\circ, \theta_k + 22.5^\circ)$。
- **第 2 圈与第 3 圈（`ring2` / `ring3`）的自适应排布**：
  设当前激活的第 1 圈大类中心方位角为 $\theta_{\text{cat}}$，某外圈待排布子项数为 $N$（$1 \le N \le 10$）：
  1. **局部对齐扇弧（$N \le 6$）**：不强行拉伸成 $360^\circ$ 巨型扇块，而是固定单格角宽 $\Delta\theta = 38^\circ$（`ring3` 为 $30^\circ$），总弧宽 $W = N \times \Delta\theta$，整段扇弧以 $\theta_{\text{cat}}$ 为中心对称展开：$[\theta_{\text{cat}} - W/2, \theta_{\text{cat}} + W/2]$。用户从第 1 圈沿原方向向外直推 `44px` 即可直接命中子项。
  2. **整圆等分就近对齐（$7 \le N \le 10$）**：单格角宽 $\Delta\theta = 360^\circ / N$，以 $\theta_{\text{cat}}$ 作为第 0 号高频子项的中心角，其余子项按顺时针/左右交替就近排布（第 0 项居中对齐 $\theta_{\text{cat}}$，后续项依次排在 $+1, -1, +2, -2\dots$ 偏移槽位），确保最高频的前 3~5 个子项永远紧贴在当前大类扇区的正外侧。

### 3.3 扇区内容与浮动名称胶囊（防 `rem` 字号放大溢出）

- **扇区内部**：仅渲染语义图标 `<Icon name={...} size={18} />`；对于无图标的纯记号子项（如 ER 多重性 `1:1`、`1:N`、`0:N`、`N:M` 及组合片段 `alt`、`opt`、`loop`、`par`），渲染 `text-3xs font-bold` 短记号文本（`<= 4` ASCII 字符）。不在环形扇区内塞入多字中文标签。
- **浮动名称与用法胶囊**：在轮盘圆心正下方（若靠近视口底边则自动翻至正上方）渲染一枚自适应宽度的 `.spinth-glass` 毛玻璃胶囊：
  - 实时显示当前悬停（或键盘聚焦）扇区的**「大类名 · 子项中文全称」**（如 `基础形状 · 圆角矩形`、`BPMN 2.0 · 排他网关`），字号使用 `text-xs font-semibold`（`rem` 单位）；
  - 若悬停子项带有受限图元用法指引（`usageHint`，如时序消息、激活条、UML/ER/BPMN 连线），胶囊第二行以 `text-2xs text-ink-2` 展示该提示，与 `DiagramLibraryPanel` 底栏同源。

---

## 4. 全量图元分环编排与单一数据源契约

**硬约束**：`radialMenuData.ts` 必须直接消费 `@spinth/core` 导出的 `*_OPTIONS` 与 `packages/app/src/components/library/diagramLibraryData.ts` 的 `DIAGRAM_LIBRARY_GROUPS` / `findActiveToolUsageHint` 同源定义，严禁硬编码复制第二套图元 ID 或图标字典。

### 4.1 第 1 圈 8 大类与第 2 / 3 圈映射总表

| 槽位（顺时针）  | 大类 ID     | 大类名称       | 图标       | 直接点击第 1 圈的默认激活行为                    | 第 2 圈子项（`<= 10` 项）                                                                                                       | 第 3 圈子项（仅 `> 10` 项时按需出现）                                                                 |
| :-------------: | :---------- | :------------- | :--------- | :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------- |
|  0 ($0^\circ$)  | `general`   | 常用白板       | `sticky`   | 激活 `sticky`（保持当前默认便签色）              | 选择(`cursor`)、便签(`sticky`)、文本(`text`)、折线/曲线/直线(`line` 3 型)、画笔(`pen`)、橡皮(`eraser`)、抓手(`hand`)（共 9 项） | _无_                                                                                                  |
| 1 ($45^\circ$)  | `shape`     | 基础形状       | `shape`    | 激活 `shape`（保持当前 `defaultShapeType`）      | `SHAPE_TYPE_OPTIONS` 高频前 10 项（圆角矩形、矩形、菱形、椭圆、起止、右平行四边形、数据库、文档、六边形、子过程）               | `SHAPE_TYPE_OPTIONS` 其余 10 项（上下三角、左平行四边形、队列、文件、文件夹、上下梯形、延迟、页连接） |
| 2 ($90^\circ$)  | `container` | 容器与泳道     | `frame`    | 激活 `frame`（常规容器）                         | 常规容器(`frame`)、单泳道池(`bpmn:pool`)、双泳道池(`bpmn:pool-lanes`)（共 3 项，局部扇弧）                                      | _无_                                                                                                  |
| 3 ($135^\circ$) | `tree`      | 树形图         | `tree`     | 激活当前记忆的 `treeKind`（`mind` 或 `org`）     | 思维导图(`mind`)、组织架构图(`org`)（共 2 项，局部扇弧）                                                                        | _无_                                                                                                  |
| 4 ($180^\circ$) | `symbol`    | 网络与系统符号 | `symbol`   | 激活 `symbol`（保持当前默认符号）                | `SYMBOL_OPTIONS` 前 8 项                                                                                                        | `SYMBOL_OPTIONS` 其余 5 项                                                                            |
| 5 ($225^\circ$) | `sequence`  | UML 时序图     | `sequence` | 激活 `sequence`（默认 `lifeline` 或当前 `kind`） | `SEQUENCE_ELEMENT_OPTIONS`(3) + `SEQUENCE_MESSAGE_OPTIONS`(3) + `SEQUENCE_FRAGMENT_OPTIONS`(4)（共 10 项）                      | _无_                                                                                                  |
| 6 ($270^\circ$) | `uml`       | UML 类图与 ER  | `uml`      | 激活 `uml`（默认 `class` 或当前 `kind`）         | `UML_ELEMENT_OPTIONS`(4) + `UML_RELATION_OPTIONS`(6)（共 10 项）                                                                | `ER_RELATION_OPTIONS`（`1:1`、`1:N`、`0..1:N`、`N:M`，共 4 项，局部扇弧）                             |
| 7 ($315^\circ$) | `bpmn`      | BPMN 2.0       | `bpmn`     | 激活 `bpmn`（默认 `start-event` 或当前 `kind`）  | `BPMN_EVENT_GATEWAY_OPTIONS`(6) + 任务/人工任务/服务任务(3)（共 9 项）                                                          | 折叠子流程、单泳道池、双泳道池 + `BPMN_FLOW_OPTIONS`(3)（共 6 项，局部扇弧；过滤 `bpmn-validate`）    |

### 4.2 「常用白板」组子项细节

「常用白板（`general`）」聚合底坞非图形类高频工具（共 9 项，单圈宽裕排布，不产第 3 圈）：

1. **选择**（`mode: 'cursor'`）
2. **便签**（`mode: 'sticky'`，沿用当前默认底色；如需换色可通过底坞二级菜单或创建后 ActionBar 切换，保持常用环紧凑）
3. **文本**（`mode: 'text'`）
4. **折线连线**（`mode: 'line'`, `optionKey: 'type'`, `optionId: 'ELBOWED'`）
5. **曲线连线**（`mode: 'line'`, `optionKey: 'type'`, `optionId: 'BEZIER'`）
6. **直线连线**（`mode: 'line'`, `optionKey: 'type'`, `optionId: 'STRAIGHT'`）
7. **画笔**（`mode: 'pen'`）
8. **橡皮**（`mode: 'eraser'`）
9. **抓手**（`mode: 'hand'`）

### 4.3 唤起时的初始激活大类推导

打开轮盘瞬间，自动选中第 1 圈对应大类并立即展开其第 2（及第 3）圈，省去首次悬停步骤：

- 当前 `cursorMode` 为 `'shape'` → 预激活 `shape`
- `'frame'` → 预激活 `container`
- `'mind' | 'org'` → 预激活 `tree`
- `'symbol'` → 预激活 `symbol`
- `'sequence'` → 预激活 `sequence`
- `'uml'` → 预激活 `uml`
- `'bpmn'` → 预激活 `bpmn`
- `'cursor' | 'hand' | 'sticky' | 'text' | 'line' | 'pen' | 'eraser'` → 若会话内有上次通过轮盘选中的大类则优先恢复该大类，否则预激活 `general`（常用白板）。

---

## 5. 手势状态机与防误触机制

### 5.1 唤起前置闸门（真值表）

以下任一条件成立时，`KeyW` 按下与左键点击**一律放行原生/既有行为，严禁拦截或打开轮盘**：

1. **只读或协同断网阻断**：`!editable` 或 `editBlocked === true`。
2. **文本输入与富文本编辑态**：`isEditableTarget(event.target)`、`isEditableTarget(document.activeElement)` 或 `richFormatState !== null`（确保在形状/便签/文本/标题输入框内打字输入 `w` 完全正常）。
3. **模态浮层或右键菜单已打开**：`isHostUiModalOpen()` 为真（项目菜单、存储面板、缩放菜单、我的画布、快捷键速查、Mermaid 弹窗，或轮盘自身已打开）或 `contextMenu.show === true`。
4. **组合修饰键**：`keydown` 携带 `metaKey`、`ctrlKey` 或 `altKey`（确保 `Cmd+W` / `Ctrl+W` 等浏览器快捷键不受任何影响）。
5. **指针落在 UI 铬件上**：`pointerdown` 目标命中顶栏悬浮岛、工具坞、二级菜单、图表库、历史岛、缩放岛、小地图、ActionBar 等非画布区域（仅允许在 `#stage-container` 子树内且非内联编辑器元素上唤起）。
6. **在途画布手势保护**：`pointerdown` 时已有其他鼠标按键处于按住状态（`event.button !== 0` 或 `event.buttons !== 1`），或者在按下 `W` 之前左键已经在画布上按下拖拽中（通过被动指针跟踪位 `canvasPointerActive` 守卫），严禁中途抢断正在进行的拖拽、框选或连线手势。

### 5.2 按键生命周期与防“卡键”收口

- **按下记录**：`window` `keydown` 监听 `event.code === 'KeyW'`（忽略 `event.repeat`），通过 §5.1 闸门后置 `wHeld = true`。
- **松开清除**：`window` `keyup` 监听 `event.code === 'KeyW'`，置 `wHeld = false`（**注意**：松开 `W` 键本身**不关闭**已通过点击展开的轮盘，允许用户松开左手后再从容移动鼠标点击扇区）。
- **失焦强制复位**：`window` `blur`、`document` `visibilitychange`（变为 `hidden`）或 `editable` 降级为 `false` 时，立即强制置 `wHeld = false` 并关闭已打开的轮盘，彻底杜绝 `Cmd+Tab` / `Alt+Tab` 切窗后收不到 `keyup` 导致左键永久弹轮盘的卡键缺陷。

### 5.3 捕获相拦截与双模选定状态机

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Opening : wHeld=true 且画布左键 pointerdown (capture 拦截)
    Opening --> DragSelecting : 按住左键移动出中心死区 (r >= 28px)
    Opening --> ClickExpanded : 左键在中心死区内 pointerup (r < 28px)
    DragSelecting --> Activated : 在有效扇区上 pointerup
    DragSelecting --> Idle : 在中心死区或圈外 pointerup / Esc
    ClickExpanded --> Activated : 左键点击有效扇区 / 键盘 Enter
    ClickExpanded --> Idle : 点击中心死区或圈外 / Esc / blur
    Activated --> Idle : 执行 setDefaultToolOption + setCursorMode，原地恢复 ToolGhost
```

1. **唤起拦截（`window` `pointerdown`, `capture: true`）**：
   - 当 `wHeld === true` 且满足 §5.1 全部条件时，在捕获相调用 `event.preventDefault()` 与 `event.stopPropagation()`，阻断事件进入 PIXI `stage`、`ViewportPointerInput` 与 `SelectorDblClick`（不丢当前选区、不误拉框选、不误落笔）。
   - 记录锁定圆心 $(c_x, c_y)$ 与按下时刻指针位置，进入 `Opening` 态。
2. **手势模式 A（点击展开 → 悬停切圈 → 点击激活）**：
   - 用户按下 `W + 左键` 后在中心死区内直接松开左键（`r < 28px`）→ 进入 `ClickExpanded` 常驻展开态；
   - 用户此时可松开 `W` 键，自由移动指针悬停切大类、浏览外圈，最后左键点击目标扇区完成激活（若用户在仍按住 `W` 的情况下点击已展开轮盘上的扇区，命中轮盘自身交互，直接激活该扇区而非重新打开新轮盘）。
3. **手势模式 B（按住划选 → 松手即激活）**：
   - 用户按下 `W + 左键` 不松手，直接向外滑出中心死区（`r >= 28px`）进入 `DragSelecting` 态，滑至第 1 / 2 / 3 圈目标扇区后松开左键（`pointerup`）→ 立即激活该扇区并收起轮盘；若滑回中心死区或滑出 `160px` 圈外松手则视为取消关闭。
4. **激活执行顺序**：
   - 若命中项含 `optionKey` 与 `optionId`，先调用 `spinthCommands.setDefaultToolOption(item.mode, item.optionKey, item.optionId)`，再调用 `spinthCommands.setCursorMode(item.mode)`（确保 `cursorMode$` 广播与 `ToolGhost` 首次重算时已能读到最新子类型，如具体形状或连线线型）；
   - 关闭轮盘后，`ToolGhost` 因轮盘 DOM 卸载离开 `CHROME_SEL`，立即在指针当前坐标显现新工具的 1:1 轮廓或徽标；用户松开 `W` 后原地左键点击或拖拽即走既有创建流落库。

### 5.4 内圈防斜向穿越误切（Hover Intent 协议）

为解决指针从第 1 圈某扇区（如上方 `0°`）斜向直线滑往第 2 / 3 圈对侧子项（如右下方 `135°`）途中掠过第 1 圈其他扇区导致外圈突变的痛点：

- **规则 1（首次免等待）**：若指针此前位于 `center` 死区、首次跨入 `ring1` 某扇区，**`0ms` 立即切换**激活大类。
- **规则 2（跨类驻留防抖 `HOVER_INTENT_MS = 90`）**：当外圈已展开且指针从其他区域进入 `ring1` 的非当前大类扇区 $C_{\text{next}}$ 时，启动 `90ms` 定时器：
  - 若指针在 `90ms` 内离开 $C_{\text{next}}$（例如已穿出至 `ring2` / `ring3` 或移回原扇区），取消定时器，**保持原大类不变**；
  - 若指针在 $C_{\text{next}}$ 内持续驻留满 `90ms`，或用户直接在 $C_{\text{next}}$ 上按下/松开点击，则立即切换激活大类为 $C_{\text{next}}$。

---

## 6. 架构边界、目录结构与类型契约

### 6.1 分层与文件规划

完全在 `packages/app` 内落地，`@spinth/core` **零源码改动**：

```text
packages/app/src/
├── components/
│   ├── radialMenu/
│   │   ├── radialMenuMath.ts       # 纯函数：圆心视口夹取、极坐标命中、整圆/局部扇弧角度分配、SVG 扇区路径与图标锚点
│   │   ├── radialMenuData.ts       # 纯函数：8 大类与第 2/3 圈分环构建（复用 @spinth/core *_OPTIONS 与 diagramLibraryData）
│   │   ├── useRadialMenuTrigger.ts # Hook：KeyW 按住态、捕获相 pointerdown 拦截、失焦防卡键、唤起坐标管理
│   │   ├── RadialMenuHost.tsx      # 极薄常驻壳（仅调用 useRadialMenuTrigger，open=true 时挂载懒加载 RadialMenu）
│   │   └── RadialMenu.tsx          # 按需懒加载本体：Portal 毛玻璃同心圆 SVG + 图标按钮层 + 胶囊提示 + 键盘导航
│   ├── lazyComponents.ts           # 按需导出懒加载 RadialMenu（或由 RadialMenuHost 内部 lazy 引入）
│   ├── toolbar/ToolGhost.tsx       # CHROME_SEL 增加 [data-spinth-radial-menu]
│   └── feedback/ShortcutHelpModal.tsx # UI_SHORTCUTS 增加 W + 左键 组件轮盘词条
├── App.tsx                         # <main> 内挂载轻量 <RadialMenuHost />
└── __tests__/
    ├── radialMenuMath.test.ts      # 几何与极坐标命中全分支单测
    ├── radialMenuData.test.ts      # 分环容量、单一数据源对齐与动作过滤单测
    └── radialMenu.render.test.tsx  # 唤起闸门、双模手势、90ms Hover Intent、键盘与只读收口渲染测试
```

- **单文件规模护栏**：上述 5 个源码文件预计每个 `90 ~ 240` 行，远低于 `500` 行预警线与 `600` 行上限。
- **首屏预算护栏**：常驻首屏仅新增极薄的 `RadialMenuHost` + `useRadialMenuTrigger`（纯事件守卫，约 `< 0.5 KB` gzip）；SVG 路径计算、8 大类分环表与 `RadialMenu` 视图全部在首次触发 `open` 时动态 `import()` 加载。

### 6.2 核心内部数据结构草案

```ts
import type { CursorMode } from '@spinth/core';
import type { IconName } from '../icons/iconNames';
import type { ToolTone } from '../toolbar/toolbarCompositeTools';

export type RadialRingId = 'center' | 'ring1' | 'ring2' | 'ring3' | 'outside';

/** 单个可激活的轮盘扇区动作 */
export interface IRadialActionItem {
  id: string;
  label: string;
  icon?: IconName;
  /** 无图标时的短记号（如 1:N / alt） */
  text?: string;
  mode: CursorMode;
  optionKey?: string;
  optionId?: string;
  usageHint?: string;
}

/** 第 1 圈顶层大类定义 */
export interface IRadialCategory {
  id: 'general' | 'shape' | 'container' | 'tree' | 'symbol' | 'sequence' | 'uml' | 'bpmn';
  label: string;
  icon: IconName;
  tone: ToolTone;
  /** 直接点击第 1 圈扇区时的默认激活项 */
  defaultAction: IRadialActionItem;
  /** 第 2 圈子项（1..10 项） */
  ring2: readonly IRadialActionItem[];
  /** 第 3 圈溢出子项（0..10 项；空数组表示不渲染第 3 圈） */
  ring3: readonly IRadialActionItem[];
}

/** 单个已排布扇区的角度区间（弧度或角度，0° = 12 点顺时针） */
export interface IRadialSectorLayout<T> {
  item: T;
  index: number;
  startDeg: number;
  endDeg: number;
  midDeg: number;
  innerRadius: number;
  outerRadius: number;
  /** 图标/短文本中心相对圆心的笛卡尔偏移 */
  anchorX: number;
  anchorY: number;
  /** SVG 环形扇区 path d 字符串 */
  pathD: string;
}

/** 指针相对圆心 (dx, dy) 的极坐标命中结果 */
export interface IRadialHitResult {
  ring: RadialRingId;
  distance: number;
  angleDeg: number;
  /** 命中对应圈层的扇区下标；落在局部扇弧空白区或 center/outside 时为 -1 */
  sectorIndex: number;
}
```

---

## 7. 视觉风格、无障碍（WCAG 2.2 AA）与键盘可达性

1. **毛玻璃与双主题令牌**：
   - 轮盘环形底板与底部名称胶囊复用 `.spinth-glass` / `--spinth-surface-glass` / `--spinth-border-glass` / `--spinth-shadow-glass`；
   - 扇区常规态文字/图标使用 `text-ink-2`，悬停态使用 `--spinth-surface-glass-hover` + `text-ink`，当前已激活大类/工具扇区使用 `TONE_ACTIVE[tone]` 或 `--spinth-accent-soft` + `text-accent-ink`，保证浅/深双主题下对比度达标；
   - `@supports not (backdrop-filter: ...)` 与 `prefers-reduced-transparency: reduce` 下自动回退不透明 `surface` 底色；
   - 入场采用 `.pop-fade-in`（仅透明度 `0.12s`，无缩放位移以免影响指针命中坐标），`prefers-reduced-motion: reduce` 下自动置 `animation: none`。
2. **字号单位门禁**：
   - 胶囊与短记号文本严格使用 `rem` 工具类（`text-xs`、`text-2xs`、`text-3xs`），严禁任何非白名单 `px` 字号写法，确保 `scripts/check-font-units.mjs` 100% 通过。
3. **宿主模态闸门与键盘无障碍操作**：
   - 轮盘打开期间根节点挂载 `data-spinth-radial-menu=""` 与 `data-spinth-ui-modal=""`（`UI_MODAL_ATTR`），自动使底层 `KeyboardService` 单字母快捷键与 `Space` 临时平移静默；
   - 键盘导航支持：
     - `ArrowLeft` / `ArrowRight`：在当前所在圈层的相邻扇区间循环移动焦点；
     - `ArrowDown` / `ArrowUp`（或 `Tab` / `Shift+Tab`）：在 `ring1 → ring2 → ring3`（若存在）之间向内/向外切圈；
     - `Enter` / `Space`：激活当前高亮扇区并关闭轮盘；
     - `Escape`：取消并关闭轮盘，不改变当前工具；
   - 屏幕阅读器播报：激活工具或切换同模式子图元（如从矩形切为菱形）时调用 `announce(\`已切换为\${label}\`)` 进行礼貌播报。
4. **可发现性**：
   - `ShortcutHelpModal.tsx` 的「工具切换」分组新增词条：`W + 左键` → `组件轮盘菜单`。

---

## 8. 实施拆分与验收清单

### 实施步骤（多 commit 小步可回退）

1. **几何与数据纯逻辑层（Commit 1）**：
   - 实现 `radialMenuMath.ts`（圆心夹取、整圆与局部扇弧排布、极坐标命中、SVG 环形路径）与 `radialMenuData.ts`（8 大类分环、复用单源选项、初始大类推导）；
   - 补齐 `radialMenuMath.test.ts` 与 `radialMenuData.test.ts`，验证全量创建型图元零遗漏、无第 4 圈、局部扇弧与整圆命中边界精确。
2. **触发状态机与懒加载轮盘视图（Commit 2）**：
   - 实现 `useRadialMenuTrigger.ts`、`RadialMenuHost.tsx` 与 `RadialMenu.tsx`；
   - 接入 `App.tsx`、`ToolGhost.tsx`（`CHROME_SEL`）与 `ShortcutHelpModal.tsx`；
   - 补齐 `radialMenu.render.test.tsx`，跑通 `pnpm verify:log`（含 `check-font-units`、`check-casts`、`check-bundle-budget`）。
3. **E2E 整机链路测试与文档归档（Commit 3）**：
   - 新增 Playwright E2E 用例，验证 `W + 左键` 唤起、跨圈悬停切换大类与第 3 圈溢出项选定、松开 `W` 后原地点击成功落库创建组件、只读/输入态不误触发；
   - 将持久交互与组件设计同步沉淀至 [ui-layer.md](../docs/05-ui-and-platform/ui-layer.md) 与 [clipboard-and-shortcuts.md](../docs/03-render-and-interaction/clipboard-and-shortcuts.md)，并删除本 `specs/radial-menu.md` 临时提案。

### 验收标准

- [ ] 画布空闲或任一工具模式下，按住 `W` 并左键点击画布，轮盘以指针为中心弹出（靠近视口边缘或 `720×450` 小视口下自动向内夹取，不裁切，切 2/3 圈期间圆心不跳变），底层画布不发生误选中、误取消选区、误框选或误落笔。
- [ ] 第 1 圈展示 8 个大类并按当前 `cursorMode` 智能预展开外圈；子项 `<= 10` 的大类仅渲染第 2 圈，子项 `> 10` 的大类（基础形状 20、网络符号 13、UML/ER 14、BPMN 15）自动展开第 3 圈，全站创建型图元一屏可达。
- [ ] 从第 1 圈斜向快速移往第 2 / 3 圈对侧扇区（掠过其他第 1 圈扇区 `< 90ms`）不会误切大类；在新第 1 圈扇区驻留 `>= 90ms` 或直接点击可稳定切换/激活。
- [ ] 同时支持「点击松手展开 → 移动点击扇区」与「按住左键滑入扇区 → 松手即激活」两种手势；激活后轮盘收起，`ToolGhost` 无需额外晃动鼠标即在原地显现对应图元预览，松开 `W` 后左键点击/拖拽正常创建组件并支持一步 `Cmd+Z` 撤销。
- [ ] 内联富文本/纯文本编辑态、画布标题重命名、搜索框输入 `w`、`Cmd+W` / `Ctrl+W`、模态弹窗打开期、右键菜单打开期以及多标签只读态下均不触发轮盘；窗口失焦（`blur`）后返回画布无卡键残留。
- [ ] 浅/深双主题视觉对比度、`prefers-reduced-motion` / `prefers-reduced-transparency`、键盘方向键与 `Esc` 协议、`check-font-units`、首屏 JS gzip 预算与 `pnpm verify:log` 全部通过。
