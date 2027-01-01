// MOCK: one HTML file with everything in it. bun web/dev/composer-back/build.ts <out.html>
import { build } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { join } from "node:path";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const root = join(import.meta.dirname, "../.."),
  out = process.argv[2]!,
  dir = `${out}.d`;
await build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: "warn",
  resolve: { alias: { $lib: join(root, "lib") } },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "sprite",
      enforce: "pre",
      resolveId: (id) => (id.includes("icons.svg") ? "\0sprite" : null),
      load: (id) => (id === "\0sprite" ? 'export default ""' : null),
    },
    tailwindcss(),
    svelte({ configFile: false, compilerOptions: { css: "external" } }),
  ],
  build: {
    outDir: dir,
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 1e8,
    modulePreload: false,
    rolldownOptions: {
      input: join(root, "dev/composer-back.html"),
      output: { codeSplitting: false },
    },
  },
});
const files = readdirSync(dir, { recursive: true }).map(String);
const read = (end: string) =>
  files.filter((file) => file.endsWith(end)).map((file) => readFileSync(join(dir, file), "utf8"));
const font = readFileSync(
  "/home/zip76/Projects/decocms-chat-bottombar-mock/mocks/phone/bottom-bar.html",
  "utf8",
).match(/url\("(data:font\/woff2;base64,[^"]+)"\)/)![1]!;
const js = read(".js"),
  css = read(".css").join("\n")
    .replace(/url\(["']?\/fonts\/studio\/InterVariable-693b[^)]*\)/g, `url("${font}")`)
    .replace(/@font-face\{[^}]*\/fonts\/[^}]*\}/g, "");
if (js.length !== 1) throw Error(`${js.length} scripts`);
const sprite = readFileSync(join(root, "lib/studio/icons.svg"), "utf8").replace("<svg", '<svg style="display:none"');
const html = readFileSync(join(root, "dev/composer-back.html"), "utf8")
  .replace("<!--sprite-->", () => sprite)
  .replace("</head>", () => `<style>${css}</style></head>`)
  .replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${js[0]!.replaceAll("</script", "<\\/script")}</script>`);
writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0), "KB");
