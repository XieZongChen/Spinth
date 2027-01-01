# 本地图片资产、纹理共享与保活架构

## 1. 定位与存储模型

图片不以 base64 内联写入 Yjs，文档仅保存内容寻址短引用：

```text
src = "spinth-asset:<sha256>"
```

- **独立资产库**：IndexedDB 数据库 `spinth-assets`、对象仓库 `assets`，键为图片二进制内容的 64 位小写 SHA-256，值为 `{ buf: ArrayBuffer, mime, size, t }`。
- **内容寻址去重**：写入时单次读取 `arrayBuffer()` 同时完成摘要与存行；同哈希已存在时直接复用引用，同图多次粘贴只存一份，文档体积保持在字节级。
- **兼容来源**：`IMAGE.src` 同时支持 `spinth-asset:<sha256>`、`data:`（旧文档或入库失败回退）与 `http(s):`（外链保留）。
- **与 `SYMBOL` 的边界**：矢量符号图标为构建期内联常量，不进入资产库，项目导出零资产条目。

## 2. 分层加载与所有权架构

图片加载与纹理生命周期按四层解耦，严格分离「渲染视图」「加载会话」「GPU 纹理租约」「磁盘存储」所有权：

```text
ImageVm（widgets/image/imageVm.ts：PIXI sprite / 占位视觉 / 几何）
  └─ ImageLoader（widgets/image/imageLoader.ts：token 会话 / 当前租约 / 重试计时）
       └─ ImageTextureService（platform/asset/imageTextureService.ts：按 assetId 引用计数 / 空闲保活池 / in-flight 去重）
            ├─ IImageCodec（Image.decode + Texture.from）
            └─ AssetStoreService（platform/asset/assetStoreService.ts：IndexedDB 读写 + objectURL 引用计数）
```

`ImageVm` 经 `IWidgetVmContext.imageTextures` 在构造期显式注入纹理端口（`WIDGET_RUNTIME.IMAGE.createVm`），不自行创建纹理服务；端口未注入时保持占位。

核心不变量：

1. **会话 token 隔离竞态**：每次 `src` 变更递增 token 生成独立加载会话。迟到或过期会话（token 失配 / VM 已销毁 / `src` 已切走）完成时，**只释放自己拿到的局部租约**，绝不覆盖新图或误释放当前会话租约。
2. **防闪烁切换**：`src` 切换加载期间保留旧 sprite 显示；新图解码就绪后先替换 sprite 再释放旧租约；加载失败时立即销毁旧 sprite 切到错误占位，杜绝「新 src 显示旧图」。
3. **单一纹理所有权**：`ImageVm.destroySprite()` 只销毁 `Sprite`，绝不销毁纹理；纹理销毁由 `ImageTextureService` 统一掌控。组合根销毁顺序恒为 `vmEngine → imageTextures → assetStore`（`LifetimeScope` LIFO）；`AssetStoreService.dispose()` 转调 `close()`，释放全部 objectURL 并关闭 IndexedDB 连接。
4. **绕过 PIXI URL 推断**：不使用 PIXI `Assets` 自动加载器（无扩展名 blob URL 无法推断 parser），统一经 `Image.decode()` + `Texture.from()` 解码建纹。

## 3. 纹理共享与空闲保活池

### 3.1 引用计数与共享范围

- **`spinth-asset:` 条目**：按 `assetId` 共享纹理与并发 in-flight Promise——画布上 N 个同图实例仅产生 1 次解码、1 份 GPU 纹理与 1 份 `objectURL` 引用计数。
- **`data:` / `http(s):` 条目**：不共享、不保活（data URL 过长不宜作键，外链内容可变），每次独立建纹、租约释放即销毁。

### 3.2 有界空闲保活状态机（`ImageKeepAlivePool`）

为消除「删图后立即撤销」或「快速切换 src」导致的重解码与占位闪烁，资产纹理租约归零后不立即销毁，而是进入有界空闲保活池：

```text
                  acquire（命中）
      ┌──────────────────────────────────┐
      ▼                                  │
 [live refs>0] ── release 归零 ──► [idle refs=0] ── 窗口到期 / 预算逐出 ──► [destroyed]
      ▲                                  │          / pagehide / dispose
      └────────── acquire（wake） ───────┘
```

关键设计约束：

