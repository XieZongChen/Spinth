/** 语义图标名清单（docs/05-ui-and-platform/ui-layer.md）——按用途命名、不按 lucide 原名（解耦图标库）。
 *  清单本身是 golden（__tests__/iconRegistry.render.test.tsx 逐字冻结）。 */

/** BPMN 自绘图标（独立文件 bpmnIcons.tsx，避免 svgIcons.tsx 超行数） */
export type BpmnIconName =
  | 'bpmn'
  | 'bpmn-check'
  | 'bpmn-task'
  | 'bpmn-user-task'
  | 'bpmn-service-task'
  | 'bpmn-subprocess'
  | 'bpmn-pool'
  | 'bpmn-pool-lanes';

/** 语义图标名（按用途命名，不按 lucide 原名——解耦图标库） */
export type IconName =
  | 'select' // 选择工具
  | 'hand' // 抓手
  | 'shape' // 矩形
  | 'eraser' // 橡皮（lucide Eraser， eraser 批）
  | 'text' // 文本
  | 'connector' // 连接线
  | 'pen' // 画笔
  | 'sticky' // 便签
  | 'mindmap'
  | 'collapse'
  | 'expand'
  | 'tree'
  | 'orgchart' // 脑图
  | 'frame' // 容器
  | 'sequence' // 时序图
  | 'uml' // 类图 / ER 工具
  | 'sequence-message-sync' // 同步消息（实心箭头）
  | 'sequence-message-async' // 异步消息（开放箭头）
  | 'sequence-message-return' // 返回消息（虚线 + 开放箭头）
  | 'sequence-activation' // 激活条（虚线轴 + 贴轴窄条）
  | 'sequence-divider' // 分隔线（横向虚线，两端自由）
  | 'sequence-actor' // 时序图 actor 头（小人）
  | 'undo'
  | 'redo'
  | 'trash'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-fit'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'bring-front'
  | 'send-back'
  | 'select-all'
  | 'sun'
  | 'moon'
  | 'add' // 加号（MindAddButtons 等创建入口）
  | 'remove' // 减号（MindAddButtons 删除入口）
  // ActionBar v2（schema option.icon 语义名）
  | 'line-straight'
  | 'line-elbow'
  | 'line-curve'
  | 'arrow-none'
  | 'arrow-open'
  | 'arrow-solid'
  | 'arrow-diamond'
  | 'arrow-hollow-triangle'
  | 'arrow-dashed-hollow-triangle'
  | 'arrow-dashed-open'
  | 'arrow-hollow-diamond'
  | 'arrow-hollow-circle'
  | 'arrow-er-one'
  | 'arrow-er-zero-one'
  | 'arrow-er-many'
  | 'arrow-er-zero-many'
  | 'border-solid'
  | 'border-dashed'
  | 'border-none'
  // shapeType 切换（图形类型四态——UI 解锁 ellipse/diamond）
  | 'shape-rect'
  | 'shape-round-rect'
  | 'shape-ellipse'
  | 'shape-diamond'
  | 'symbol'
  | 'symbol-net-server'
  | 'symbol-net-router'
  | 'symbol-net-switch'
  | 'symbol-net-firewall'
  | 'symbol-net-cloud'
  | 'symbol-net-load-balancer'
  | 'symbol-net-internet'
  | 'symbol-net-user'
  | 'symbol-net-database'
  | 'symbol-net-storage'
  | 'symbol-data-queue'
  | 'symbol-doc-file'
  | 'symbol-doc-folder'
  // BPMN 事件/网关（docs/04-widgets-and-diagrams/bpmn.md，4.7 批次 1）——与网络符号分池
  | 'symbol-bpmn-start-event'
  | 'symbol-bpmn-intermediate-event'
  | 'symbol-bpmn-end-event'
  | 'symbol-bpmn-gateway-exclusive'
  | 'symbol-bpmn-gateway-parallel'
  | 'symbol-bpmn-gateway-inclusive'
  | 'shape-triangle-up' // 12 型扩展（docs/04-widgets-and-diagrams/widget-system.md）
  | 'shape-triangle-down'
  | 'shape-parallelogram-right'
  | 'shape-parallelogram-left'
  | 'shape-eng-database'
  | 'shape-eng-queue'
  | 'shape-eng-file'
  | 'shape-eng-folder'
  | 'shape-stadium'
  | 'shape-document'
  | 'shape-hexagon'
  | 'shape-predefined-process'
  | 'shape-trapezoid-up'
  | 'shape-trapezoid-down'
  | 'shape-delay'
  | 'shape-off-page'
  | 'line-width-1'
  | 'line-width-2'
  | 'line-width-4'
  | 'line-width-8'
  | 'pen-width-2'
  | 'pen-width-4'
  | 'pen-width-8'
  | 'pen-width-12'
  | 'image-down'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  // 橡皮大小五档（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节，——lucide 无档位序列，自绘圆点梯度）
  | 'eraser-size-4'
  | 'eraser-size-8'
  | 'eraser-size-16'
  | 'eraser-size-24'
  | 'eraser-size-40'
  // 多选几何命令八键（docs/03-render-and-interaction/selection-and-transform.md）——obj- 前缀区别于文字对齐三态
  | 'obj-align-left'
  | 'obj-align-hcenter'
  | 'obj-align-right'
  | 'obj-align-top'
  | 'obj-align-vcenter'
  | 'obj-align-bottom'
  | 'obj-dist-h'
  | 'obj-dist-v'
  // 编组/解组（docs/03-render-and-interaction/selection-and-transform.md，——lucide Group/Ungroup）
  | 'group'
  | 'ungroup'
  | 'link'
  // 项目菜单（docs/02-data-and-storage/project-file.md——lucide Download/Upload/MoreHorizontal）
  | 'download'
  | 'upload'
  | 'more'
  | 'chevron-down'
  | 'chevron-right'
  | 'library'
  | 'search'
  | 'help'
  | 'grid'
  | 'close'
  | BpmnIconName;

