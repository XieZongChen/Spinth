/**
 * WCAG 2.2 对比度纯函数（不引第三方库）。
 *
 * 解析两种来源的颜色串：
 * - CSS 自定义属性经 `getPropertyValue` 返回原样 token（#rgb / #rrggbb / rgba）；
 * - 元素 `color` / `backgroundColor` 计算值返回 `rgb(...)` / `rgba(...)`。
 * 默认断言面走严格 `parseColor`（alpha≠1 直接红测）；玻璃面显式提供真实底色，
 * 经 `parseColorAlpha` + `compositeOver` 做 source-over 后再算对比度，不猜色、
 * 不静默放过半透明。
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Rgba extends Rgb {
  a: number;
}

/** 解析任意 CSS 颜色（含 alpha）；strict 断言面用 parseColor 拒绝半透明 */
export function parseColorAlpha(input: string): Rgba {
  const s = input.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    const expand = (v: string): number => parseInt(v.length === 1 ? v + v : v, 16);
    if (/^[0-9a-f]{3,4}$/i.test(hex)) {
      return {
        r: expand(hex[0]!),
        g: expand(hex[1]!),
        b: expand(hex[2]!),
        a: hex.length === 4 ? expand(hex[3]!) / 255 : 1,
      };
    }
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
    throw new Error(`不支持的 hex 颜色：${input}`);
  }
  // 兼容 legacy rgba(r, g, b, a) 与 CSS Color 4 rgb(r g b / a)
  const c = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/);
  if (c) {
    return {
      r: Number(c[1]),
      g: Number(c[2]),
      b: Number(c[3]),
      a: c[4] === undefined ? 1 : Number(c[4]),
    };
  }
  throw new Error(`不支持的颜色格式：${input}`);
}

/** 严格不透明解析（断言面默认路径；遇到 alpha 直接红测） */
export function parseColor(input: string): Rgb {
  const c = parseColorAlpha(input);
  if (c.a !== 1) throw new Error(`不支持 alpha 颜色（断言面必须不透明）：${input}`);
  return { r: c.r, g: c.g, b: c.b };
}

/** 标准 source-over：fg 叠在 bg 上（bg 视为不透明） */
export function compositeOver(fg: Rgba, bg: Rgb): Rgb {
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
  };
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** 对比度比值（1~21，两位小数）。向下取整：4.496 不能被进位成 4.50 越过阈值 */
export function contrastRatioRgb(fg: Rgb, bg: Rgb): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.floor(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function contrastRatio(fg: string, bg: string): number {
  return contrastRatioRgb(parseColor(fg), parseColor(bg));
}

/** 半透明玻璃面合成到显式真实底色后的对比度（不降低前景色严格性） */
export function contrastRatioOnBackdrop(fg: string, surface: string, backdrop: string): number {
  return contrastRatioRgb(
    parseColor(fg),
    compositeOver(parseColorAlpha(surface), parseColor(backdrop)),
  );
}
