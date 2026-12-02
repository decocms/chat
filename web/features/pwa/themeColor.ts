import { MOBILE_QUERY } from "../../lib/breakpoints";

/** The browser's title bar (and the status bar of the installed app) takes its color from `<meta name="theme-color">`.
 *  web/index.html ships two of them, one per system scheme, and its inline script copies the one of an explicit
 *  theme into both before the first paint. Here the app keeps them equal to the color that the page really draws
 *  at the top: the body's background (`bg-background` on a phone, `bg-sidebar` on a wide screen), in the active
 *  theme. A test keeps the static colors equal to the tokens in web/styles/tailwind.css. */

const SELECTOR = 'meta[name="theme-color"]';

/** A CSS color as `#rrggbb`. The tokens are oklch in the dark theme: a 1x1 canvas converts any color that the
 *  browser can paint. Without a canvas (or with a transparent color), the CSS value is kept as it is. */
export function hexColor(doc: Document, color: string): string {
  try {
    const canvas = doc.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return color;
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
    if (a !== 255) return color;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return color;
  }
}

/** The color of the page's top: the body's computed background. Null before the styles load (transparent). */
export function pageTopColor(doc: Document): string | null {
  const body = doc.body;
  const view = doc.defaultView;
  if (!body || !view) return null;
  const color = view.getComputedStyle(body).backgroundColor;
  if (!color || color === "transparent" || color === "rgba(0, 0, 0, 0)")
    return null;
  return hexColor(doc, color);
}

/** Write one color into every theme-color meta, so the media of the static pair no longer matters. */
export function applyThemeColor(doc: Document, color: string) {
  for (const meta of doc.querySelectorAll<HTMLMetaElement>(SELECTOR))
    if (meta.content !== color) meta.content = color;
}

/** Follow the theme: the setting (`data-theme` on `<html>`, also when another tab changes it), the system scheme
 *  while the setting is "system", and the breakpoint (the top's token changes there). Returns the stop function. */
export function syncThemeColor(doc: Document = document) {
  const view = doc.defaultView;
  if (!view) return () => {};
  const update = () => {
    const color = pageTopColor(doc);
    if (color) applyThemeColor(doc, color);
  };
  update();
  const observer = new view.MutationObserver(update);
  observer.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class"],
  });
  const queries = ["(prefers-color-scheme: dark)", MOBILE_QUERY].map((query) =>
    view.matchMedia?.(query),
  );
  for (const query of queries) query?.addEventListener?.("change", update);
  return () => {
    observer.disconnect();
    for (const query of queries) query?.removeEventListener?.("change", update);
  };
}