- **默认预算常量**（构造可配，不暴露为公共 API 配置）：空闲窗口 `5_000ms`、空闲条目上限 `8` 条、空闲纹理估算显存上限 `32 MiB`。单条估算显存即超 `32 MiB` 的超大原图不保活，释放即销毁。
- **LRU 逐出**：超条目数或显存预算时，按进入空闲先后逐出最久未用条目并立即销毁。
- **保活期继续持有 URL 租约**：一条缓存记录从建纹到销毁恰好持有一份 `objectURL` 租约，进入保活窗口不提前归还。这保证命中 `wake` 为纯同步路径、单一释放点，且资产 GC 视保活纹理为在租资源，避免窗口内误删资产导致撤销后退化为 `missing`。
- **页面生命周期**：`pagehide` 触发 `dropIdle()` 立即清空全部空闲条目与定时器（不触碰在租条目，避免破坏 bfcache 恢复后的画布画面）；不监听 `visibilitychange`，后台短切回仍保留撤销复用。`dispose()` 无条件清空全部条目与定时器。

## 4. 失败分类、占位视觉与重试交互

图片占位框按四态区分视觉（错误色采用固定语义色，不随主题反转）：

- `empty` / `loading`：灰框单对角线；
- `failed`：红框叉号；
- `missing`：琥珀框叉号。

| 失败来源                                     | 分类      | 自动重试                  | 说明                         |
| -------------------------------------------- | --------- | ------------------------- | ---------------------------- |
| 资产库无对应行 / 无解析器                    | `missing` | 否                        | 等待手动重试或项目导入恢复   |
| `http(s):` 外链 `decode()` 失败              | `decode`  | 是（600ms / 1800ms 两次） | `src` 变更或销毁立即取消计时 |
| `data:` / `blob:` / 本地资产 `decode()` 失败 | `decode`  | 否                        | 本地字节确定，自动重试无意义 |
| 建纹或存储层异常                             | `decode`  | 否                        | 防止异常循环放大             |

交互与回退设计：

- **双击手动重试**：在 `cursor` 模式下双击画布上的 `failed` / `missing` 图片可重置重试计数并重新触发加载（不限次数；只读标签页同样允许，纯本地渲染不写文档）。
- **入库失败回退**：当配额耗尽、隐私模式禁用 IndexedDB 或非安全上下文导致资产写入失败时，自动回退为 `data:` URL 创建图片，保证用户粘贴操作可用。
- **外链边界**：跨源图片直通网络，加载失败时沿用同一错误占位与双击重试机制。

## 5. 孤儿资产 GC 与存量迁移

启动后在浏览器空闲期（`requestIdleCallback`，超时兜底 3s）调度一次维护链（存量 data URL 迁移 + 孤儿资产 mark-sweep），遵循六条安全不变量：

1. **单写者门禁**：仅可写标签页运行（app 壳 + 组合根双重校验），且以 Web Locks（`spinth-asset-gc`）覆盖整轮串行化，锁被占用时直接跳过（无 Web Locks 环境降级直跑）。
2. **撤销栈保护**：当前文档 `canUndo` 非空时整轮跳过，防止回收尚可撤销恢复的图片。
3. **时间基线保护**：仅回收写入时间早于当前会话启动基线的行，保护本会话刚写入的资产。
4. **在租保护**：`objectURL` 引用计数 `> 0`（含在屏渲染与保活窗口内）的资产跳过删除。
5. **删前重采**：最终删除前重新采集当前内存文档引用，并与磁盘所有文档引用求并集。
6. **中断安全**：mark 阶段若因时间预算（单轮软预算 `1500ms`）或页面卸载中断，**执行零删除**；sweep 阶段按每批 64 行批量读写，允许部分完成并在下轮继续。

性能控制：空资产库直接短路零扫描；mark 每扫描一篇文档、sweep 每删除一批、存量迁移每处理 8 张均主动协作让出主线程（`scheduler.yield` / `setTimeout(0)`），不卡顿首屏与交互。

## 6. 与项目文件的协作

项目导出打包当前文档实际引用的 `spinth-asset:` 原始字节并在导出前重算 SHA-256 校验；导入时经 `AssetStoreService.put()` 内容寻址写回并自动去重，文档始终保持短引用（详见 [project-file.md](project-file.md)）。
