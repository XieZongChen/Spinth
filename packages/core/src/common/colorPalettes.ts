/** 全仓库画布色板的中文语义名（UI tooltip/aria 单源；无映射的自定义色回落 hex 本身） */
export const COLOR_LABELS: Record<string, string> = {
  '#fff3b0': '奶油黄',
  '#ffe4c4': '蜜桃橙',
  '#f9d3e0': '樱花粉',
  '#e9d5ff': '薰衣草紫',
  '#c9e3f7': '晴空蓝',
  '#c8ecd0': '薄荷绿',
  '#ccfbf1': '浅青绿',
  '#f1f5f9': '暖云灰',
  '#e8f0fb': '云蓝',
  '#d1fae5': '薄荷绿',
  '#fde8e8': '樱花粉',
  '#fef3c7': '奶油黄',
  '#ede9fe': '薰衣草紫',
  '#ffedd5': '柔杏橙',
  '#cffafe': '晴青蓝',
  '#ffffff': '纯白',
  '#000000': '纯黑',
  '#f9fafb': '雾白',
  '#4b5563': '石板灰',
  '#64748b': '云岩灰',
  '#1f2937': '炭黑',
  '#2563eb': '钴蓝',
  '#dc2626': '朱红',
  '#059669': '翠绿',
  '#d97706': '琥珀橙',
  '#f59e0b': '琥珀橙',
  '#1e293b': '墨蓝',
  '#10b981': '翡翠绿',
  '#f43f5e': '玫瑰红',
  '#3b82f6': '天青蓝',
  '#8b5cf6': '紫罗兰',
  '#06b6d4': '青碧',
};

export function colorLabel(hex: string): string {
  return COLOR_LABELS[hex.toLowerCase()] ?? hex;
}
