# build.sh <tree> <out name> <count 0|1>
set -e; O=$W/$1; cd $O; mkdir -p web/dev/b; cp $W/src/{Host.svelte,Bench.svelte,bench.ts,bench.html} web/dev/b/
cat > web/dev/b/vite.config.ts <<V
import tailwindcss from "@tailwindcss/vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import { defineConfig } from "vite";
const root = "$O";
const count = { name: "count", enforce: "pre" as const, transform(code: string, id: string) { if (!id.includes("svelte/src/internal/client/runtime.js")) return; const at = "export function update_reaction(reaction) {"; if (!code.includes(at)) throw Error("no place to count"); return code.replace(at, at + " const __c = (globalThis.__c ??= { d: 0, e: 0 }); if (reaction.f & 2) __c.d++; else __c.e++;"); } };
export default defineConfig({ root: root + "/web", base: "./", publicDir: false, resolve: { alias: { \$lib: root + "/web/lib" } }, define: { "process.env.NODE_ENV": '"production"' }, plugins: [...("$3" === "1" ? [count] : []), tailwindcss(), svelte({ compilerOptions: { css: "external" } })], build: { outDir: "$W/out/$2", emptyOutDir: true, cssCodeSplit: false, target: "esnext", rolldownOptions: { input: { bench: root + "/web/dev/b/bench.html" } } } });
V
node_modules/.bin/vite build --config web/dev/b/vite.config.ts 2>&1 | tail -3; rm -r web/dev/b
