# 16 — 性能专项

## 0. 优先级与现状

```
P0  空间索引 + 视口 culling
P1  pen points 增量写
P1  Model.update 局部校验
P2  observe → toJSON 增量投影
P2  测量缓存池
P3  快照纹理 LOD（已落地）
P3  TextVm.render 全量重建（平移复用已落地）
```

性能基准：1000 控件 + 视口外滚动，拖拽帧间隔相对增量 < 8ms；启动维护链走
`requestIdleCallback`，不阻塞首屏。

## 1. 空间索引 + 视口 culling

- `SpatialIndex`：世界坐标固定格宽 512，`Map<cellKey, Set<widgetId>>`；
  vmEngine add/remove/geometry-change 增量维护。
- 消费点：`getVmByPoint`、`getVmByRect`、RefLine 参照物收集。
- culling：`vpBounds$` 变化 → 索引查可视格集合 → diff 翻转 widget
  `renderable`（不动 `visible`，保留事件语义）。
- 256px margin 防抖；树形图（family 'tree'：MIND_MAP/ORG_CHART）豁免（树增长会使索引过期，整图一个渲染单元）。
- 拖拽预览例外：预览只改 root、不改数据，索引仍是拖拽前旧几何——对预览中的
  id（selector `previewIds`）用实时 `getBounds()` 复核，边缘滚屏推远视口
  不误剔指针下的被拖元素。
- 容器（FRAME，specs/container-frame §7）无特殊处理：普通 widget 按_bounds_
  入索引进 culling；子元素不是容器的子树，越界照常绘制（不裁剪）。
- 单测：格分配/跨界多格/增删一致性/culling diff。

## 2. pen points 增量写

- `PenSchema.points` 存 `Y.Array<[number, number]>`；采样时
  `yPoints.push([x, y])` 增量，update 帧只含新点。
- 落笔 `stopCapturing()` 切分 undo 粒度。
- 旧数据普通数组 → 首读一次性转 Y.Array。
- 单测：增量 push 的 update 帧只含新点；undo 一步回退整笔。

## 3. Model.update 局部校验

- `BaseModel.update(patch)`：只校验变更字段；全量 parse 只保留给 add。
- `schema.pick` 结果按键集缓存（`schemaPickCache`，WeakMap 按 schema 实例隔离，
  签名 = 排序后的键集）：zod 4 的 pick 会克隆 ZodObject、JIT fastpath 按实例惰性
  编译，热路径每次新建实例等于每次重新编译。
- 缓存实例的 shape 是排序键序，parse 输出按 patch 原键序回排——`DataProcessor.update`
  逐键 `yData.set`，新键的 Y.Map 插入序保持可观察语义不变。
- 单测：非法字段仍被拒；合法字段更新后 toJSON 正确；同键集不同顺序命中同一实例；
  不同键集 / schema 不串用；多键 patch 的输出键序 = patch 键序。

## 4. observe → toJSON 增量投影

- `BaseWidgetVm.onModelUpdate` 消费 `Y.YEvent[]`：path/keys 受影响字段集 →
  `setState(pick(toJSON(), fields))`，绕过全量 toJSON。
- rect YArray 变化映射到 `RECT_KEYS`；深嵌套（MIND_NODE 树）先保持全量。
- 桩测试：单字段变更时 partial 只含该字段。

## 5. 测量缓存池

- `TextMeasure` LRU（键 `font|size|text`，上限 2000）；measureDoc 断行试探与
  TextVm 渲染共用。
- jsdom 桩测：同键命中。

## 6. 当前性能债台账

已落地：

- 100ms 写聚合 + 失败指数退避；compaction 前置冲刷。
- 长会话 undo 栈监控：栈深超阈值仅告警；撤销栈随会话增长，会话结束 / 刷新重建
  （historyService）。
- 审计日志以快照为锚点重写，窗口 = 最近一次 compaction 之后。
- 文本拖动出屏重评、平移复用、编辑期节能早退。
- 快照纹理 LOD、测量缓存、空间索引、culling。
- 同图多实例纹理共享（按 assetId 引用计数，一份解码/一份 GPU 纹理/一份
  URL 计数，docs/19 §3）。
