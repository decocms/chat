// Preload of `bun test` (bunfig.toml): compiles the runes of `.svelte.ts` modules, which Bun does not know. The
// server build has the same values and no effects, as a unit test has no component. A script that Bun runs without
// `test` does not load this file.
import { plugin } from "bun";

plugin({
  name: "svelte modules",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path }) => {
      const { compileModule } = await import("svelte/compiler");
      const source = new Bun.Transpiler({ loader: "ts" }).transformSync(
        await Bun.file(path).text(),
      );
      return {
        contents: compileModule(source, { filename: path, generate: "server" })
          .js.code,
        loader: "js",
      };
    });
  },
});
