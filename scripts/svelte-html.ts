import type { BunPlugin } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, compileModule } from "svelte/compiler";

/** Components as the server draws them, for a test with no browser. A bundle of its own: `bun test` compiles our
 *  `.svelte.ts` modules for the browser (scripts/svelte-modules.ts), and a component drawn to HTML needs them all from
 *  one build. `paths` are from web/, without `.svelte`; the result draws each one by its file's name. */
export async function svelteHtml(paths: readonly string[]) {
  const web = `${import.meta.dir}/../web`;
  const nameOf = (path: string) => path.split("/").pop()!;
  const server: BunPlugin = {
    name: "svelte on the server",
    setup(build) {
      build.onResolve({ filter: /^drawn-components$/ }, () => ({
        path: "drawn-components",
        namespace: "entry",
      }));
      build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
        contents: [
          ...paths.map(
            (path) =>
              `export { default as ${nameOf(path)} } from "${web}/${path}.svelte";`,
          ),
          `export { render } from "svelte/server";`,
        ].join("\n"),
        resolveDir: import.meta.dir,
        loader: "js",
      }));
      build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
        contents: compile(await Bun.file(path).text(), {
          filename: path,
          generate: "server",
        }).js.code,
        loader: "ts",
      }));
      build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path }) => ({
        contents: compileModule(
          new Bun.Transpiler({ loader: "ts" }).transformSync(
            await Bun.file(path).text(),
          ),
          { filename: path, generate: "server" },
        ).js.code,
        loader: "js",
      }));
      // Vite's addresses of a file (the icons, the call's wasm).
      build.onResolve({ filter: /\?(url|no-inline)$/ }, ({ path }) => ({
        path,
        namespace: "address",
      }));
      build.onLoad({ filter: /.*/, namespace: "address" }, () => ({
        contents: `export default "file"`,
        loader: "js",
      }));
    },
  };
  const out = await mkdtemp(join(tmpdir(), "svelte-html-"));
  try {
    await Bun.build({
      entrypoints: ["drawn-components"],
      outdir: out,
      target: "bun",
      conditions: ["svelte"],
      plugins: [server],
      naming: "[name].mjs",
      throw: true,
    });
    const { render, ...components } = (await import(
      join(out, "drawn-components.mjs")
    )) as Record<string, unknown> & {
      render(component: unknown, options: { props: object }): { body: string };
    };
    return (name: string, props: object) =>
      render(components[name], { props }).body;
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
