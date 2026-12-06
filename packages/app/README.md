# @spinth/app

应用壳（Vite 7 + React 19 + Tailwind 4）：单编辑页（`?doc=xxx`）、主题令牌
（`tokens.css` + `theme.ts` 换肤）、项目导出/导入菜单、存储状态面板、多标签只读提示、
PWA / Service Worker 离线支持与 E2E 套件（`e2e/`，详见 `docs/06-engineering/testing-and-visual.md`）。

只消费 `@spinth/react`。开发：仓库根 `pnpm dev`（:5173）；E2E：仓库根 `pnpm test:e2e`。

品牌资产在 `public/`：`spinth-logo.png` 是原图；`spinth-mark.png` 裁掉透明留白，
供顶栏/加载态使用；`favicon-32.png`、`apple-touch-icon.png` 及 `icons/` 由 mark/logo 派生，
供浏览器标签页与 PWA 主屏使用。
