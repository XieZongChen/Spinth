# 测试分层、CI 门禁与双平台视觉基线

## 1. 四层测试架构

测试按「纯逻辑 → 编排桩测 → 整机 E2E → 视觉快照」四层互补组织（明细计数以 `pnpm test` / `pnpm test:e2e` 实时输出为准，不写死在文档中）：

| 层级         | 守卫对象                                                                                        | 位置与工具                            |
| ------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------- |
| 纯逻辑单测   | 几何数学、吸附与等间距、断行测量、`DataProcessor`、渲染同步六原则、BPMN 校验                    | `packages/*/src/__tests__/`（vitest） |
| 编排层桩测试 | 指针状态机 → 预览/吸附/落库/事务边界/级联归属；协作者通过构造注入内存桩                         | `packages/*/src/__tests__/`（vitest） |
| 整机 E2E     | 真实浏览器全链路（创建、拖拽、撤销、持久化、多标签、项目文件、a11y、200% 缩放、七类常见图样本） | `packages/app/e2e/`（Playwright）     |
| 视觉基线     | 像素级回归：主题双态、富文本 marks、旋转/形变、七类常见图真实样本                               | `packages/app/e2e/visual.spec.ts`     |

测试目录约定：

- `@spinth/core` 单测统一放在 `packages/core/src/__tests__/`，按 `src/` 域目录镜像组织；
- `@spinth/app` 单测统一放在 `packages/app/src/__tests__/`（纯逻辑 `*.test.ts` 走 `app` node 环境，组件渲染 `*.render.test.tsx` 走 `app-dom` jsdom 环境）；
- 端到端与视觉基线用例扁平放在 `packages/app/e2e/`（保持 Playwright 双平台快照目录路径稳定），公共手势与探针抽入 `packages/app/e2e/helpers/` 复用；
- 测试文件按功能域拆分，不套用 600 行源码上限。

## 2. 断言与覆盖率纪律

- **数据探针优先**：E2E 优先通过 `window.__spinthDebug.__debug`（DEV 调试面）与公开查询断言数据状态，不拿截图替代数据验证；指针坐标由世界坐标经画布 `getBoundingClientRect()` 偏移反推，禁止硬编码屏幕像素或顶栏常量。
- **区分验证（防假绿）**：修复编排缺陷或新增护栏时，确认旧实现或变异代码会使对应测试转红。
- **单测隔离**：不依赖真实网络、真实长计时器或真实浏览器下载；不引入全局 mock，协作方经构造注入替身。
- **布局与缩放断言**：布局断言同时检查宽度下界与高度上界；200% 文本缩放断言读取 `getComputedStyle` 与 `boundingBox`；注意 Playwright 对 `opacity: 0` 元素也判 `visible`，浮层/幽灵需校验 CSS 或 transform 探针。
- **覆盖率棘轮**：`vitest.config.ts` 的 `coverage.include` 覆盖 `packages/core/src` 与 `packages/app/src/{store,a11y,components,treeAddLayout.ts}` 业务 TS/TSX，语句/分支/行/函数阈值只升不降，低于阈值门禁失败。
- **共享 worker 与文件级收尾**：`packages/core` 单测以 `pool: 'threads'` + `isolate: false` + `fileParallelism: false` 在单个复用 worker 内顺序跑（pixi/zod/yjs 只求值一次，且避免多 worker 在 node/jsdom 环境间反复重建）；`src/__tests__/helpers/fileTeardown.ts` 作为 setupFile 在每个文件结束时还原 `vi.stubGlobal` / spy / 环境变量 / 假计时器。不用 `unstubGlobals` / `restoreMocks` 配置项——它们逐用例还原，会抹掉文件顶层或 `beforeAll` 建立的桩。`app` 与 `app-dom` 保持逐文件隔离。
- **顺序无关**：测试不得依赖文件执行顺序或其他文件残留的模块状态；CI 以 `--sequence.shuffle.files` 乱序执行，失败时按输出头部的 seed 用 `--sequence.seed=<seed>` 本地复现。

## 3. 本地增量门禁与 CI 分层门禁

本地与 CI 按「本地增量快反馈 + CI 全量乱序兜底」分工：

