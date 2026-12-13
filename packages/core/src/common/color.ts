/** 颜色工具：shape 边框色 = 填充色 HSL 亮度 -25%（既有设计同款视觉规则） */

export function darkenHex(hex: string, amount = 0.25): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const f = (c: number): number => Math.max(0, Math.round(c * (1 - amount)));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** 合法 6 位 hex（ActionBar 色板/坏项目文件边界） */
export function isHex6(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX6.test(value);
}

/** 合法 6 位 hex 才采用，否则回落 fallback */
export function safeHex6(value: string | null | undefined, fallback: string): string {
  return isHex6(value) ? value : fallback;
}

export function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/** 数字色 → '#rrggbb'（displaySwatch 等展示位用；渲染管线仍走数字色单源） */
export function numToHex(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
}
