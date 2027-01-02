// bun build.ts <worktree> <out.js> : the leaves of part 1 for the browser, from one tree.
import { resolve, dirname } from "node:path"; import { existsSync } from "node:fs";
const [wt, out] = process.argv.slice(2); const S = await import(wt + "/node_modules/svelte/src/compiler/index.js");
const entry = import.meta.dir + "/" + (process.argv[4] ?? "entry.ts");
const ts = new Bun.Transpiler({ loader: "ts" });
const r = await Bun.build({ entrypoints: [entry], target: "browser", conditions: ["browser", "svelte"], define: { "import.meta.env.DEV": "false", "import.meta.env": "{}" }, plugins: [{ name: "svelte", async setup(b) {
  b.onResolve({ filter: /^@wt\// }, (a) => { const q = resolve(wt, a.path.slice(4)); return { path: existsSync(q) ? q : q + ".ts" }; });
  b.onResolve({ filter: /\?/ }, (a) => ({ path: a.path, namespace: "asset" })); b.onLoad({ filter: /.*/, namespace: "asset" }, (a) => ({ contents: `export default ${JSON.stringify(a.path)}`, loader: "js" }));
  const pkg = wt + "/node_modules/svelte", ex = (await Bun.file(pkg + "/package.json").json()).exports;
  const pick = (v: any): string => typeof v === "string" ? v : pick(v.browser ?? v.default);
  b.onResolve({ filter: /^svelte(\/|$)/ }, (a) => { const e = ex["." + a.path.slice(6)]; return e ? { path: resolve(pkg, pick(e)) } : undefined; });
  b.onLoad({ filter: /\.svelte$/ }, async (a) => ({ contents: S.compile(await Bun.file(a.path).text(), { filename: a.path, generate: "client", css: "injected" }).js.code, loader: "ts" }));
  b.onLoad({ filter: /\.svelte\.(ts|js)$/ }, async (a) => { const t = await Bun.file(a.path).text(); return { contents: S.compileModule(a.path.endsWith("ts") ? ts.transformSync(t) : t, { filename: a.path, generate: "client" }).js.code, loader: "js" }; });
} }] });
if (!r.success) { console.error(r.logs.slice(0, 5)); process.exit(1); }
await Bun.write(out!, await r.outputs[0]!.text()); console.log("built", out, r.outputs[0]!.size);
