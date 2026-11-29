import { LEGACY_PLUGIN_DIR } from "../shared/legacy";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// One version for everything that ships: the CLI, the two Claude Code plugins,
// the herdr plugin and the menu bar app. `bun run bump <x.y.z>` writes it in
// every place below; `bun run check:versions` fails when two places differ.

/** A place that holds the version: the regex has three groups, and group 2 is the version. */
export type VersionPlace = {
  file: string;
  label: string;
  pattern: RegExp;
  /** Made by `bun run build:cli`, not written by hand. */
  built?: boolean;
};

export const PLACES: VersionPlace[] = [
  {
    file: "cli/package.json",
    label: "version",
    pattern: /^(\s*"version": ")([^"]*)(")/m,
  },
  {
    file: "cli/deco-chat.ts",
    label: "VERSION",
    pattern: /^(const VERSION = ")([^"]*)(")/m,
  },
  {
    file: "cli/deco-chat.ts",
    label: "the comment for old CLIs",
    pattern: /^(\/\*! .*const VERSION = ")([^"]*)(")/m,
  },
  {
    file: "public/cli.mjs",
    label: "VERSION",
    pattern: /^(var VERSION = ")([^"]*)(")/m,
    built: true,
  },
  {
    file: "public/cli.mjs",
    label: "the comment for old CLIs",
    pattern: /^(\/\*! .*const VERSION = ")([^"]*)(")/m,
    built: true,
  },
  {
    file: "shared/release.ts",
    label: "RELEASE",
    pattern: /^(export const RELEASE = ")([^"]*)(")/m,
  },
  {
    file: "claude-plugin/.claude-plugin/plugin.json",
    label: "version",
    pattern: /^(\s*"version": ")([^"]*)(")/m,
  },
  {
    file: `${LEGACY_PLUGIN_DIR}/.claude-plugin/plugin.json`,
    label: "version",
    pattern: /^(\s*"version": ")([^"]*)(")/m,
  },
  {
    file: "herdr-plugin/herdr-plugin.toml",
    label: "version",
    pattern: /^(version = ")([^"]*)(")/m,
  },
  {
    file: "tray/tauri.conf.json",
    label: "version",
    pattern: /^(\s*"version": ")([^"]*)(")/m,
  },
  {
    file: "tray/Cargo.toml",
    label: "[package] version",
    pattern: /^(\[package\]\nname = "deco-chat-tray"\nversion = ")([^"]*)(")/m,
  },
  {
    file: "tray/Cargo.lock",
    label: "deco-chat-tray",
    pattern: /^(name = "deco-chat-tray"\nversion = ")([^"]*)(")/m,
  },
];

/** Only x.y.z: the update checks compare three numbers, and the Windows installer takes only numbers. */
export const isVersion = (v: string) => /^\d+\.\d+\.\d+$/.test(v);

/** -1, 0 or 1, as a is lower, equal or higher than b. */
export function compareVersions(a: string, b: string) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  return 0;
}

export type Found = VersionPlace & { version: string | null };

/** The version in each place, or null when the place is not in its file. */
export function readVersions(root: string): Found[] {
  return PLACES.map((place) => {
    let text = "";
    try {
      text = readFileSync(join(root, place.file), "utf8");
    } catch {}
    return { ...place, version: place.pattern.exec(text)?.[2] ?? null };
  });
}

/** The error text when the places do not all hold one version, else null. */
export function versionProblem(found: Found[]): string | null {
  const versions = new Set(found.map((f) => f.version));
  if (versions.size === 1 && !versions.has(null)) return null;
  const lines = found.map(
    (f) => `  ${f.version ?? "(not found)"}  ${f.file} (${f.label})`,
  );
  return [
    "The shipped packages must have one version. These places differ:",
    ...lines,
    "Run `bun run bump <x.y.z>` to write one version everywhere.",
  ].join("\n");
}

/** Writes the version in each place that is not built. Returns the changed files. */
export function writeVersion(root: string, version: string): string[] {
  const changed = new Set<string>();
  for (const place of PLACES) {
    if (place.built) continue;
    const path = join(root, place.file);
    const text = readFileSync(path, "utf8");
    if (!place.pattern.test(text))
      throw new Error(`${place.file}: ${place.label} not found`);
    const next = text.replace(place.pattern, `$1${version}$3`);
    if (next !== text) {
      writeFileSync(path, next);
      changed.add(place.file);
    }
  }
  return [...changed];
}

async function bump(root: string, version: string) {
  if (!isVersion(version))
    throw new Error(
      `"${version}" is not a version. Use x.y.z, for example 1.11.0.`,
    );
  const before = readVersions(root);
  for (const f of before)
    if (f.version && compareVersions(version, f.version) <= 0)
      throw new Error(
        `${version} is not higher than ${f.version} in ${f.file}. The update checks offer only a higher version.`,
      );
  writeVersion(root, version);
  const build = Bun.spawnSync(["bun", "run", "build:cli"], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (build.exitCode !== 0) throw new Error("bun run build:cli failed");
  const problem = versionProblem(readVersions(root));
  if (problem) throw new Error(problem);
  for (const f of before)
    console.info(
      `  ${f.file} (${f.label}): ${f.version ?? "(not found)"} -> ${version}`,
    );
  console.info(
    "Commit, merge, then push the release tags (docs/workflow.md, Release).",
  );
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const arg = process.argv[2] ?? "";
  try {
    if (arg === "--check") {
      const found = readVersions(root);
      const problem = versionProblem(found);
      if (problem) throw new Error(problem);
      console.info(`versions: ${found[0]!.version} in ${found.length} places`);
    } else await bump(root, arg);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