/** lucide 直映的名字子集（icons/lucideIcons.tsx 的键集） */
export type LucideIconName =
  | 'select'
  | 'hand'
  | 'shape'
  | 'text'
  | 'connector'
  | 'pen'
  | 'eraser'
  | 'sticky'
  | 'mindmap'
  | 'collapse'
  | 'expand'
  | 'tree'
  | 'frame'
  | 'sequence-actor'
  | 'orgchart'
  | 'undo'
  | 'redo'
  | 'trash'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-fit'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'bring-front'
  | 'send-back'
  | 'select-all'
  | 'sun'
  | 'moon'
  | 'add'
  | 'remove'
  | 'chevron-down'
  | 'chevron-right'
  | 'library'
  | 'search'
  | 'help'
  | 'grid'
  | 'close'
  | 'shape-rect'
  | 'shape-round-rect'
  | 'shape-ellipse'
  | 'shape-diamond'
  | 'shape-triangle-up'
  | 'shape-eng-database'
  | 'shape-eng-file'
  | 'shape-eng-folder'
  | 'shape-hexagon'
  | 'image-down'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'obj-align-left'
  | 'obj-align-hcenter'
  | 'obj-align-right'
  | 'obj-align-top'
  | 'obj-align-vcenter'
  | 'obj-align-bottom'
  | 'obj-dist-h'
  | 'obj-dist-v'
  | 'group'
  | 'link'
  | 'download'
  | 'upload'
  | 'more'
  | 'ungroup';

/** 自绘 SVG 的名字子集（icons/svgIcons.tsx 的键集） */
export type SvgIconName =
  | 'sequence'
  | 'uml'
  | 'sequence-message-sync'
  | 'sequence-message-async'
  | 'sequence-message-return'
  | 'sequence-activation'
  | 'sequence-divider'
  | 'line-straight'
  | 'line-elbow'
  | 'line-curve'
  | 'arrow-none'
  | 'arrow-open'
  | 'arrow-solid'
  | 'arrow-diamond'
  | 'arrow-hollow-triangle'
  | 'arrow-dashed-hollow-triangle'
  | 'arrow-dashed-open'
  | 'arrow-hollow-diamond'
  | 'arrow-hollow-circle'
  | 'arrow-er-one'
  | 'arrow-er-zero-one'
  | 'arrow-er-many'
  | 'arrow-er-zero-many'
  | 'border-solid'
  | 'border-dashed'
  | 'shape-triangle-down'
  | 'shape-parallelogram-right'
  | 'shape-parallelogram-left'
  | 'shape-eng-queue'
  | 'shape-stadium'
  | 'symbol'
  | 'symbol-net-server'
  | 'symbol-net-router'
  | 'symbol-net-switch'
  | 'symbol-net-firewall'
  | 'symbol-net-cloud'
  | 'symbol-net-load-balancer'
  | 'symbol-net-internet'
  | 'symbol-net-user'
  | 'symbol-net-database'
  | 'symbol-net-storage'
  | 'symbol-data-queue'
  | 'symbol-doc-file'
  | 'symbol-doc-folder'
  | 'symbol-bpmn-start-event'
  | 'symbol-bpmn-intermediate-event'
  | 'symbol-bpmn-end-event'
  | 'symbol-bpmn-gateway-exclusive'
  | 'symbol-bpmn-gateway-parallel'
  | 'symbol-bpmn-gateway-inclusive'
  | 'shape-document'
  | 'shape-predefined-process'
  | 'shape-trapezoid-up'
  | 'shape-trapezoid-down'
  | 'shape-delay'
  | 'shape-off-page'
  | 'line-width-1'
  | 'line-width-2'
  | 'line-width-4'
  | 'line-width-8'
  | 'pen-width-2'
  | 'pen-width-4'
  | 'pen-width-8'
  | 'pen-width-12'
  | 'border-none'
  | 'eraser-size-4'
  | 'eraser-size-8'
  | 'eraser-size-16'
  | 'eraser-size-24'
  | 'eraser-size-40';

/** 两张表必须恰好划分 IconName：谁漏了名字、谁多出名字，下面这行赋值就报错——
 *  合并后的注册表（Icon.tsx）因此能被推断成完备的 Record<IconName, …>。
 *  （必须是值级断言：只声明 Exclude<…> 类型不会报错——非空元组也是合法类型） */
type _LucideNotInNames = Exclude<LucideIconName, IconName>;
type _SvgNotInNames = Exclude<SvgIconName, IconName>;
type _BpmnNotInNames = Exclude<BpmnIconName, IconName>;
type _NamesUncovered = Exclude<IconName, LucideIconName | SvgIconName | BpmnIconName>;
const _partitionIsExact: [
  _LucideNotInNames,
  _SvgNotInNames,
  _BpmnNotInNames,
  _NamesUncovered,
] extends [never, never, never, never]
  ? true
  : never = true;
void _partitionIsExact;
