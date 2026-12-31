// Preload of `bun test` (bunfig.toml): compiles the runes of `.svelte.ts` modules, which Bun does not know. It is the
// browser's build, as in the app: with the server's one, a `$derived` is made again at each read and an `$effect`
// never runs. Only our own modules: a test that draws a component compiles it and its libraries itself. A script that
// Bun runs without `test` does not load this file.
import { plugin } from "bun";

const { compileModule } = await import("svelte/compiler");
const client = Bun.resolveSync("svelte/internal/client", import.meta.dir);

plugin({
  name: "svelte modules",
  setup(build) {
    build.onLoad({ filter: /\/web\/.*\.svelte\.ts$/ }, async ({ path }) => {
      const source = new Bun.Transpiler({ loader: "ts" }).transformSync(
        await Bun.file(path).text(),
      );
      const { code } = compileModule(source, {
        filename: path,
        generate: "client",
      }).js;
      return {
        // Bun takes the server's build of "svelte", whose `untrack` does not know the browser build's signals.
        contents: code.replace(
          /import \{ untrack \} from (["'])svelte\1/,
          `import { untrack } from "${client}"`,
        ),
        loader: "js",
      };
    });
  },
});
