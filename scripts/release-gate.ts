import { join, relative } from "node:path";
import { LEGACY_PLUGIN_DIR } from "../shared/legacy";
import {
  compareVersions,
  isVersion,
  readVersions,
  readVersionsWith,
} from "./versions";

// A pull request that changes code the clients run must raise the version. The Worker serves the CLI that the deploy
// builds from each main commit (public/cli.mjs), and an installed CLI updates only to a higher version: new code with
// the old version never reaches it (#685, #686, #688). CI runs this on each pull request (`verify`); locally it is
// `bun run check:release`. The merge into main then tags and publishes the version (release-on-main.yml).

/**
 * The paths that ship to clients: a change in one of them reaches a person's computer only with a new version.
 * - `cli/`: the CLI source and its npm package.json (and README, the npm page).
 * - `scripts/tray-bins.ts`: the CLI and herdr-core builds that the deco.chat app ships (the app is decocms/chat-desktop).
 * - `claude-plugin/`, the old stub plugin (`LEGACY_PLUGIN_DIR`), `herdr-plugin/`: the plugins. Claude Code and herdr read them from
 *   main, and update an installed copy only when the version goes up. The texts that `shared/agentRules.ts`
 *   generates are in `claude-plugin/` (`check:agent-prompts`), so they count here.
 * - Plus every other file that the CLI bundle contains (`cliInputs`): today `shared/legacy.ts` and
 *   `shared/agentKinds.ts`. Not all of `shared/`: most of it is Worker and browser code.
 * No exceptions, not even a README: a bump is one command, and these folders have almost no docs.
 */
export const CLIENT_PATHS = [
  "cli/",
  "scripts/tray-bins.ts",
  "claude-plugin/",
  `${LEGACY_PLUGIN_DIR}/`,
  "herdr-plugin/",
];

/** True when the file ships to clients. `cliInputs`: the files of the CLI bundle (from `cliInputs()`). */
export const shipsToClients = (
  path: string,
  cliInputs: readonly string[] = [],
) =>
  cliInputs.includes(path) ||
  CLIENT_PATHS.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));

/** The repository files that the CLI bundle contains (the `bun build` of `build:cli`). */
export async function cliInputs(root: string): Promise<string[]> {
  const build = await Bun.build({
    entrypoints: [join(root, "cli/deco-chat.ts")],
    target: "node",
    format: "esm",
    metafile: true,
  });
  if (!build.success || !build.metafile)
    throw new Error(`the CLI build failed: ${build.logs.join("\n")}`);
  return bundleFiles(
    Object.keys(build.metafile.inputs).map((file) =>
      relative(root, join(root, file)),
    ),
  );
}

/** The build's inputs as repository files: a package from node_modules becomes `bun.lock`, where its version is. */
export const bundleFiles = (inputs: string[]) => {
  const own = inputs.filter((file) => !file.startsWith("node_modules/"));
  return own.length < inputs.length ? [...own, "bun.lock"] : own;
};

/** x.y.z -> x.y.(z+1). */
export const nextPatch = (version: string) => {
  const [x, y, z] = version.split(".").map(Number);
  return `${x}.${y}.${(z ?? 0) + 1}`;
};

export type GateInput = {
  /** The files that the pull request changes (against the merge base). */
  changed: string[];
  /** The version on the base branch (null: not found there). */
  base: string | null;
  /** The version on the pull request. */
  head: string | null;
  /** The files of the CLI bundle on the pull request. */
  cliInputs?: readonly string[];
};
export type GateResult = { ok: boolean; message: string };

export function releaseGate({
  changed,
  base,
  head,
  cliInputs = [],
}: GateInput): GateResult {
  const shipped = changed.filter((file) => shipsToClients(file, cliInputs));
  if (shipped.length === 0)
    return {
      ok: true,
      message: `release gate: no change ships to clients (${changed.length} files changed).`,
    };
  if (
    base &&
    head &&
    isVersion(base) &&
    isVersion(head) &&
    compareVersions(head, base) > 0
  )
    return {
      ok: true,
      message: `release gate: ${shipped.length} changed files ship to clients, and the version goes up ${base} -> ${head}.`,
    };
  const suggestion = base && isVersion(base) ? nextPatch(base) : "<x.y.z>";
  return {
    ok: false,
    message: [
      "These changed files ship to clients (CLIENT_PATHS and the CLI bundle, scripts/release-gate.ts):",
      ...shipped.map((file) => `  ${file}`),
      `The version must go up. Base branch: ${base ?? "(not found)"}, this branch: ${head ?? "(not found)"}.`,
      "An installed CLI or plugin updates only to a higher version, so without a bump it never gets this change.",
      `Run \`bun run bump ${suggestion}\`, commit the changed files and push (docs/workflow.md, The version).`,
    ].join("\n"),
  };
}

const root = join(import.meta.dir, "..");

function git(...args: string[]) {
  const r = Bun.spawnSync(["git", ...args], { cwd: root, stderr: "pipe" });
  if (r.exitCode !== 0)
    throw new Error(
      `git ${args.join(" ")} failed: ${r.stderr.toString().trim()}`,
    );
  return r.stdout.toString();
}

// bun scripts/release-gate.ts [--base <rev>]: compares the working tree with the merge base of <rev> (default
// origin/main). CI passes --base HEAD^1: a pull_request run checks out the merge commit, and its first parent is the
// newest commit of the base branch (fetch-depth: 2 is enough).
if (import.meta.main) {
  try {
    const i = process.argv.indexOf("--base");
    const baseRev = i > 0 ? process.argv[i + 1] : "origin/main";
    if (!baseRev) throw new Error("--base needs a revision");
    const mergeBase = git("merge-base", baseRev, "HEAD").trim();
    // Against the working tree: locally, a change that is not committed yet counts too.
    const changed = [
      // --no-renames: a file moved out of a client folder counts by its old path too.
      ...git("diff", "--name-only", "--no-renames", mergeBase).split("\n"),
      ...git("ls-files", "--others", "--exclude-standard").split("\n"),
    ].filter(Boolean);
    const base = readVersionsWith((file) =>
      git("show", `${mergeBase}:${file}`),
    )[0]!.version;
    const head = readVersions(root)[0]!.version;
    const result = releaseGate({
      changed,
      base,
      head,
      cliInputs: await cliInputs(root),
    });
    (result.ok ? console.info : console.error)(result.message);
    if (!result.ok) process.exit(1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
