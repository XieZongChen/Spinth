# 项目文件格式与导出/导入设计（`.spinth.zip`）

## 1. 功能定位与边界

项目文件是单机优先架构下的数据备份与迁移载体：

- **导出（纯读）**：将当前画布导出为单个离线便携文件 `.spinth.zip`，包含 Yjs 文档全量快照、当前文档引用的本地图片资产及清单，不写入 Yjs、不产生 undo 条目。
- **导入（原子新建）**：完整校验压缩包与全部哈希后，恢复资产与文档并打开为一个**新的本地画布（新 `docId`）**；校验失败绝不修改当前画布、不覆盖已有文档。
- **按需加载**：ZIP 依赖 `fflate` 通过动态 `import('fflate')` 懒加载，不进入首屏同步 chunk。

**明确非目标**：多文档工作区打包、覆盖或合并当前文档、导出 undo 历史/视口/选区/主题、ZIP 加密、拖放文件到画布直接导入（列后续可选能力）、超过安全限额的超大文件流式导入。

## 2. 文件格式规范（v1）

### 2.1 归档目录结构

```text
spinth-<safeDocId>-<YYYYMMDD-HHmmss>.spinth.zip
├── manifest.json       # UTF-8 JSON（deflate level 6）
├── document.yjs        # Y.encodeStateAsUpdate(yDoc) 原始二进制（deflate level 6）
└── assets/
    └── <sha256>        # 图片原始字节，文件名 = 小写 64 位 SHA-256（store level 0）
```

- 导出文件名对 `docId` 安全化（仅保留 `[A-Za-z0-9_-]`，最长 32 字符），`manifest.json` 保留原始 `sourceDocId`。
- 导出顺序固定为 `manifest.json` → `document.yjs` → `assets/` 按 id 升序；导入不依赖条目顺序。

### 2.2 `manifest.json` 契约

```json
{
  "format": "spinth-project",
  "version": 1,
  "createdAt": "2026-10-21T08:00:00.000Z",
  "generator": { "name": "spinth", "version": "1.0.0" },
  "sourceDocId": "a1b2c3d4",
  "document": {
    "kind": "yjs-update",
    "path": "document.yjs",
    "bytes": 1234,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
  },
  "assets": [
    {
      "id": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "path": "assets/9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "mime": "image/png",
      "size": 5678
    }
  ]
}
```

字段与兼容规则：

- `format` 必须为 `'spinth-project'`，`version` 必须为整数 `1`；导入遇 `version > 1` 明确拒绝（`PROJECT_VERSION_UNSUPPORTED`），绝不尽力解析。
- `document` 与每项 `assets[]` 均须通过字节数、小写 64 位 SHA-256 及路径（`assets/<id>`）交叉校验；`assets[].mime` 仅允许 `image/*`（导出时缺失回退 `image/png`）；`id` 与 `path` 不得重复。
- 未知 manifest 字段自动忽略；未知 ZIP 条目忽略并记 `UNKNOWN_ARCHIVE_ENTRIES_IGNORED` warning（计入条目与压缩包上限，但不解压）。
- `SYMBOL` 图标为构建期内联矢量，项目文件零资产条目；`data:` 与 `http(s):` 图片保留在 Yjs 内不打包、不联网下载，导出/导入均返回对应 warning。

## 3. 架构分层与核心流程

服务位于 `packages/core/src/platform/projectFile/`（类型契约在 `packages/core/src/types/projectFile.ts`），分为误差/限额、清单校验、ZIP 封装、资产引用采集、导出编排、导入编排与门面服务七个单职责模块，经 `BoardPublicApi` 暴露 `exportProject()` / `importProject()`。

### 3.1 导出流程

前置：`docState === 'synced'` 且未 dispose。

1. 同步调用 `Y.encodeStateAsUpdate(yDoc)` 冻结一致性快照（其后继续编辑不影响导出）。
2. 扫描 `yWidgets` 收集全部被引用的 `spinth-asset:<sha256>`（去重排序），同时统计 `http(s):` / `data:` 数量生成 warning；空画布允许导出并附 `EMPTY_PROJECT` warning。
3. 逐一从 `AssetStoreService` 读取原始字节，重算 SHA-256 并校验 MIME 与单资产/总量限额（防止产出导入侧拒收的损坏包）。
4. 构建 `manifest.json`，动态加载 `fflate` 打包并校验最终 ZIP 大小，返回 `{ blob, fileName, manifest, stats, warnings }` 由应用壳触发 `<a download>` 下载。

