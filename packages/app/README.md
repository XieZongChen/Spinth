# @spinth/app

应用壳（Vite 7 + React 19 + Tailwind 4）：单编辑页（`?doc=xxx`）、主题令牌
（`tokens.css` + `theme.ts` 换肤）、项目导出/导入菜单、存储状态面板、多标签只读提示与
E2E 套件（`e2e/`，详见 `docs/06-engineering/testing-and-visual.md`）。

基于 `@spinth/core` 的 Vite + React 19 应用（含 zustand 只读镜像、画布 UI 与壳层）。开发：仓库根 `pnpm dev`（:5173）；E2E：仓库根 `pnpm test:e2e`。

品牌资产在 `public/`：`spinth-logo.png` 是原图；`spinth-mark.png` 裁掉透明留白，
供顶栏/加载态使用；`favicon-32.png` 由 mark 派生，供浏览器标签页使用；`og-image.png`
供社交分享预览使用。