- 纹理保活窗口（归零后 5s 内复用不重解码；空闲 8 条/估算显存 32MiB 双上限
  LRU 逐出、pagehide 清空闲，specs/texture-keepalive）。
- 资产 GC 启动成本收口：空库零扫描短路、批量删除（单批 64 行两事务）、
  每篇扫描/每块删除协作让出、单轮软预算 1500ms、mark 中断零删除（docs/19 §5）。
- 富文本内核（TipTap）按需加载：独立 chunk，不进首屏预加载；启动 idle 与
  选区 / 工具切换两处预取，待装载语义见 docs/17 §3.1（specs/lazy-rich-editor）。

有意保留：

- culling 后场景树仍 O(N) 遍历（renderable=false 只省提交）；上万控件才需 PIXI cull 区。
- 树形图（family 'tree'）豁免 culling；折叠隐藏子树不渲染（Vm 保留 visible=false，O(n) 后序统计隐藏数）。
- 选中框/参考线/落点预览每 move 重建 Graphics（圆角矩形级 tessellation，便宜且正确）。
- 事件小对象分配抖动（现代 GC 无感）。
- `getFocused/findNode` O(树)（数百节点大树才显现，届时可挂 id 索引）。
- `worldToClient` 每次调 `getBoundingClientRect`（调用点已节流 34ms）。
- GC 引用集仍是逐文档全量扫描（无落盘引用索引）；软预算保证不卡启动，
  文档极多时靠多轮清完。
- compaction worker 自包含打包 yjs（约 79KB）：Vite worker 是独立 Rollup 图，
  `worker.format: 'es'` 只改变 worker 输出格式，不共享主图 chunk；保持自包含，
  避免跨图 chunk、CSP 与 SW 预缓存耦合。

仍需关注：

- 富文本内核待装载窗口：冷路径下 `begin` 先登记会话、编辑器 attach 延后，
  窗口内键入不缓冲、焦点后到（docs/17 §3.1，specs/lazy-rich-editor）。
- `schema.pick` 缓存的键集基数：每个 schema 的键集子集各缓存一个实例
  （WeakMap 按 schema 隔离）；单键热路径恒定，多键组合多时内存随子集数增长
  （docs/16 §3）。

## 7. 性能基准

- bench：程序化创建 1000 控件（shape/text/pen），拖拽 rAF 帧间隔 + 3 屏外滚动
  culling 翻转计数。
- CI（共享 runner）只守工作量门禁（持续重绘、落点位移、culling）与 250ms 灾难线；
  Δp95 仅注记——同一份代码本地 2.8ms、CI 39–51ms，差异来自邻居负载而非产品回归。
  性能预算（Δp95 < 8ms）由本地/手动基准守。
- headless 软渲染空转 p95 ≈18ms 是环境噪声；load >8 时边缘可能超限 26–28ms。
- 启动维护链走 `requestIdleCallback`，超时兜底 3s；GC 单轮软预算 1500ms、
  每篇扫描/每块删除协作让出。
- 首屏 JS 预算：`dist/index.html` 入口 + modulepreload 的 gzip 和上限
  481,280 B（470 KiB，`scripts/bundle-budget.json`）；默认只允许人工下调。
  4.6 类图 / ER、4.7 BPMN 等功能增量可按需人工上调，但只限功能增量（禁止依赖
  膨胀、重构或纯代码移位）；每次上调须在对应 `specs/` 记录功能项与实测前后值，
  并同步本篇数字。超限 `check-bundle-budget` 失败并打印各 chunk 明细。

## 8. 性能审查机制

- 任何优化必须保留正确性测试和可回退路径。
- 先保证正确性和可观测性，再做缓存。
- 性能数字必须可复跑（bench/探针），不接受“体感变快”。
- 修改数据/渲染热路径时同步更新本篇与 docs/03 §10、docs/07 §9。