### 3.2 导入流程（全校验先于落盘）

**核心不变量**：所有校验通过之前，不写资产、不建文档库、不触碰当前 `Y.Doc`。

1. 校验压缩包总大小并解包：严格路径安全检查（拒绝 `..`、反斜杠、NUL、绝对路径、盘符）、按**解压后大小**防 zip bomb、拒绝已知条目重复。
2. 优先检查 `format` 与 `version`，再经 `ProjectManifestSchema` 校验清单及全部文件字节数/SHA-256。
3. 在临时 `Y.Doc` 上执行 `Y.applyUpdate(documentBytes)`，验证顶层 `widgets` 合法性（具体控件建模复用 DataEngine 未知类型隔离机制，不耦合控件注册表）。
4. 采集临时文档引用的全部 `spinth-asset:` id，确保均存在于 manifest（缺失报 `PROJECT_ASSET_MISSING`）；manifest 中未被文档引用的资产跳过写入并记 `UNREFERENCED_ASSETS_IGNORED`。
5. 通过 `crypto.randomUUID()` 生成 8 位新 `docId`（碰撞最多重试 5 次），先经 `assetStore.put()` 内容寻址写入被引用资产，再通过 `createDocFromSnapshot(newDocId, documentBytes)` 单事务原子写入新库 `spinth-doc:<newDocId>` 的 `updates` 与 `allupdates`（失败时 best-effort 删除半成品新库）。
6. 导航前 best-effort 调用 `flushLocalWrites()` 冲刷当前画布写缓冲（失败仅记 `CURRENT_DOC_FLUSH_FAILED` warning，不阻断导入结果）。

## 4. 安全限额与错误模型

| 限额项                             | 默认上限               |
| ---------------------------------- | ---------------------- |
| 压缩包文件                         | 160 MiB                |
| `manifest.json`                    | 1 MiB                  |
| `document.yjs`                     | 64 MiB                 |
| 单个资产 / 资产总字节 / 资产条目数 | 25 MiB / 128 MiB / 256 |
| ZIP 总解压字节 / 条目总数          | 200 MiB / 512          |

- 完整性校验强制依赖 `crypto.subtle`（SHA-256），不可用时直接失败（`PROJECT_CRYPTO_UNAVAILABLE`），不做无校验导入。
- `ProjectFileError` 通过稳定枚举 `code`（`PROJECT_NOT_READY`、`PROJECT_ARCHIVE_INVALID`、`PROJECT_ARCHIVE_LIMIT`、`PROJECT_MANIFEST_INVALID`、`PROJECT_VERSION_UNSUPPORTED`、`PROJECT_DOCUMENT_INVALID`、`PROJECT_ASSET_MISSING`、`PROJECT_ASSET_INVALID`、`PROJECT_STORAGE_WRITE_FAILED` 等）向上报告，应用壳按 `code` 映射中文用户提示，不解析 error message，不展示堆栈。

## 5. UI 入口与交互设计

- **统一入口**：左上悬浮岛主菜单（`ProjectMenu.tsx` + 懒加载 `ProjectMenuPanel.tsx`），提供「导出项目（`.spinth.zip`）」与「导入项目…」（同菜单亦聚合 PNG 导出与 Mermaid 导入/导出）；存储面板的备份按钮共用同一受控菜单。
- **状态与反馈**：
  - `docState !== 'synced'` 或初始化失败时按钮禁用；执行期间展示忙碌态（`aria-busy="true"`）。
  - 导出无 warning 自动关菜单，有 warning 保持菜单展示提示；导入无 warning 直接导航至 `/?doc=<newDocId>`，有 warning 先展示并由用户确认后跳转；失败在菜单内通过 `role="alert"` 展示错误并允许重试，不使用浏览器原生 `alert/confirm`。
- **只读与快捷键**：多标签只读态下允许导出、禁止导入（见 [multi-tab-and-readonly.md](multi-tab-and-readonly.md)）；菜单 fixed 右对齐定位并夹取在视口内；菜单打 `data-spinth-ui-modal` 标记使打开期间静默画布快捷键。
