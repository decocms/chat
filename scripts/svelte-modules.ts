// Preload of `bun test` (bunfig.toml): compiles the runes of `.svelte.ts` and `.svelte.js` modules, which Bun does not
// know. Our own modules (web/) get the browser's build, as in the app: with the server's one, a `$derived` is made
// again at each read and an `$effect` never runs. The libraries (bits-ui) keep the server's: only a test that draws a
// component to HTML loads them. A script that Bun runs without `test` does not load this file.
import { dirname, join } from "node:path";
import { plugin } from "bun";

const { compileModule } = await import("svelte/compiler");
const client = join(
  dirname(Bun.resolveSync("svelte/package.json", import.meta.dir)),
  "src/index-client.js",
);

plugin({
  name: "svelte modules",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path }) => {
      const ours = !path.includes("/node_modules/");
      const source = new Bun.Transpiler({
        loader: "ts",
        // An effect or a `$derived` follows a value with a bare `void value;`. Bun takes that line out as dead code.
        // The app's build keeps it.
        deadCodeElimination: false,
      }).transformSync(await Bun.file(path).text());
      const { code } = compileModule(source, {
        filename: path,
        generate: ours ? "client" : "server",
      }).js;
      return {
        // Bun takes the server's build of "svelte", whose `untrack` and `tick` do not know the browser build's signals.
        contents: ours
          ? code.replace(/ from (["'])svelte\1/g, ` from "${client}"`)
          : code,
        loader: "js",
      };
    });
  },
});
