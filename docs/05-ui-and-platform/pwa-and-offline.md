# PWA、Service Worker 与离线架构

## 1. 功能目标与边界

实现「**可安装到桌面、断网可冷启动编辑、新版本可控送达**」，同时严格保持数据层单机隔离：

- **离线冷启动与首装即受控**：首次在线访问安装完成即 `clients.claim()`，无需二次刷新即可断网刷新并完整编辑、撤销与持久化；
- **子路径安全**：支持根路径与任意子路径部署（如 `SPINTH_BASE=/Spinth/`），SW scope 与 manifest 路径完全自适应；
- **可控更新**：新版本就绪后通过顶部横幅提示用户手动点击「刷新」生效，绝不后台强刷打断编辑或破坏多标签写锁；
- **开发零污染**：`pnpm dev` 不注册 Service Worker，HMR 与 React Refresh 不受影响。

**明确非目标**：推送通知、Background Sync、Share Target / File Handler、缓存用户 IndexedDB 数据、缓存跨源外链图片（外链仍走既有占位与重试语义）、接管浏览器原生安装弹窗（`beforeinstallprompt`）。

## 2. 分层架构设计

PWA 设施全部收口在应用壳 `packages/app/src/pwa/`，SDK（`@spinth/core` / `@spinth/react`）对其零感知：

```text
packages/app/src/pwa/
├── serviceWorker.ts      页面侧注册 / 更新检测 / 刷新守卫（端口注入，可单测）
├── useServiceWorker.ts   React 状态薄钩子
├── PwaUpdateBanner.tsx   「新版本可用」顶部横幅（role="status"，data-spinth-ui）
├── precacheManifest.ts   构建期纯函数：扫描 dist 生成确定性内容哈希清单与版本号
└── sw/
    ├── sw.ts             独立 WebWorker 全局：生命周期与 fetch 路由装配
    └── cachePolicy.ts    纯函数：请求分类与导航缓存键归一化
```

架构铁律：

1. **零第三方 SW 框架**：手写极简四路路由，不引入 Workbox 第二套版本语义；
2. **SW 绝对隔离**：`src/pwa/sw/**` 使用独立 `tsconfig.sw.json`（`ES2023 + WebWorker`），ESLint 禁止导入 `@spinth/*` 与 `react`，且不访问 IndexedDB；
3. **版本由构建产物实算**：`vite.sw.config.ts` 在主构建之后扫描 `dist/`，基于全部预缓存文件内容的 SHA-256 确定性计算 `version`（12 位 hex），注入 `dist/sw.js` 并输出侧车 `.sw-manifest.json` 供产物校验脚本核对。

## 3. 缓存策略与路由分类（`cachePolicy.ts`）

SW 运行时以自身脚本位置推导基路径（`const BASE = new URL('./', self.location).href`），不硬编码部署前缀。`classifyRequest` 按固定短路顺序分类：

1. 非 `GET`、带 `Range` 头、跨源请求（外链图片）或 `pathname` 不在 `basePath` 下 → **`passthrough`**（直接放行不拦截）；
2. `mode === 'navigate'` → **`navigation`**：采用 **Network-First（`cache: 'no-cache'`，3s 超时）→ 预缓存 Shell 回退**。导航键统一归一化为 `new URL(base, origin).href`（去除 `?doc=` 查询参数）；**导航网络响应绝不回写 Shell 缓存**，确保离线拿到的 HTML 与缓存内资产永远同版本；
3. 命中预缓存清单（含所有哈希 JS/CSS、懒加载的 TipTap/`fflate`/compaction worker chunk、根图标以及 `*-latin-*.woff2` 首屏字体子集）→ **`precached`**：**Cache-First**；
4. 其余 `*.woff2` 字体子集（如 cyrillic / latin-ext）→ **`runtime-revalidate`**：**Stale-While-Revalidate**（写入 `spinth-runtime-v1`）；
5. 其余同源未知路径 → **`passthrough`**（不写缓存，防无界增长）。

> 只预缓存 `latin` 字体子集可保证首装即断网时首屏文字与在线一致，同时避免多花 ~108 KB 预缓存低频字集；排除 `*.map`、`sw.js` 自身与非运行时源图 `spinth-logo.png`。

## 4. 生命周期、版本更新与多标签协作

### 4.1 SW 生命周期

- **`install`**：创建 `spinth-shell-<version>` 缓存并拉取清单全部条目（`index.html` 用 `cache: 'reload'`，并同时写入归一化导航键）；任一条目失败即终止安装，保留旧版 SW。
- **`activate`**：立即清理所有非当前版本的 `spinth-*` 旧缓存（不做跨代保留，保证全量预缓存自洽），随后调用 `clients.claim()`。
- **`message`**：仅响应 `{ type: 'SKIP_WAITING' }` 触发 `skipWaiting()`。

### 4.2 可控更新交互与多标签安全

- 页面注册使用 `register(publicAsset('sw.js'), { scope: SITE_BASE, updateViaCache: 'none' })` 绕过静态托管 HTTP 缓存；切回可见时按 `>= 60min` 节流触发 `registration.update()`。
- 发现 `waiting` SW 时，顶部居中展示 `PwaUpdateBanner`（与 `OfflineBar` 同锚点且互斥）：
  - 点击「稍后」：本会话内关闭提示，不打断编辑；
  - 点击「刷新」：置本页 `pendingReload = true` 并发送 `SKIP_WAITING`；监听 `controllerchange` 后**仅点击的那一页**执行单次 `reload()`（3s 兜底刷新防无响应）。
- **多标签协同安全**：其余标签页收到 `controllerchange` 时不会自动刷新，仅将横幅切换为「已就绪」提示，避免多标签同时重载引发 Web Lock 写者抖动；刷新后的标签按标准流程重新判定 leader/follower 角色（详见 [multi-tab-and-readonly.md](../02-data-and-storage/multi-tab-and-readonly.md)）。

## 5. 构建与子路径部署校验

- **两步原子构建**：主构建生成 `dist/` 后立即执行 `vite build --config vite.sw.config.ts` 生成单文件 IIFE `dist/sw.js`；若 `dist/index.html` 缺失直接构建失败。
- **清单与图标**：`public/manifest.webmanifest` 使用相对路径（`start_url: "."`、`scope: "."`），配套 192/512 透明图标与 `maskable-512` 白底图标。
- **构建产物护栏（`scripts/check-pages-build.mjs`）**：验证 `SPINTH_BASE` 前缀覆盖、`sw.js` 与 manifest 存在、注册路径未写死根路径、预缓存清单与 `dist` 文件逐一对齐且总预算 `<= 3 MB`。
