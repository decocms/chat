// Builds one side of an evidence run (docs/evidence.md) from a checkout: the browser app, the gallery with the design
// system's stories, and the Worker with the run's clock. The checkout's own files stay as they are.
//
//   bun scripts/evidence/prepare.ts <checkout> <build folder> [--seed <name>]
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { $ } from "bun";
import { gzipSync } from "node:zlib";
import { applySeed } from "./regressions";

export type BuildInfo = {
  revision: string;
  seeded: { name: string; what: string } | null;
  /** Bytes after gzip. */
  sizes: { scripts: number; first: number; styles: number };
};

/** `first`: the entry, the app that it opens (`features/application/mount`, the largest `mount` chunk) and what these
 *  two import at once. A lazy part that moved into the first load shows here. */
async function measure(dist: string): Promise<BuildInfo["sizes"]> {
  const folder = join(dist, "assets"),
    files = await readdir(folder),
    packed = async (names: string[]) => {
      let bytes = 0;
      for (const name of names)
        bytes += gzipSync(await readFile(join(folder, name))).length;
      return bytes;
    },
    first = new Set<string>();
  const visit = async (name: string) => {
    if (first.has(name)) return;
    first.add(name);
    const code = await readFile(join(folder, name), "utf8");
    for (const [, next] of code.matchAll(
      /(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]/g,
    ))
      await visit(next!);
  };
  const entry = (await readFile(join(dist, "index.html"), "utf8")).match(
    /<script[^>]+src="\/assets\/([^"]+\.js)"/,
  )?.[1];
  if (!entry) throw new Error("The built page has no entry script");
  await visit(entry);
  const sizes = await Promise.all(
    files
      .filter((name) => /^mount-[\w-]+\.js$/.test(name))
      .map(async (name) => ({
        name,
        size: (await stat(join(folder, name))).size,
      })),
  );
  const app = sizes.sort((a, b) => b.size - a.size)[0];
  if (!app) throw new Error("The build has no mount chunk of the app");
  await visit(app.name);
  return {
    scripts: await packed(files.filter((name) => name.endsWith(".js"))),
    first: await packed([...first]),
    styles: await packed(files.filter((name) => name.endsWith(".css"))),
  };
}

const [from, to, option, seedName] = process.argv.slice(2);
if (!from || !to || (option && (option !== "--seed" || !seedName)))
  throw new Error(
    "Usage: bun scripts/evidence/prepare.ts <checkout> <build folder> [--seed <name>]",
  );
const checkout = resolve(from),
  out = resolve(to),
  work = join(checkout, ".evidence-build");
await rm(out, { recursive: true, force: true });
await rm(work, { recursive: true, force: true });
await mkdir(join(out, "worker"), { recursive: true });
await mkdir(work, { recursive: true });

const revision = (
  await $`git rev-parse HEAD`.cwd(checkout).quiet().text()
).trim();
const seeded = seedName ? await applySeed(checkout, seedName) : null;

try {
  // The checkout's own Vite config, plus source maps that no file links to (the sizes stay the same) and the stories'
  // page. The maps say which source files a scenario ran (coverage.ts).
  await writeFile(
    join(work, "vite.config.ts"),
    `import base from "../web/vite.config.ts";
import { join } from "node:path";
export default (env) => {
  const config = base(env);
  const gallery = env.mode === "gallery";
  return { ...config, build: { ...config.build, sourcemap: "hidden", rolldownOptions: { ...config.build.rolldownOptions,
    ...(gallery ? { input: { gallery: join(config.root, "dev/gallery.html"), stories: join(config.root, "dev/design-system.html") } } : {}) } } };
};
`,
  );
  await $`bun run build:api-types && bun run build:cli && bun run build:mcp`
    .cwd(checkout)
    .quiet();
  await $`node node_modules/vite/bin/vite.js build --config .evidence-build/vite.config.ts`.cwd(
    checkout,
  );
  await $`bun run build:pwa`.cwd(checkout).quiet();
  await $`node node_modules/vite/bin/vite.js build --config .evidence-build/vite.config.ts --mode gallery`.cwd(
    checkout,
  );
  await cp(join(checkout, "dist"), join(out, "dist"), { recursive: true });
  await cp(join(checkout, "dist-gallery"), join(out, "gallery"), {
    recursive: true,
  });

  for (const file of ["clock.ts", "outside.ts"])
    await cp(join(import.meta.dirname, file), join(work, file));
  await writeFile(
    join(work, "worker.ts"),
    `import { clockRoute, withAlarms } from "./clock";
import "./outside";
import app, { Book as AppBook } from "../src/index";
export * from "../src/index";
export const Book = withAlarms(AppBook);
export default { ...app, fetch: (request, env, ctx) => clockRoute(request) ?? app.fetch(request, env, ctx) };
`,
  );
  const config = await readFile(join(checkout, "wrangler.jsonc"), "utf8");
  const replace = (text: string, pairs: [string | RegExp, string][]) =>
    pairs.reduce((now, [old, next]) => {
      const changed = now.replace(old, next);
      if (changed === now)
        throw new Error(`wrangler.jsonc: ${old} is not there any more`);
      return changed;
    }, text);
  const shared: [string | RegExp, string][] = [
    [/\n {2}"build": \{[^\n]*/, ""],
    ['"dist-mcp/*.html"', '"**/*.html"'],
    // No model: it is a remote service.
    [/\n {2}"ai": \{[^\n]*/, ""],
    // The seed is faster than people.
    [/"limit": \d+/g, '"limit": 100000'],
  ];
  await writeFile(
    join(work, "wrangler.jsonc"),
    replace(config, [
      ...shared,
      ['"main": "src/index.ts"', '"main": "worker.ts"'],
      ['"directory": "dist"', '"directory": "../dist"'],
    ]),
  );
  await $`node node_modules/wrangler/bin/wrangler.js deploy --dry-run --config .evidence-build/wrangler.jsonc --outdir ${join(out, "worker")}`
    .cwd(checkout)
    .env({ ...process.env, WRANGLER_SEND_METRICS: "false" })
    .quiet();
  await rm(join(out, "worker/README.md"), { force: true });
  await rm(join(out, "worker/worker.js.map"), { force: true });
  await writeFile(
    join(out, "worker/wrangler.jsonc"),
    replace(config, [
      ...shared,
      [
        '"main": "src/index.ts"',
        '"main": "worker.js", "no_bundle": true, "find_additional_modules": true, "base_dir": "."',
      ],
      ['"directory": "dist"', '"directory": "../dist"'],
    ]),
  );
  // The stories by component: each story file compares its `story` prop with their names.
  const folder = join(checkout, "web/dev/design-system/stories"),
    stories: Record<string, string[]> = {};
  for (const file of (await readdir(folder)).sort()) {
    const source = await readFile(join(folder, file), "utf8");
    stories[file.replace(".svelte", "")] = [
      ...new Set(
        [...source.matchAll(/story === "([\w-]+)"/g)].map((match) => match[1]!),
      ),
    ];
  }
  await writeFile(join(out, "stories.json"), JSON.stringify(stories));
  await writeFile(
    join(out, "build.json"),
    JSON.stringify(
      {
        revision,
        seeded,
        sizes: await measure(join(out, "dist")),
      } satisfies BuildInfo,
      null,
      2,
    ),
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
console.log(`Built ${revision}${seedName ? ` with ${seedName}` : ""}: ${out}`);
