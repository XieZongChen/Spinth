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

/** 字号档位表（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节）：工具坞二级菜单与 ActionBar 字号 popover 共用 */
export const TEXT_FONT_SIZE_STEPS = [12, 14, 15, 16, 20, 24, 32] as const;

export const FONT_SIZE_OPTIONS = TEXT_FONT_SIZE_STEPS.map((n) => ({
  id: String(n),
  label: `${n} 号`,
  text: String(n),
}));
