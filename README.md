<div align="center">

# Spinth

**Local-first infinite canvas for whiteboards, mind maps, and technical diagrams.**  
No accounts, no servers, no telemetry — everything stays in your browser.

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/demo-live-8f7dff)](https://xiezongchen.github.io/Spinth/)

**[Try Spinth in your browser →](https://xiezongchen.github.io/Spinth/)**

<br />

![Spinth Preview](./packages/app/public/og-image.png)

</div>

---

## Why Spinth?

- **100% Local-First & Private** — Open and draw immediately. Documents, undo history, and image assets are stored locally in IndexedDB and survive refreshes offline.
- **7 Built-in Diagram Families** — Go beyond basic sticky notes with native support for flowcharts, mind maps, org charts, network diagrams, swimlanes, UML, and BPMN.
- **Offline Mermaid Import & Export** — Paste Mermaid code (`flowchart`, `sequenceDiagram`, `mindmap`, `classDiagram`, `erDiagram`) to auto-layout and style it with Spinth's semantic palette, or export any board/selection back to clean Mermaid text.
- **Fast Canvas & Keyboard-First UX** — Powered by PIXI 8 WebGL, magnetic smart guides, orthogonal obstacle-avoiding connectors, rich text editing, style brush, collapsible minimap, and light/dark themes.

---

## What You Can Draw

| Diagram Type                | What It's Good For                | Highlights                                                                                           |
| :-------------------------- | :-------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **Freehand Whiteboard**     | Brainstorming, notes, wireframes  | 20 shapes, rich text, sticky notes, images, pen, segmented eraser                                    |
| **Flowcharts**              | Business & system workflows       | ISO 5807 shapes, obstacle-avoiding connectors, self-loops, grid snap, quick-add                      |
| **Mind Maps & Org Charts**  | Idea trees, team hierarchies      | Tab/Enter keyboard editing, drag re-parenting, subtree collapse, horizontal/vertical layouts         |
| **Network & Architecture**  | System topology, cloud diagrams   | Built-in vector symbol library, per-instance tinting, region frames                                  |
| **Containers & Swimlanes**  | Cross-team processes, grouping    | Multi-lane rows/columns with draggable dividers, cascade move/copy/delete                            |
| **UML Sequence Diagrams**   | API calls, service interactions   | Lifelines (`box`/`actor`), activation bars, sync/async/return messages, `alt`/`opt`/`loop` fragments |
| **UML Class & ER Diagrams** | Domain modeling, database schemas | Multi-section class/entity cards, PK/FK badges, full UML & crow's-foot arrows, multiplicities        |
| **BPMN 2.0 Core**           | Formal business processes         | Events, gateways, task badges, multi-lane pools, smart flow typing, optional static validation       |

Need a head start? Open a blank board to pick from **6 one-click diagram templates**, or switch between local boards anytime in the **Boards Drawer**.

---

## Import & Export

| Format                              | Direction       | Use Case                                                                                       |
| :---------------------------------- | :-------------- | :--------------------------------------------------------------------------------------------- |
| **Mermaid (`.mmd` / `.md`)**        | Import & Export | Convert between Mermaid text and styled native Spinth diagrams (5 diagram types, 100% offline) |
| **Project Archive (`.spinth.zip`)** | Import & Export | Portable full-fidelity backup including document state and embedded image assets               |
| **PNG (2x Retina)**                 | Export          | High-DPI export of the full canvas or current selection for docs and slides                    |

---

## Privacy & Local Storage

- **Zero tracking**: No accounts, no sign-up, no analytics, no third-party scripts.
- **Offline by default**: Data only leaves your machine when you explicitly export (`.spinth.zip`, PNG, or Mermaid).
- **Multi-tab safe**: One active writer tab owns a board at a time; other tabs open read-only and automatically take over if the writer closes.
- **Backup tip**: Clearing browser site data deletes local boards — export `.spinth.zip` for long-term backups.

---

## Run Locally

Requires **Node >= 24** and **pnpm 11.28.5**.

```bash
pnpm install        # install dependencies & git hooks
pnpm dev            # start dev server at http://localhost:5173
pnpm build          # production build + bundle budget check
pnpm test           # unit tests (vitest)
pnpm test:e2e       # Playwright end-to-end tests
pnpm verify         # full quality gate (hygiene, lint, format, typecheck, tests, build)
```

---

## Architecture

Spinth is organized as a strict unidirectional monorepo (`app → react → core`):

```mermaid
flowchart LR
  App["@spinth/app<br/>Vite Shell · Modals · Themes"] --> React["@spinth/react<br/>Zustand Mirror · DOM UI"]
  React --> Core["@spinth/core<br/>BoardPublicApi · Services"]
  Core --> Yjs[("Yjs + IndexedDB<br/>Single Source of Truth")]
  Yjs --> Pixi["PIXI 8 Canvas<br/>Reactive Renderer"]
```

| Package          | Role                                                                                                         |
| :--------------- | :----------------------------------------------------------------------------------------------------------- |
| `packages/core`  | `@spinth/core` — Framework-agnostic SDK (PIXI 8 rendering, Yjs data engine, widgets, offline Mermaid engine) |
| `packages/react` | `@spinth/react` — Read-only Zustand store mirror, command bridge, accessible DOM chrome                      |
| `packages/app`   | `@spinth/app` — Vite + React 19 application shell, theme tokens, boards drawer, import/export modals         |

**Three core invariants:**

1. **All writes go through Yjs; all rendering subscribes to Yjs.**
2. **Strict layer isolation:** `core` has no UI framework dependency; `react` never touches PIXI or Yjs; `app` only consumes `react`.
3. **Offline-first by design:** No server or remote sync sits on the startup path.

For deep engineering design docs, see [`docs/README.md`](./docs/README.md).

---

## Browser Support & Deployment

- **Browsers**: Desktop browsers with IndexedDB and WebGL support. Chromium is the automated CI & visual baseline; Firefox and Safari are expected to work.
- **Static Deployment**: Any static host works. For sub-path deployments (e.g. GitHub Pages):

```bash
SPINTH_BASE=/Spinth/ pnpm build
node scripts/check-pages-build.mjs packages/app/dist /Spinth/
```

---

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a PR (`pnpm verify` must pass, and commits require DCO sign-off via `git commit -s`).

Licensed under [MIT](./LICENSE). Third-party licenses are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