- **本地 `pre-push`（`scripts/pre-push-gate.mjs`）**：纯 `.md` 推送走文档快检（`hygiene + doc-refs + prettier`）；常规改动交 `scripts/verify.mjs --incremental`（阶段 1 静态快检含 `hygiene / font-units / core-structure / doc-refs / licenses / notices / symbols / visual-baselines / casts / prettier`），按 `scripts/lib/change-scope.mjs` 收窄——单测走 `vitest related` 沿模块依赖图选择、lint/typecheck/prettier 命中 `.cache/` 本地缓存、纯测试/文档改动跳过生产构建。改动 `package.json` / lockfile / `vitest|vite|tsconfig|eslint|prettier` 配置 / 门禁脚本 / `fileTeardown.ts`、删除源码文件、改动超过 60 文件或推送新分支无基线时自动回退全量。
- **手动命令**：`pnpm verify` 跑全量（含 `pnpm build` 内嵌的 `check-debug-bundle.mjs` 与 `check-bundle-budget.mjs`，见 [performance.md](../03-render-and-interaction/performance.md) §3）；`pnpm verify:fast` 对相对上游分支的已提交与未提交改动跑增量门禁。
- **CI（`.github/workflows/ci.yml`）**：每次 push / PR 跑全量门禁，单测与 coverage 合并为一次 `pnpm test:coverage --sequence.shuffle.files`。

| Job               | 触发时机       | 执行内容                                                                                                                                                                                                                         |
| ----------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gate`            | 每次 push / PR | 静态护栏（视觉基线齐全 / 字号单位 / 强转棘轮 / prettier / doc-refs）+ lint + typecheck + 单测与 coverage（乱序全量）+ build（含调试面扫描与首屏预算）+ Pages 子路径校验 + fast E2E（`--grep-invert "@timing\|@bench\|@visual"`） |
| `timing`          | nightly / 手动 | `--workers=1` 运行 `@timing` 与 `@bench` 性能/时敏套件                                                                                                                                                                           |
| `multitab-stress` | nightly / 手动 | 多标签接管用例 `--repeat-each=20 --retries=0` 压测                                                                                                                                                                               |
| `visual`          | nightly / 手动 | Linux 容器化视觉基线校验；支持手动 `visual_update` 分支生成可审计 artifact                                                                                                                                                       |

## 4. 双平台视觉基线架构（darwin + linux）

视觉基线作为数据探针的像素补充层，按平台分文件存放在 `packages/app/e2e/visual.spec.ts-snapshots/`（`<stem>-darwin.png` 与 `<stem>-linux.png`，容差 `maxDiffPixelRatio: 0.02`），不追求跨平台像素一致，确保平台内严格可复现：

- **darwin**：本地系统 Chrome（`channel: 'chrome'`）运行；`@visual` 用例前置断言 `DPR=1`、WebGL 上下文与字体就绪。
- **linux 容器化固定环境（`docker/visual.Dockerfile` + `scripts/visual-linux.mjs`）**：
  - **单一版本与环境契约**：`@playwright/test` 在 `package.json` 精确锁定版本；Dockerfile 基于 digest 锁定的官方 `playwright:v<ver>-noble`（`linux/amd64`），额外安装固定版本 `fonts-noto-cjk` 并经 `docker/visual-fonts.conf` 将 `sans-serif` 首选绑定至 `Noto Sans CJK SC`（构建期 `fc-match` 断言，杜绝中文豆腐块与地域字形漂移）。
  - **固定渲染参数**：仅在 `E2E_VISUAL_CHANNEL=bundled` 时注入 `--force-color-profile=srgb`、`--disable-lcd-text`、`--font-render-hinting=none`、`--use-gl=angle`、`--use-angle=swiftshader`、`--enable-unsafe-swiftshader`、`--disable-dev-shm-usage`，完全不影响 macOS 路径。
  - **源码只读隔离**：执行器将源码复制至 `.cache/visual-linux/` 独立 work 目录在容器内安装依赖并运行 `--workers=1 --retries=0`，不污染宿主 `node_modules`。
  - **执行模式**：
    - `pnpm visual:linux`：校验全部 `-linux.png` 基线；
    - `pnpm visual:linux --update`：重新生成并回写宿主基线，且自动新起一轮校验确认自洽；
    - `pnpm visual:linux --stability`：两次独立 fresh work 生成并逐字节比对 SHA-256，提交新基线前执行确认零抖动。
- **防假绿护栏（`scripts/check-visual-baselines.mjs`）**：从 `visual.spec.ts` 自动提取全部 `toHaveScreenshot` 字面量 stem（单一事实源，禁止手写副本），在 `pnpm verify` 与 CI `gate` 中强制校验双平台基线齐全、非空、PNG 头有效，并拦截未清理的 `-actual.png` 或未知平台文件。
- **版本升级纪律**：升级 Playwright 版本或容器 digest 必须作为原子提交，同步更新 `package.json`、`docker/visual.Dockerfile` 及双平台全部基线。
