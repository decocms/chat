// Runs the script of a component of web/ with no page: its effects and derived values work as in the browser, and its
// markup is left out, but for what it hears on the window (`<svelte:window>`). For a test of what an effect or a key
// does, and when.
import { rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compile, compileModule, parse } from "svelte/compiler";

const web = join(import.meta.dir, "../web");
/** Where Svelte reads the document. `mount` does it in the app. */
const operations = join(
  dirname(Bun.resolveSync("svelte/internal/client", import.meta.dir)),
  "dom/operations.js",
);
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
/** The few nodes that a component with only a block in its markup needs: a place, and what stands before it. */
class Place {
  parent: Place | null = null;
  kids: Place[] = [];
  data = "";
  nodeType = 8;
  get firstChild() {
    return this.kids[0] ?? null;
  }
  get nextSibling() {
    const beside = this.parent?.kids ?? [];
    return beside[beside.indexOf(this) + 1] ?? null;
  }
  append(...nodes: Place[]) {
    for (const node of nodes) node.parent = this;
    this.kids.push(...nodes);
  }
  remove() {
    this.parent?.kids.splice(this.parent.kids.indexOf(this), 1);
    this.parent = null;
  }
}
/** Svelte keeps the document that it finds here, so the names are needed only at this moment and while a test draws. */
const names = ["window", "document", "Node", "Element", "Text", "Comment"];
const before = names.map((name) =>
  Object.getOwnPropertyDescriptor(globalThis, name),
);
function drawWith(start: () => void) {
  const make = () => new Place();
  const page = {
    createDocumentFragment: make,
    createComment: make,
    createTextNode: make,
  };
  const values = [globalThis, page, Place, class {}, class {}, Place];
  names.forEach((name, at) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: values[at],
    }),
  );
  start();
}
/** After a test that draws: the names as they were. */
export const endDrawing = () =>
  names.forEach((name, at) => {
    const was = before[at];
    if (was) Object.defineProperty(globalThis, name, was);
    else Reflect.deleteProperty(globalThis, name);
  });
/** Runs the script of `web/<path>`. `set` gives it new props, each one read again, as a parent's new object does.
 *  `more`: exports for the test, from the same copy of the app's modules as the component (paths from web/).
 *  `child`: the markup of `path` is drawn too, and the script of that child runs in it. Call `endDrawing` after the test. */
export async function component(
  path: string,
  more = "",
  child?: string,
): Promise<
  ((props: object) => Running & { app: App }) & {
    /** `more`, and the parts of Svelte that run it. */
    app: App;
  }
> {
  const file = join(web, path),
    inner = child && join(web, child);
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
              export { effect_root, flush, get, set, state } from "svelte/internal/client";
              export { init_operations } from ${JSON.stringify(operations)};`,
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
              one.path === file && child
                ? compile(await Bun.file(file).text(), {
                    filename: file,
                    generate: "client",
                  }).js.code
                : one.path === file || one.path === inner
                  ? scriptOf(await Bun.file(one.path).text(), one.path)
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
  if (child) drawWith(app.init_operations);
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
