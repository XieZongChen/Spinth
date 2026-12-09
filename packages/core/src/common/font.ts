export const FONT_FAMILY_KEYS = ['sans', 'mono', 'hand'] as const;
export type FontFamilyKey = (typeof FONT_FAMILY_KEYS)[number];

/** 画布默认无衬线字体（与 app/src/index.css --font-ui 同源） */
export const CANVAS_FONT_SANS =
  "'Nunito Variable', 'Nunito', -apple-system, 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', sans-serif";
export const CANVAS_FONT_MONO =
  "ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, Consolas, monospace";
export const CANVAS_FONT_HAND =
  "'Chalkboard SE', 'Bradley Hand', 'Comic Sans MS', 'Kaiti SC', 'STKaiti', cursive";

export function resolveFontFamily(key?: FontFamilyKey): string {
  if (key === 'mono') return CANVAS_FONT_MONO;
  if (key === 'hand') return CANVAS_FONT_HAND;
  return CANVAS_FONT_SANS;
}
