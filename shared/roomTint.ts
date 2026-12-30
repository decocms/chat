import { TINTS } from "./schemas";

type Tint = (typeof TINTS)[number];

/** The OKLCH hue of each room color (web/styles/tailwind.css, `--vb-room-tint-*`). */
const TINT_HUES: Record<Tint, number> = {
  blue: 248,
  green: 155,
  yellow: 95,
  orange: 50,
  pink: 350,
  purple: 300,
};

const linear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/** An sRGB color's OKLCH chroma and hue (degrees). */
export function oklchOf(
  r: number,
  g: number,
  b: number,
): { chroma: number; hue: number } {
  const lr = linear(r),
    lg = linear(g),
    lb = linear(b);
  const l = Math.cbrt(
      0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
    ),
    m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb),
    s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    chroma: Math.hypot(a, bb),
    hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Below this chroma a pixel is grey: it says nothing about the color. */
const GREY = 0.04;

/** The room color nearest to a picture's main color (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"): each
 *  pixel votes for the color with the nearest hue, weighted by its chroma, so a saturated part wins over a pale one.
 *  `rgba` is the picture's pixels, 4 bytes each (ImageData.data). Null: the picture is grey or transparent. */
export function nearestTint(rgba: ArrayLike<number>): Tint | null {
  const score = new Map<Tint, number>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < 128) continue;
    const { chroma, hue } = oklchOf(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    if (chroma < GREY) continue;
    let best: Tint = "blue",
      bestDistance = Infinity;
    for (const tint of TINTS) {
      const d = hueDistance(hue, TINT_HUES[tint]);
      if (d < bestDistance) {
        bestDistance = d;
        best = tint;
      }
    }
    score.set(best, (score.get(best) ?? 0) + chroma);
  }
  let top: Tint | null = null,
    topScore = 0;
  for (const [tint, value] of score)
    if (value > topScore) {
      top = tint;
      topScore = value;
    }
  return top;
}

/** The same vote over a few flat colors ("#rrggbb"), each with a weight: a marble's parts. */
export function nearestTintOfColors(
  colors: { hex: string; weight: number }[],
): Tint | null {
  const rgba: number[] = [];
  for (const { hex, weight } of colors) {
    const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
    if (Number.isNaN(n)) continue;
    for (let k = 0; k < weight; k++)
      rgba.push((n >> 16) & 255, (n >> 8) & 255, n & 255, 255);
  }
  return nearestTint(rgba);
}
