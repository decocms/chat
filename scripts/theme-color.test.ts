import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import {
  applyThemeColor,
  syncThemeColor,
} from "../web/features/pwa/themeColor";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const shell = read("web/index.html");
const css = read("web/styles/tailwind.css");

/** An achromatic `oklch(L% 0 0)` as `#rrggbb` (the dark tokens are grays). */
function grayHex(oklch: string) {
  const match = /^oklch\(([\d.]+)% 0 0\)$/.exec(oklch);
  if (!match) throw new Error(`not an oklch gray: ${oklch}`);
  const y = (Number(match[1]) / 100) ** 3;
  const s = y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055;
  return `#${Math.round(s * 255)
    .toString(16)
    .padStart(2, "0")
    .repeat(3)}`;
}

/** The first value of a token inside the block that starts at `selector`. */
function token(selector: string, name: string) {
  const block = css.slice(css.indexOf(selector));
  const match = new RegExp(`--vb-${name}:\\s*([^;]+);`).exec(block);
  if (!match?.[1]) throw new Error(`no --vb-${name} after ${selector}`);
  return match[1].trim();
}

function staticMeta(scheme: "light" | "dark") {
  const match = new RegExp(
    `<meta\\s+name="theme-color"\\s+media="\\(prefers-color-scheme: ${scheme}\\)"\\s+content="(#[0-9a-f]{6})"`,
  ).exec(shell);
  return match?.[1];
}

test("the static theme colors are the page background of each scheme", () => {
  expect(staticMeta("light")).toBe(token(":root {", "background"));
  expect(staticMeta("dark")).toBe(
    grayHex(token(':root[data-theme="dark"]', "background")),
  );
});

test("the manifests use the light page background (they cannot follow the theme)", () => {
  for (const file of [
    "public/manifest.webmanifest",
    "public/manifest-android.webmanifest",
  ]) {
    const manifest = JSON.parse(read(file));
    expect(manifest.theme_color).toBe(staticMeta("light"));
    expect(manifest.background_color).toBe(staticMeta("light"));
  }
});

function page() {
  const window = new Window({ url: "https://deco-chat.test/" });
  const document = window.document;
  document.write(
    shell
      .replace(/<script type="module"[^>]*><\/script>/, "")
      .replace(/<script>[\s\S]*?<\/script>/g, ""),
  );
  return { window, document: document as unknown as Document };
}

const metaColors = (document: Document) =>
  [
    ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
  ].map((meta) => meta.content);

/** The inline script of web/index.html that applies a saved theme before the first paint. */
function runInlineTheme(document: Document, saved: string | null) {
  const script = /<script>\s*(try \{[\s\S]*?vb\.theme[\s\S]*?)<\/script>/.exec(
    shell,
  )?.[1];
  if (!script) throw new Error("no inline theme script");
  new Function("document", "localStorage", script)(document, {
    getItem: () => saved,
  });
}

test("before the app runs, an explicit theme sets its color in both metas", () => {
  for (const [saved, color] of [
    ["dark", staticMeta("dark")],
    ["light", staticMeta("light")],
  ] as const) {
    const { document } = page();
    runInlineTheme(document, saved);
    expect(document.documentElement.dataset.theme).toBe(saved);
    expect(metaColors(document)).toEqual([color!, color!]);
  }
  const { document } = page();
  runInlineTheme(document, null);
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(metaColors(document)).toEqual([
    staticMeta("light")!,
    staticMeta("dark")!,
  ]);
});

test("the app keeps the metas equal to the body's background and follows a theme change", async () => {
  const { window, document } = page();
  const style = document.createElement("style");
  style.textContent = `:root { --top: #fefdfb } :root[data-theme="dark"] { --top: #101010 } body { background-color: var(--top) }`;
  document.head.append(style);
  const stop = syncThemeColor(document);
  const colors = () =>
    metaColors(document).map((color) => color.replace(/\s/g, "").toLowerCase());
  expect(colors()).toEqual(["#fefdfb", "#fefdfb"]);
  document.documentElement.dataset.theme = "dark";
  await window.happyDOM.waitUntilComplete();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(colors()).toEqual(["#101010", "#101010"]);
  stop();
  delete document.documentElement.dataset.theme;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(colors()).toEqual(["#101010", "#101010"]);
});

test("one color goes into every theme-color meta", () => {
  const { document } = page();
  applyThemeColor(document, "#123456");
  expect(metaColors(document)).toEqual(["#123456", "#123456"]);
});
