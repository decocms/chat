// Runs the script of a component of web/ with no page: its effects and derived values work as in the browser, and its
// markup is left out, but for what it hears on the window (`<svelte:window>`). For a test of what an effect or a key
// does, and when.
import { rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, compileModule, parse } from "svelte/compiler";

const web = join(import.meta.dir, "../web");
const ts = new Bun.Transpiler({ loader: "ts", deadCodeElimination: false });
/** A component without its markup: its script runs as in the browser, and needs no page. */
function scriptOf(source: string, filename: string) {
  const { module, instance, fragment } = parse(source, { modern: true });
  const heard = fragment.nodes.filter(({ type }) => type === "SvelteWindow");
  const parts = [module, instance, ...heard].map((part) =>
    part ? source.slice(part.start, part.end) : "",
  );
  // Svelte finds the window when it mounts an app; here it is the one that the test gives.
  return compile(parts.join("\n"), {
    filename,
    generate: "client",
  }).js.code.replaceAll("$.window", "globalThis.window");
}
/** Another component draws nothing. What its module exports stays. */
function emptyOf(source: string) {
  const { module } = parse(source, { modern: true });
  const body = module
    ? source
        .slice(module.start, module.end)
        .replace(/^<script[^>]*>|<\/script>$/g, "")
    : "";
  return `${body}\nexport default () => {};`;
}
type App = Record<string, unknown>;
type Running = { set(props: object): void; stop(): void };
const out = await mkdtemp(join(tmpdir(), "component-script-"));
// With the process, not after a file: `bun test` runs many files in one, and they share this module.
process.on("exit", () => rmSync(out, { recursive: true, force: true }));
/** Runs the script of `web/<path>`. `set` gives it new props, each one read again, as a parent's new object does.
 *  `more`: exports for the test, from the same copy of the app's modules as the component (paths from web/). */
export async function component(
  path: string,
  more = "",
): Promise<
  ((props: object) => Running & { app: App }) & {
    /** `more`, and the parts of Svelte that run it. */
    app: App;
  }
> {
  const file = join(web, path);
  const built = await Bun.build({
    entrypoints: ["@entry"],
    target: "browser",
    conditions: ["svelte", "browser"],
    outdir: await mkdtemp(join(out, "one-")),
    naming: "entry.mjs",
    plugins: [
      {
        name: "one component's script",
        setup(build) {
          build.onResolve({ filter: /^@entry$/ }, () => ({
            path: join(web, "entry.ts"),
            namespace: "entry",
          }));
          build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
            contents: `export { default } from ${JSON.stringify(file)};
              ${more}
              export { effect_root, flush, get, set, state } from "svelte/internal/client";`,
            resolveDir: web,
            loader: "ts",
          }));
          build.onResolve({ filter: /\?url$/ }, ({ path }) => ({
            path,
            namespace: "address",
          }));
          build.onLoad({ filter: /.*/, namespace: "address" }, (one) => ({
            contents: `export default ${JSON.stringify(one.path)};`,
            loader: "js",
          }));
          build.onLoad({ filter: /\.svelte$/ }, async (one) => ({
            contents:
              one.path === file
                ? scriptOf(await Bun.file(file).text(), file)
                : emptyOf(await Bun.file(one.path).text()),
            loader: "ts",
          }));
          build.onLoad({ filter: /\.svelte\.ts$/ }, async (one) => ({
            contents: compileModule(
              ts.transformSync(await Bun.file(one.path).text()),
              { filename: one.path, generate: "client" },
            ).js.code,
            loader: "js",
          }));
        },
      },
    ],
  });
  const app = await import(built.outputs[0]!.path);
  const draw = (props: object) => {
    const now = app.state(props);
    const given = Object.defineProperties(
      {},
      Object.fromEntries(
        Object.keys(props).map((key) => [
          key,
          { enumerable: true, get: () => app.get(now)[key] },
        ]),
      ),
    );
    const stop = app.effect_root(() => app.default(null, given));
    app.flush();
    return {
      app,
      stop,
      set(next: object) {
        app.set(now, next);
        app.flush();
      },
    };
  };
  return Object.assign(draw, { app });
}
