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

测试按「纯逻辑 → 编排 → 整机」三层组织；本篇只记录域划分与门禁结构，不维护
随提交漂移的计数，明细以 `pnpm test` / `pnpm test:e2e` 输出为准。

- 纯逻辑单测（core / react / app）：core 覆盖数据引擎、几何与交互纯函数、渲染同步
  规则、各控件 Model / Vm / Service 与统一编辑会话；react 覆盖 zustand 桥与组件
  渲染；app 覆盖 PWA 纯逻辑与 Service Worker 控制器桩。
- 编排层桩测试：指针流 → 预览 / 吸附 / 落库 / 事务边界，协作者用桩对象；时序图、
  容器、树形图、连线、剪贴板等专项按域拆分在 `packages/core/src/__tests__/`。
- E2E：主配置覆盖画布整机链路（创建 / 拖拽 / undo / 刷新恢复 / 导出 / 多标签 /
  可访问性 / 移动端 / 时序图样本等），pwa 配置独立跑安装与离线路径；`@visual`
  用例单独标记。
- 视觉基线：darwin 系统 Chrome 与 linux 容器 Chromium 双平台，基线按平台分目录；
  `check-visual-baselines` 守齐全、非空与目录白名单。
- 专项守卫：a11y（对比度 / 键盘协议 / 布局矩阵）、mobile（390 九面）、textScale
  （根字号 200%）、touchPen（触摸 / 笔）、debugSurface（公开面与只读探针）、pwa
  （离线 / 更新 / 零探针）；断言口径见对应 specs/ 文档。
- CI 分层：gate（hygiene / lint / format / typecheck / 单测 / build + fast E2E）、
  timing / bench（nightly）、visual（容器固定环境）、multitab（接管压力）、
  pages（子路径构建与产物校验）；命令与筛选见 `.github/workflows/ci.yml`。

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
  与 `-linux.png` 两套；当前 16 个 stem × 2 平台 = 32 张）。容差
  `maxDiffPixelRatio: 0.02`；不得用未跟踪截图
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

- coverage include 收窄到 TS/TSX；阈值按实测 -1.5 向下取一位且只升不降
  （语句/分支/行/函数），低于阈值即红；实测值以 `pnpm test:coverage` 输出为准，
  不写死在本篇。
- 资产 GC Web Locks 单写者已修复并有回归测试。
- 多标签单写者/只读/接管由 `multiTabRole`/`multiTabReadonly` E2E + tabSession 单测覆盖
  （[21-multi-tab](21-multi-tab.md)）；跨标签实时同步未实现（非目标）。
- 存储状态：StorageStatusService / storageMath 单测 + E2E（docs/02 §6.1；
  阈值/降级/申请语义有分支覆盖）。
- 项目导出/导入由单测 + E2E 覆盖；规格见 [20-project-file](20-project-file.md)。
- 测试文件不套用 400 行上限：按文件/功能域拆分（单测按 describe 域，E2E 一个
  spec 一个用户流程域）；行数不作为门禁，但同一手势 helper 不在各 spec 里复制
  （时序图 spec 的指针手势与坐标换算在 `helpers/sequenceGestureE2e.ts`，带断言的
  建件 / 画线在 `helpers/sequenceE2e.ts`）。E2E 目录不在 tsconfig 的 include 里，
  引用错误只能靠真跑发现——判定只认退出码与 passed / failed / skipped 汇总行。
