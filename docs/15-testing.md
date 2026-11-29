# 15 — 测试策略

## 1. 分层

| 层           | 守卫对象                                                      | 位置                        |
| ------------ | ------------------------------------------------------------- | --------------------------- |
| 纯逻辑单测   | 数学与数据：吸附、断行、DataProcessor、渲染同步规则、网格数学 | `packages/*/src/__tests__/` |
| 编排层桩测试 | 指针流 → 预览/吸附/落库/事务边界；stub 协作对象               | `__tests__/`                |
| E2E          | 真实浏览器整机链路                                            | `packages/app/e2e/`         |
| 视觉快照     | 像素级行为：主题双态、marks 粗细/颜色、旋转/形变              | `visual.spec.ts`            |

三层互补：纯逻辑证明算法对，编排证明装配与同步对，E2E 证明整机能用。

## 2. 当前基线

- 单测：1887 passed（core 1755 + react 94 + app 38）。时序图遗留收口 +26
  （rectEditorHotZone 4 / lineSelectHandles 4 / alignCommand +3 / sequenceBinding +3 /
  styleCommands +1 / lineDrawPolicy +1 / sequenceHeadChange +1 / shapeContrast +1 /
  lifelineLabelEditor +1 / lifelineGeometry +1 / lifelineVmRender +1 / frameService +1 /
  lineTextSide +2，specs/sequence-diagram §19.6；iconRegistry 3 golden，Icon 拆分护栏）。
  时序图批次 5 +17
  （selectionVm 6 / lifelineGeometry +4 / lifelineVmRender +2 / selectorOutline 4 /
  activationVm +1，specs/sequence-diagram §19.5）。时序图批次 4 +51
  （lineTextSide 16 / sequenceHeadChange 5（真 Yjs + 真引擎 + 真 VM + 真
  LineAnchorFollow）/ lineDrawPolicy +4 / sequenceService +5 / styleCommands +5 /
  lineAxisAnchor +3 / lifelineGeometry +3 / lifelineVmRender +3 / editingService +2 /
  boardActionBar +1 / frameService +1 / lifelineLabelEditor +1 / toolbarSequence +2，
  specs/sequence-diagram §19.4）。时序图批次 3 +78
  （sequenceOps 17 / sequenceBinding 10（真 Yjs + 真引擎 + 真 VM）/ activationService 10 /
  activationVm 8 / clipboardSequence 5 / sequenceCascade 4 / rectEditorAxis 4 /
  dragCreateBase +5 / alignCommand +5 / lineAnchorFollow +3 / sequenceService +2 /
  lineDrawPolicy +1 / widgetRegistry +1 / shapeContrast +1 / frameService +1 /
  toolbarSequence +1，specs/sequence-diagram §19.3）。时序图批次 2 +91
  （lineDrawPolicy 15 / lineAxisHover 16 / lineAxisAnchor 10 / lineAxisMessage 9 /
  lineVmAxisMessage 9 / lineAxisResize 12 / lineEndpointDragAxis 3 / sequenceService +4 /
  selectorDrag +4 / lifelineVmRender +3 / lineHoverMath +2 / refLineService +1 /
  lifelineGeometry +1 / toolbarSequence +2，specs/sequence-diagram §19.2）。时序图
  批次 1 +97
  （lifelineGeometry 27 / lifelineVmRender 16 / lifelineLabelEditor 12 /
  sequenceService 9 / labelText 9 / resizeMath 6 / toolbarSequence 5 /
  rectEditor 2 / lineServiceWiring 2 / shapeContrast 2 / 其余 7 文件各 +1，
  specs/sequence-diagram §19.1）。容器控件 +105
  （frameGeometry 15 / frameSchema 5 / frameVmRender 8 / frameOps 19 /
  frameService 20 / frameTitleEditor 7 / clipboardFrame 6 /
  frameAdoptionFidelity 6 / clipboardLanding 6（后两者真 Yjs + 真引擎 + 真历史）/
  shapeContrast +2 / selectorDrag +5 / alignCommand +3 / refLineService +1 /
  selectorMarquee +1 / eraserService +1，specs/container-frame §8.1）。VM 状态管线
  +2（renderSync：同 tick 写回已应用值不丢弃，docs/04 §5）。符号控件 +46（symbolGeometry 16 /
  symbolSchema 5 / symbolGlyphs 6 / symbolEdit 8 / symbolColor 5 /
  symbolVmRender 5 / clipboardSymbol 1，specs/symbol-widget §9.1；
  避障豁免 +1 lineRoute，specs/network-diagram §5.2）。存量修复批次 +38
  （frameService +1 / boardSdkDispose +1，specs/container-frame §16；
  announcement +2；lineAnchorFollow +6 / styleCommands 3，
  specs/flowchart-closeout §24；resizeMath 17 / rectEditorRatio 8，
  specs/image-ratio-lock §4）。
