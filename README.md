# Spinth

**Local-first whiteboard, mind map and diagram editor. Everything stays in your browser.**

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE) [![Demo](https://img.shields.io/badge/demo-live-8f7dff)](https://xiezongchen.github.io/Spinth/)

Spinth is an infinite canvas for shapes, text, sticky notes, images, freehand drawing,
connectors and mind maps. Documents, undo history and image assets live in the browser
(IndexedDB): there is no account, no server and no telemetry.

**[Open the live demo →](https://xiezongchen.github.io/Spinth/)**

## Features

- Infinite canvas with 20 shape types, text, sticky notes, images, freehand pen, segmented eraser and smart connectors
- Seven built-in diagram families: flowcharts, mind maps & org charts (with collapse & tree re-parenting), network topology symbols, containers/swimlanes, UML sequence diagrams, UML class & ER diagrams, and BPMN 2.0 core subset (with optional validation)
- Multi-select, grouping, align / distribute, grid snapping, magnetic guides & equal-spacing chains
- Rich text editing with lazy-loaded TipTap kernel, per-selection typography overrides and inline marks
- Undo / redo backed by a Yjs document plus IndexedDB, surviving page reloads
- Content-addressed local asset store with shared GPU texture keep-alive: images are deduplicated, documents keep short refs
- Project files & Mermaid interop: export/import portable `.spinth.zip` archives, plus offline bidirectional Mermaid import/export (`flowchart`, `sequenceDiagram`, `mindmap`, `classDiagram`, `erDiagram`) with auto-layout and semantic styling
- Local boards drawer (`BoardsDrawer`), 6 built-in diagram templates, collapsible 2D minimap, style brush and 2x PNG export
- Light and dark themes, WCAG AA contrast, keyboard navigation & 200% zoom layout
- Multi-tab safety: a single writer owns the document, other tabs follow read-only with automatic promotion

## Quick start

```bash
pnpm install      # Node >= 24, pnpm 11.28.5
pnpm dev          # http://localhost:5173
pnpm build        # production build
pnpm test         # unit tests
pnpm test:e2e     # Playwright end-to-end suites
pnpm verify       # hygiene + lint + format + typecheck + licenses + unit + build
```

## Architecture

| Package          | Role                                                   |
| ---------------- | ------------------------------------------------------ |
| `packages/core`  | `@spinth/core` — framework-agnostic SDK (PIXI 8 + Yjs) |
| `packages/react` | `@spinth/react` — read-only zustand mirror plus DOM UI |
| `packages/app`   | `@spinth/app` — Vite application shell                 |

Three invariants keep the data path honest:

1. Every write goes through Yjs; rendering only subscribes to Yjs.
2. `core` never imports a UI framework, `react` never touches PIXI or Yjs directly,
   `app` consumes `react` only.
3. No server, account or remote sync sits on the startup path — the offline
   single-device experience is the product, not a fallback.

Implementation notes and specifications live in [`docs/`](./docs/README.md).

## Browser support

Spinth needs IndexedDB and WebGL support on desktop browsers.
Chromium is the automated baseline: every end-to-end and visual test runs there.
Firefox and Safari are expected to work but are not covered by CI yet.

## Privacy

- No account, no sign-up, no analytics, no third-party scripts.
- Documents, undo history and images stay in the browser's local storage.
- Nothing is uploaded; data only leaves the machine when you explicitly export (`.spinth.zip`, PNG, or Mermaid).
- Clearing site data deletes your boards — export first if you need a backup.

## Deployment

Static hosting is enough. For a sub-path deployment such as GitHub Pages, inject the base
path at build time and verify the artifact:

```bash
SPINTH_BASE=/Spinth/ pnpm build
node scripts/check-pages-build.mjs packages/app/dist /Spinth/
```

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](./CONTRIBUTING.md)
first: the repository is gated by `pnpm verify`, and commits are expected to carry a
Developer Certificate of Origin sign-off (`git commit -s`).

## License

[MIT](./LICENSE). Third-party licenses are listed in
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
