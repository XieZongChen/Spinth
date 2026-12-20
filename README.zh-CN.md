<div align="center">

# Spinth

**本地优先的无限画布白板、思维导图与常见图编辑器。**  
无需账号、无需服务端、零埋点——所有数据都留在你的浏览器里。

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![在线 Demo](https://img.shields.io/badge/demo-live-8f7dff)](https://xiezongchen.github.io/Spinth/)

**[立即在浏览器中打开 Demo →](https://xiezongchen.github.io/Spinth/)**

<br />

![Spinth 预览](./packages/app/public/og-image.png)

</div>

---

## 为什么选择 Spinth？

- **100% 本地离线与隐私安全** — 打开即画，无需登录。文档、撤销历史与图片资产全部保存在浏览器本地（IndexedDB），断网可用、刷新不丢。
- **内置七类专业图表** — 不只是便签白板，原生支持流程图、思维导图、组织架构图、网络拓扑图、多泳道、UML 与 BPMN。
- **离线 Mermaid 双向导入导出** — 粘贴 Mermaid 代码（流程图 / 时序图 / 思维导图 / 类图 / ER 图）即可自动排版并按 Spinth 柔和语义色板美化，也可随时将画布或选区导出回标准 Mermaid 文本。
- **流畅画布与高效交互** — 基于 PIXI 8 无限画布，提供粘滞参考线、正交避障连线、富文本编辑、跨类型格式刷、可折叠小地图与浅/深双主题。

---

## 你能画什么

| 图种                   | 适用场景                     | 核心体验                                                                 |
| :--------------------- | :--------------------------- | :----------------------------------------------------------------------- |
| **自由白板**           | 头脑风暴、草图、方案记录     | 20 种形状、富文本、便签、图片、自由画笔、分段橡皮                        |
| **标准流程图**         | 业务流程、系统状态流转       | ISO 5807 形状映射、正交避障连线、紧凑自环、网格吸附、四向快捷续建        |
| **思维导图与组织架构** | 想法梳理、汇报结构、团队架构 | `Tab` / `Enter` 全键盘建树、拖拽重排、子树折叠、横向/纵向切换            |
| **网络拓扑与架构图**   | 系统部署、云架构设计         | 内置矢量设备与存储符号库、逐实例着色、无填充区域框                       |
| **容器与多泳道**       | 跨团队协作、模块分区         | 行/列多泳道与可拖拽分隔线、容器带子元素级联移动/复制/删除                |
| **UML 时序图**         | 接口调用、微服务交互         | 生命线（方框/小人）、激活条、同步/异步/返回消息、`alt`/`opt`/`loop` 片段 |
| **UML 类图与 ER 图**   | 领域建模、数据库表结构       | 分栏类框与实体表、`PK`/`FK` 徽标、完整 UML 与鸦爪基数箭头、两端多重性    |
| **BPMN 2.0 核心子集**  | 规范化业务流程建模           | 事件/网关/任务角标、多泳道池、同池/跨池智能流型纠正、可选静态校验        |

新建空白画布即可一键套用 **6 类内置专业图模板**，也可随时在左上角 **「我的画布」** 抽屉中切换与管理多个本地画布。

---

## 导入与导出

| 格式                          | 方向        | 说明                                                           |
| :---------------------------- | :---------- | :------------------------------------------------------------- |
| **Mermaid（`.mmd` / `.md`）** | 导入 & 导出 | 支持五类常见图种的离线双向转换，导入自动布局并套用语义样式预设 |
| **项目归档（`.spinth.zip`）** | 导入 & 导出 | 便携式无损备份，完整包含画布数据与内嵌图片资产                 |
| **高清图片（2x PNG）**        | 导出        | 导出整张画布或当前选区，直接用于文档与演示稿                   |

---

## 隐私与本地存储

- **零追踪**：无账号、无注册、无统计埋点、无任何第三方脚本。
- **默认离线**：不上传任何数据，仅在你主动导出（`.spinth.zip` / PNG / Mermaid）时数据才离开本机。
- **多标签安全**：同一文档始终由单个标签页独占写入，其余标签页只读跟随，原标签关闭后自动接管。
- **备份提醒**：清除浏览器站点数据会删除本地画布，重要内容请定期导出 `.spinth.zip`。

---

## 本地开发

环境要求：**Node >= 24**、**pnpm 11.28.5**。

```bash
pnpm install        # 安装依赖与 git 钩子
pnpm dev            # 启动开发服务（http://localhost:5173）
pnpm build          # 生产构建 + 首屏体积预算校验
pnpm test           # 单元测试（vitest）
pnpm test:e2e       # Playwright 端到端测试
pnpm verify         # 全量门禁（卫生、lint、格式、类型、单测、构建）
```

---

## 架构概览

仓库采用严格单向依赖的三层分包结构（`app → react → core`）：

```mermaid
flowchart LR
  App["@spinth/app<br/>Vite 应用壳 · 弹窗 · 主题"] --> React["@spinth/react<br/>Zustand 镜像 · DOM UI"]
  React --> Core["@spinth/core<br/>BoardPublicApi · 服务层"]
  Core --> Yjs[("Yjs + IndexedDB<br/>唯一数据源")]
  Yjs --> Pixi["PIXI 8 画布<br/>响应式渲染层"]
```

| 包               | 职责                                                                                      |
| :--------------- | :---------------------------------------------------------------------------------------- |
| `packages/core`  | `@spinth/core` — 框架无关 SDK（PIXI 8 渲染、Yjs 数据引擎、控件三件套、离线 Mermaid 引擎） |
| `packages/react` | `@spinth/react` — 只读 Zustand 状态镜像、命令转发与无障碍 DOM 交互层                      |
| `packages/app`   | `@spinth/app` — Vite + React 19 应用壳、语义主题令牌、画布管理与导入/导出弹窗             |

**三条核心不变量：**

1. **所有写操作只写 Yjs；所有渲染只订阅 Yjs。**
2. **严格分层隔离**：`core` 不依赖任何 UI 框架，`react` 不直接触碰 PIXI/Yjs，`app` 只消费 `react`。
3. **单机离线优先**：启动主路径不依赖服务端、账号或远端同步。

完整工程设计文档见 [`docs/README.md`](./docs/README.md)。

---

## 浏览器支持与部署

- **浏览器支持**：需支持 IndexedDB 与 WebGL 的桌面浏览器；Chromium 为 CI 与视觉基线环境，Firefox 与 Safari 预期可用。
- **静态部署**：任意静态托管均可运行。部署到子路径（如 GitHub Pages）时注入基路径并校验产物：

```bash
SPINTH_BASE=/Spinth/ pnpm build
node scripts/check-pages-build.mjs packages/app/dist /Spinth/
```

---

## 参与贡献与许可

欢迎提 Issue 与 PR！动手前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)（提交前需通过 `pnpm verify`，并带 DCO 签名 `git commit -s`）。

本项目基于 [MIT](./LICENSE) 协议开源，第三方依赖许可见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