- E2E：62 个 spec（主配置 61 + pwa 1）、385 例 = 主配置 378（--list 实测，
  含 @visual 11）+ pwa 7。时序图遗留收口 +4 例（`sequenceActivation.spec` +3——再点
  已选中条无操作 / 消息单删与删生命线→消息解绑 / 生命线顶对齐随行条；
  `sequenceFragment.spec` +1 片段自动置底；同一用例内扩：Q-16 只读下拖动不写、
  Q-7 ↓ / →、Q-6 自消息标签在环外侧，specs/sequence-diagram §19.6）。全量实测
  379 通过 + 2 跳过（旋转手柄用例暂跳，
  specs/rotate-hide），0 failed（时序图批次 5 末）。时序图批次 5 +3 例（`visual.spec` 时序图样本
  @visual；`sequence.spec` Q-17 项目文件往返 + 导出 PNG + 刷新恢复——登录时序样本
  逐件比对文档真值，Q-23 补导入文档清理；`sequenceFragment.spec` Q-13 片段内建
  原场景——断言读 `model.toJSON()` 文档真值，specs/sequence-diagram §19.5）；
  时序图批次 4 +8 例
  （sequenceFragment.spec 5 例——Q-12 预设落库 / 框内穿透与拖片段不动 / 分隔线 /
  分隔线在片段内 / 预设不泄漏；sequenceMessage.spec +2 例——Q-4 标签在线上方与
  「文字位置」往返、右→左标签方向；sequence.spec +1 例 Q-19 actor 头并把 Q-18 扩到
  三组二级菜单；片段与分隔线的落库断言读 `model.toJSON()` 文档真值；五处关键门控
  做过变异验证，specs/sequence-diagram §18 / §19.4）；时序图批次 3 +10 例
  （sequenceActivation.spec Q-10 / Q-11 / Q-13 / Q-14 与 Q-9 的激活条部分——创建手势
  与门禁、拖离解绑 / 拖回复绑、级联删除、条边让位与加长翻转、删条复位、不进容器、
  复制粘贴重绑、刷新恢复；绑定与让位断言读 `model.toJSON()` 文档真值，急切重路由
  以「一步 undo 同回」锁定——只断言终态坐标会被微任务相的观察者兜底救成假绿；
  五处关键门控做过变异验证，specs/sequence-diagram §18 / §19.3）；时序图批次 2 +10 例
  （sequenceMessage.spec Q-3…Q-9、Q-15、Q-19 悬停光标部分、轴上悬停点；落空取消的
  撤销栈断言先把撤销栈规整成一步、再验一次撤销恰好清空画板；五处关键门控做过变异
  验证，specs/sequence-diagram §10）；时序图批次 1 +8 例
  （sequence.spec Q-1/Q-2/Q-16/Q-18/Q-20…Q-23；Q-22 以同尺寸实体墙作对照——
  生命线穿过、实体绕行，specs/sequence-diagram §10）；容器控件 +18 例
  （container.spec C-1..C-18；C-14/C-15 的归属断言读 `model.toJSON()` 文档
  真值、C-16 另读 `vmPositions` 的 `root.zOrder`——粘贴批 / 恢复批后 vm 状态
  可能停在创建值，docs/02 容器归属不变量；C-18 连线不参与落点判定；
  specs/container-frame §8.2）；
  树形图族 +19 例
  （treeCollapse 6 / mindVertical 3 / treeTool 5 / orgChart 4 / debugSurface
  +1 公开面 71，specs/tree-diagrams §14.2）；符号控件 +9 例
  （symbol.spec S-1..S-9，specs/symbol-widget §9.2）；网络拓扑 +11 例
  （network.spec N-1..N-11，specs/network-diagram §12.1）；线型切回折线 +5 例
  （lineStyle.spec，断言读文档真值，specs/flowchart-closeout §24）；图片比例锁
  +1 例（imageResize.spec，specs/image-ratio-lock §4）。分层对账 = 主配置
  374 − @visual 11 − @timing/@bench 5 = fast 358 + pwa 7 = CI gate 365；
  四层全量 381（gate 365 + nightly @visual 11 + @timing/@bench 5）；
  混跑不作门禁，各层跑法见 `.github/workflows/ci.yml`。
