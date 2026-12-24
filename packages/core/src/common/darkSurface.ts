import { currentTextTheme } from './theme';

/**
 * 浅色语义色 → 深色暗面材质投影单源（docs/04-widgets-and-diagrams/flowchart.md）：
 * 纯渲染层投影，不修改 Yjs 文档内的实例 hex（切回浅色 100% 还原，项目文件零变更）。
 * 仅映射内置浅色语义色板与柔和浅边框；用户自定义非内置色原样保留。
 */

export interface IDarkSurfacePair {
  readonly fill: string;
  readonly border: string;
}

const DARK_SURFACES: Readonly<Record<string, IDarkSurfacePair>> = {
  // 云蓝 / 浅蓝
  '#e8f0fb': { fill: '#1e2a3d', border: '#3b82f6' },
  '#eff6ff': { fill: '#1e2a3d', border: '#3b82f6' },
  // 靛蓝
  '#eef2ff': { fill: '#232542', border: '#818cf8' },
  // 薄荷绿 / 浅绿
  '#d1fae5': { fill: '#163028', border: '#34d399' },
  '#ecfdf5': { fill: '#163028', border: '#34d399' },
  // 樱花粉 / 浅红
  '#fde8e8': { fill: '#351f24', border: '#f87171' },
  '#fef2f2': { fill: '#351f24', border: '#f87171' },
  '#fee2e2': { fill: '#351f24', border: '#f87171' },
  // 奶油黄 / 琥珀
  '#fef3c7': { fill: '#332919', border: '#fbbf24' },
  '#fffbeb': { fill: '#332919', border: '#fbbf24' },
  // 薰衣草紫
  '#ede9fe': { fill: '#29223d', border: '#a78bfa' },
  '#f5f3ff': { fill: '#29223d', border: '#a78bfa' },
  // 柔杏橙
  '#ffedd5': { fill: '#34251a', border: '#fb923c' },
  // 晴青蓝
  '#cffafe': { fill: '#162f36', border: '#22d3ee' },
  // 中性白 / 浅云灰（与 app tokens --spinth-surface 同源）
  '#ffffff': { fill: '#26262f', border: '#475569' },
  '#f1f5f9': { fill: '#26262f', border: '#475569' },
  '#f8fafc': { fill: '#26262f', border: '#475569' },
};

/** 浅色柔和语义边框与深墨描边 → 深色下通透清晰对应描边 */
const DARK_BORDERS: Readonly<Record<string, string>> = {
  '#93c5fd': '#60a5fa',
  '#a5b4fc': '#818cf8',
  '#6ee7b7': '#34d399',
  '#fca5a5': '#f87171',
  '#fcd34d': '#fbbf24',
  '#c4b5fd': '#a78bfa',
  '#fdba74': '#fb923c',
  '#67e8f9': '#22d3ee',
  '#cbd5e1': '#475569',
  // 深墨色描边/画笔（如 BPMN 任务框 #1f2937、默认画笔 #1f2937 / #4b5563）在暗底上翻亮
  '#1f2937': '#cbd5e1',
  '#111827': '#e2e8f0',
  '#333333': '#cbd5e1',
  '#4b5563': '#94a3b8',
};

/** 查暗色材质对（浅色模式或非内置色返回 null） */
export function darkSurfaceOf(hex: string): IDarkSurfacePair | null {
  if (currentTextTheme() !== 'dark') return null;
  return DARK_SURFACES[hex.trim().toLowerCase()] ?? null;
}

/** 有效填充色（浅色模式原样返回；深色模式对内置浅色投影为同色相暗面） */
export function resolveThemeFill(hex: string): string {
  return darkSurfaceOf(hex)?.fill ?? hex;
}

/** 有效显式边框色（深色模式对内置柔和浅边框提亮适配，其余显式边框原样保留） */
export function resolveThemeBorder(hex: string): string {
  if (currentTextTheme() !== 'dark') return hex;
  return DARK_BORDERS[hex.trim().toLowerCase()] ?? hex;
}