- 视觉：11/11（主配置 @visual 11 例，darwin 系统 Chrome / linux 容器 Chromium，双平台基线 13 张齐全
  （+sequence-sample-dark 时序图样本暗色主题，同一用例内 reload 切主题再截，
  specs/sequence-diagram §19.6）
  （+mind-horizontal/mind-vertical/org-sample，specs/tree-diagrams §14.3；
  flowchart-sample 为流程图收口样本，specs/flowchart-closeout；
  network-sample 为网络拓扑样本，specs/network-diagram §12.2；
  container-sample 为容器三泳道样本，specs/container-frame §8.3；
  sequence-sample 为登录时序样本，specs/sequence-diagram §11.3）。
- 可访问性专项：a11y.spec 6 例（对比度护栏：21 组令牌配对 × 浅/深 + 实际元素
  （激活工具钮/flyout 选中项/菜单 kbd/删除项）——从浏览器计算样式取色，不在测试里
  持有颜色字面量；错误态 ×2：IndexedDB 注入 → role=alert/标题聚焦/390 无横滚/两主题
  对比度。helper `a11yE2e.ts` 为 WCAG 对比度纯函数，遇 alpha 直接红）。
- 可访问性键盘/布局专项（specs/a11y-closeout）：a11yKeyboard.spec 12 例（菜单键盘
  协议遍历与触发/Esc 不清选区/Shift+F10/菜单期闸门/宿主浮层闸门 ×3（项目菜单与存储
  面板开着静默、关闭后不残留）/Tab 序单停靠/画布语义与播报/五组控件可访问名扫描
  （点名三组另断言显式 aria-label）/右键不开内联编辑器）；a11yLayout.spec 10 例
  （Z1 720×450 缩放代理 ×2、Z2 rem 200%、R1 320×640 重排 ×3、S1 安全区注入 ×4：
  竖屏 notch / 横屏顶栏 / 浮层不进 inset / 注入后 resize 重算）。
- 文本缩放专项（specs/rem-typography）：textScale.spec 6 例（1440×900，根字号 16→32px）——
  T1/T2 迁移文本的计算字号与行高、右键菜单宽逐值精确（1x 与迁移前一致、200% 全部 ×2）；
  T3 右键菜单实测尺寸翻转夹取、行不重叠、行高 68、矮视口过高内滚；T4 项目菜单与存储
  面板与悬停提示；T5 Shift+F10 不滚屏、Esc 归还焦点；T6 元素菜单（7 项，容器批加
  「移出容器」specs/container-frame §5.3）实测 432×536、
  行高 68 与行不重叠。横幅主配置不可达，字号断言在 pwa P5。
- 移动端布局专项：mobile.spec 9 例（390×844 九面矩阵 M1–M9：壳层截断/工具坞 40×40
  内滚/二级菜单/缩放胶囊防重叠/项目菜单双高度/右键边缘翻转/操作栏与 Popover/
  脑图按钮钳制/空画布提示；helper `layoutE2e.ts`：boxWithin 容差 0.5px、minTarget
  24 下限、intersects、noDocHScroll；断言只用 `data-spinth-*` 标记，坐标从 canvas
  box / `__spinth`·`__spinthDebug` 探针推导）。
- 运行时公共面/调试面：debugSurface.spec 3 例（`__spinth` = 71 成员冻结投影、
  内部字段不可见不可写、方法绑定与身份稳定、`__spinthDebug.__debug` 快照与逃生口）
  与 pwa P7（无 `?e2e=1` 时两全局零探针且画布可编辑；specs/runtime-narrowing §6.2）。
- 单机断网不变量：core `networkService`（默认离线不阻断/blockOnOffline 三态翻转/
  构造即离线/dispose 摘监听）+ smoke 断网 E2E（断言 `navigator.onLine===false` 前置
  → 创建/撤销/落盘照常 → OfflineBar 与只读 pill 均 0；断网中不 reload）。
- 图片/资产专项：12/12（imageCreate——创建入口；imageAsset——资产引用、存量迁移、
  objectURL 配平（保活持租约 → 到期归零 → undo 复开）、GC 清孤儿；imageLifecycle——
  纹理共享 refs 递减、窗口内 undo 复用同 uid、pagehide 清空闲/留在租、切 src 计数配平、
  http 自动重试（route 前两次 abort）、missing 双击手动重试）。
- 图片加载链单测：`imageRetry`（重试分类）/ `imageLoadController`（token 会话、
  迟到成功/失败只动自己的租约、重试计时器纪律）/ `imageKeepAlive`（假计时器：
  窗口到期/wake 重计时/双上限 LRU/单条超预算/windowMs=0/dropAll+forget 幂等）/
  `imageTextureCache`（同 assetId 一份纹理、并发 in-flight 去重、失败分阶段
  retryable、保活三态（空闲/复用/到期销毁）、pagehide 清空闲、dispose 兜底）；
  GC 单测含空库短路、mark 中断零删除、sweep 预算部分完成、协作让出节奏。
- 多标签专项：multiTabRole 5 例 + multiTabReadonly 6 例（双标签角色/接管/只读不写盘/
  不同文档并行/无锁降级；只读视图操作/390px/手动刷新/只读不跑维护链/只读标签双击
  missing 图可重试不写盘/只读右键降级——不建选区无操作栏画布菜单；同 context 双 page
  共享 Web Locks）。
- 只读态收口单测：core `contextMenuReadonly`（右键只读：不建选区/onWidget 恒 false/
  canPaste 恒 false）+ `updateEditable`（降级调用序含翻闸门相对位/手势收口恰好一次/
  切回可写无记忆/setCursorMode 只读钳制与无 viewport 语义）+ `rectEditor`（取消手势：
  撤 window 监听、预览按起点回落零写、迟到抬手不落库、跟随层通知与标脏）；react
  `readonlyGate`（工具坞三键禁用、ActionBar/MindAddButtons 不渲染、schema disabled
  三类控件契约）；E2E smoke 1.22 扩为运行时降级收口（徽标/三键/选区清除/降级后工具
  复位 + 只读态宿主直调写工具被钳回 cursor）。
- 存储状态专项：storage.spec 8 例（持久化授权/申请/配额压力/unsupported/390px/
  备份入口/保存失败入口/外部重开清旧错误；navigator.storage 经 addInitScript 桩注入）。
- PWA 专项（specs/pwa.md）：pwa.spec 7 例（独立配置 `playwright.pwa.config.ts`——
  子路径生产构建 + preview 专用 webServer：首装即受控/断网冷启动编辑撤销恢复/断网
  另一文档/CSP 0 violation/真重建更新流程含横幅 a11y 与字号 1x·200%/多标签只刷新
  点击方/正常流量零探针）+ smoke 1 例（dev 不注册）。跑法 = 主配置 + pwa 配置双命令
  （gate 与 `test:e2e`），nightly 三层只用主配置不付 preview 构建成本。生产探针为构建期
  开关（`SPINTH_E2E=1`）与 `?e2e=1` 双门控的只读桥（`src/e2eProbe.ts`），Pages 产物零暴露。
- coverage：69.04 / 61.49 / 71.03 / 59.64（语句/分支/行/函数），阈值 66/58/68/57。
- CI gate 另跑 Pages 子路径构建（SPINTH_BASE）与产物路径校验
  （`scripts/check-pages-build.mjs`）。
- 多标签接管另有 nightly 压力任务：`multiTabRole.spec -g 接管 --repeat-each=20 --workers=2 --retries=0`
  （不重试；失败即红并上传现场，见 `.github/workflows/ci.yml`）。

## 3. 断言纪律

- 数据探针优先：断言 `window.__spinthDebug.__debug`（DEV 调试入口）或公开查询，不靠截图代替数据。
- E2E 坐标从探针世界坐标反推屏幕坐标（加画布偏移与顶栏 44px），禁手写屏幕数字。
- 修过一次的编排 bug 必须留下桩测试；新护栏做区分验证（旧实现跑新用例应红）。
- 单测不依赖真实网络、真实计时器、真实浏览器下载；E2E 不依赖未跟踪 actuals。
- 布局断言双向：宽度下界 + 高度上界。
- 文本缩放断言读 `getComputedStyle` 的字号与行高、几何用 boundingBox，不靠截图（视觉
  基线只截画布，证不了铬件）；注入根字号只证明 rem 链路，浏览器「默认字号」设置路径
  （同时改变媒体查询的 rem 解析）另走人工验收。
- 浮层/幽灵类断言注意 Playwright 对 `opacity:0` 也判 visible，使用 `toHaveCSS` 或 transform 探针。

## 4. 视觉快照

- 定位：数据探针的补充层，不是替代。探针能证数据，证不了像素。
- 适用：主题双态整帧、marks 粗细/颜色、旋转/形变。
- 禁用：动画/光标/时间敏感、外部资源依赖、高频 DOM 文本。
- 基线：`packages/app/e2e/visual.spec.ts-snapshots/`，按平台分文件（`-darwin.png`
  与 `-linux.png` 各 12 张）。容差 `maxDiffPixelRatio: 0.02`；不得用未跟踪截图
  代替基线。改渲染后重生成 darwin 基线先删旧 PNG：`--update-snapshots` 在容差内
  不重写既有文件（细小改动不到截图面积 2% 时用例照过、基线不动）。
- darwin：系统 Chrome（`channel: chrome`）本地直接跑；`@visual` 用例另带 DPR=1 /
  WebGL / 字体就绪三项环境断言（只影响失败信息，不改像素）。
- linux：容器固定环境生成与校验（specs/linux-visual）——`pnpm visual:linux`
  校验、`--update` 生成回写（内建新容器复验）、`--stability` 双跑 SHA-256
  全等；提交基线前先跑 `--stability`（specs §10.3 仪式，脚本不强制）。
  宿主要求 docker + rsync；镜像 tag 含环境指纹（字体版本/Dockerfile/fonts.conf
  任一变动自动重建）。
  镜像 = 官方 playwright noble 派生（fonts-noto-cjk 版本必传 + fontconfig
  prefer Noto Sans CJK SC + 构建期 fc 断言）；视觉 flags 只在
  `E2E_VISUAL_CHANNEL=bundled` 时注入，不影响 darwin 路径。
- 护栏：`scripts/check-visual-baselines.mjs`（stem × 双平台存在/非空/PNG 头 +
  目录白名单）接入 `pnpm verify` 与 CI gate；CI visual job 为真门禁（容器校验，
  失败即红，diff 现场上传 artifact）。
- 版本纪律：`@playwright/test` 精确 pin，且与 `docker/visual.Dockerfile` base
  tag 原子同改（执行器构建前断言，不符 exit 2）。

## 5. 覆盖率与已知缺口

- coverage include 收窄到 TS/TSX；阈值 66/58/68/57（语句/分支/行/函数），低于基线即红。
- 资产 GC Web Locks 单写者已修复并有回归测试。
- 多标签单写者/只读/接管由 `multiTabRole`/`multiTabReadonly` E2E + tabSession 单测覆盖
  （[21-multi-tab](21-multi-tab.md)）；跨标签实时同步未实现（非目标）。
- 存储状态：StorageStatusService 10 单测 + storageMath 6 单测 + E2E 8 例
  （docs/02 §6.1；阈值/降级/申请语义有分支覆盖）。
- 项目导出/导入已有 68 单测 + 7 E2E 覆盖；规格见 [20-project-file](20-project-file.md)。
- 测试文件不套用 400 行上限：按文件/功能域拆分（单测按 describe 域，E2E 一个
  spec 一个用户流程域）；行数不作为门禁，但同一手势 helper 不在各 spec 里复制
  （时序图 spec 的指针手势与坐标换算在 `helpers/sequenceGestureE2e.ts`，带断言的
  建件 / 画线在 `helpers/sequenceE2e.ts`）。E2E 目录不在 tsconfig 的 include 里，
  引用错误只能靠真跑发现——判定只认退出码与 passed / failed / skipped 汇总行。
