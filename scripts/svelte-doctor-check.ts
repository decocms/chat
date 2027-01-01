// Svelte Doctor on web/, with every rule, as a ratchet (docs/workflow.md, "Svelte Doctor").
// The check scans this tree and the base branch's tree with the same tool, and fails when a count goes up: for each file
// and rule, or for the folder when the file is new. scripts/data/svelte-doctor/ records what is left. It never goes up,
// and with no records left each finding fails.
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";

export type Finding = {
  rule: string;
  file: string;
  line: number;
  message: string;
};
/** Findings per file (`web/…`) and rule. A count is never 0. */
export type Counts = Record<string, Record<string, number>>;
/** One count against its limit. */
export type Difference = {
  file: string;
  rule: string;
  count: number;
  limit: number;
};

const ROOT = join(import.meta.dir, "..");
const SELF = "scripts/svelte-doctor-check.ts";
const RECORDS = "scripts/data/svelte-doctor";
const COMMAND = "bun run check:svelte-doctor";

const byName = ([a]: [string, unknown], [b]: [string, unknown]) =>
  a < b ? -1 : a > b ? 1 : 0;

export function count(findings: readonly Finding[]): Counts {
  const out: Counts = {};
  for (const { file, rule } of findings) {
    const rules = (out[file] ??= {});
    rules[rule] = (rules[rule] ?? 0) + 1;
  }
  return out;
}

/** The record file of a source file: one for each feature or lib folder, else one for each folder of web/. */
export function recordOf(file: string): string {
  const [, top = "", folder = "", ...rest] = file.split("/");
  if (!folder) return "root.json";
  return (top === "features" || top === "lib") && rest.length
    ? `${top}/${folder}.json`
    : `${top}.json`;
}

/** The record files (path → text) for the counts. One line for each count, sorted, so that merges stay small. */
export function recordFiles(counts: Counts): Map<string, string> {
  const groups = new Map<string, Counts>();
  for (const [file, rules] of Object.entries(counts).sort(byName)) {
    const sorted = Object.entries(rules).sort(byName);
    if (!sorted.length) continue;
    const name = recordOf(file);
    const group = groups.get(name) ?? {};
    group[file] = Object.fromEntries(sorted);
    groups.set(name, group);
  }
  return new Map(
    [...groups].map(([name, group]) => [
      name,
      `${JSON.stringify(group, null, 2)}\n`,
    ]),
  );
}

const recordSchema = z.record(
  z.string(),
  z.record(z.string(), z.number().int().positive()),
);

/** Reads record files (path → text) back. A bad file, or a source file in the wrong record, throws. */
export function parseRecords(files: ReadonlyMap<string, string>): Counts {
  const out: Counts = {};
  for (const [name, text] of files) {
    let group: Counts;
    try {
      group = recordSchema.parse(JSON.parse(text));
    } catch (error) {
      throw new Error(
        `${RECORDS}/${name} is not a record of counts: ${error instanceof Error ? error.message : String(error)}\nAfter a merge conflict, write it again: ${COMMAND} --lower`,
      );
    }
    for (const [file, rules] of Object.entries(group)) {
      if (recordOf(file) !== name)
        throw new Error(
          `${RECORDS}/${name} has ${file}, which belongs to ${recordOf(file)}`,
        );
      out[file] = rules;
    }
  }
  return out;
}

export function compare(
  counts: Counts,
  limits: Counts,
): { higher: Difference[]; lower: Difference[] } {
  const higher: Difference[] = [];
  const lower: Difference[] = [];
  const files = new Set([...Object.keys(counts), ...Object.keys(limits)]);
  for (const file of [...files].sort()) {
    const now = counts[file] ?? {};
    const max = limits[file] ?? {};
    const rules = new Set([...Object.keys(now), ...Object.keys(max)]);
    for (const rule of [...rules].sort()) {
      const difference = {
        file,
        rule,
        count: now[rule] ?? 0,
        limit: max[rule] ?? 0,
      };
      if (difference.count > difference.limit) higher.push(difference);
      if (difference.count < difference.limit) lower.push(difference);
    }
  }
  return { higher, lower };
}

/** The base branch's counts after the branch's renames (old path → new path): a moved file keeps its counts. */
export function moveCounts(
  counts: Counts,
  renames: ReadonlyMap<string, string>,
): Counts {
  const out: Counts = {};
  for (const [file, rules] of Object.entries(counts))
    out[renames.get(file) ?? file] = rules;
  return out;
}

const sum = (counts: Counts, key: (file: string, rule: string) => string) => {
  const out = new Map<string, number>();
  for (const [file, rules] of Object.entries(counts))
    for (const [rule, n] of Object.entries(rules))
      out.set(key(file, rule), (out.get(key(file, rule)) ?? 0) + n);
  return out;
};

/**
 * What a change adds to the base branch (`base`: its counts, after the renames).
 * - A file of the base branch: no count goes up, also when another file goes down.
 * - A new file: the folder's total for the rule does not go up. Code that moves to a new file in its folder (the folder
 *   of one record file) keeps its findings. An old finding that is fixed in another folder pays for nothing.
 */
export function added(
  counts: Counts,
  base: Counts,
  baseFiles: ReadonlySet<string>,
): Difference[] {
  const key = (file: string, rule: string) => `${recordOf(file)} ${rule}`;
  const now = sum(counts, key);
  const before = sum(base, key);
  const wentUp = ({ file, rule }: Difference) =>
    (now.get(key(file, rule)) ?? 0) > (before.get(key(file, rule)) ?? 0);
  return compare(counts, base).higher.filter(
    (difference) => baseFiles.has(difference.file) || wentUp(difference),
  );
}

/** The rules with a higher total in `counts` than in `limits`. */
export function higherTotals(
  counts: Counts,
  limits: Counts,
): { rule: string; count: number; limit: number }[] {
  const byRule = (_file: string, rule: string) => rule;
  const max = sum(limits, byRule);
  return [...sum(counts, byRule)]
    .sort(byName)
    .map(([rule, n]) => ({ rule, count: n, limit: max.get(rule) ?? 0 }))
    .filter(({ count: n, limit }) => n > limit);
}

/** What turns a rule off or hides a finding. The owner chose every rule, so each of these fails the check. */
export function suppressions(
  files: readonly string[],
  read: (path: string) => string,
): string[] {
  const out: string[] = [];
  for (const file of files) {
    const name = file.slice(file.lastIndexOf("/") + 1);
    if (
      name === "svelte-doctor.config.json" ||
      /^\.?knip\.(?:config\.)?(?:jsonc?|[jt]s)$/.test(name) ||
      file.includes("svelte-doctor.rules/")
    )
      out.push(`${file}: a configuration of Svelte Doctor or knip`);
    if (file === "package.json") {
      const manifest = z
        .record(z.string(), z.unknown())
        .parse(JSON.parse(read(file)));
      for (const key of ["svelte-doctor", "knip"])
        if (key in manifest) out.push(`${file}: the "${key}" key`);
      for (const key of ["patchedDependencies", "overrides", "resolutions"])
        if (/svelte-doctor|knip/.test(JSON.stringify(manifest[key] ?? {})))
          out.push(`${file}: "${key}" changes Svelte Doctor or knip`);
    }
    if (!file.startsWith("web/")) continue;
    if (file.toLowerCase().startsWith(CANARY_PREFIX))
      out.push(`${file}: the check uses this name`);
    // The tool compares the name as it is: it does not read `A.TS`.
    const type = /\.(svelte|[mc]?[jt]sx?)$/i.exec(name)?.[1];
    if (type && !["svelte", "js", "ts"].includes(type))
      out.push(
        `${file}: Svelte Doctor does not read this type. Use .ts or .svelte, in small letters`,
      );
    if (!/\.(?:svelte|[jt]s|css|html)$/i.test(name)) continue;
    const text = read(file);
    const hidden = (found: RegExpExecArray, index: number, what: string) =>
      out.push(
        `${file}:${text.slice(0, index + found[0].indexOf(what)).split("\n").length}: ${what}`,
      );
    for (const found of text.matchAll(/svelte-doctor-ignore/g))
      hidden(found, found.index, found[0]);
    if (/\.html$/i.test(name))
      for (const script of text.matchAll(/<script\b[^>]*>/gi))
        if (/\btype=["']?module/i.test(script[0]) && !/\ssrc=/i.test(script[0]))
          out.push(
            `${file}:${text.slice(0, script.index).split("\n").length}: a module in the page, which Svelte Doctor does not read. Move it to a .ts file`,
          );
    // knip does not report an export with one of these JSDoc tags.
    for (const comment of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
      const tag = /@(?:public|beta|alias)\b/.exec(comment[0]);
      if (tag) hidden(comment, comment.index, tag[0]);
    }
  }
  return out;
}

/**
 * The files of web/ that a program starts from and that knip does not see: the scripts of the HTML pages, the files of
 * `import.meta.glob`, the entry points of the build scripts and the type tests. All the other files need an import.
 */
export function entryPoints(
  files: readonly string[],
  read: (path: string) => string,
): string[] {
  const out = new Set<string>();
  const known = new Set(files);
  for (const file of files) {
    const at = (path: string) => join(dirname(file), path);
    if (/^web\/.*\.typetest\.ts$/.test(file)) out.add(file);
    if (/^web\/.*\.html$/.test(file))
      for (const [, src] of read(file).matchAll(
        /<script[^>]*\ssrc="(\.[^"]+)"/g,
      ))
        out.add(at(src!));
    if (/^web\/.*\.(?:svelte|ts)$/.test(file))
      for (const [, glob] of read(file).matchAll(
        /import\.meta\.glob(?:<[^(]*>)?\(\s*"(\.[^"]+)"/g,
      )) {
        const pattern = new Bun.Glob(at(glob!));
        for (const match of files) if (pattern.match(match)) out.add(match);
      }
    if (/^scripts\/build-[^/]*\.ts$/.test(file))
      for (const [, path] of read(file).matchAll(/"(web\/[^"]+\.ts)"/g))
        out.add(path!);
  }
  return [...out].filter((file) => known.has(file)).sort();
}

// ---- The scan

const reportSchema = z.object({
  version: z.string(),
  targetMode: z.literal("full"),
  suppressedCount: z.literal(0),
  // Svelte Doctor goes on without a phase that failed, and only says so here.
  notes: z
    .undefined({ error: "Svelte Doctor skipped a part of the scan" })
    .optional(),
  warning: z.undefined({ error: "Svelte Doctor did not scan" }).optional(),
  diagnostics: z.array(
    z.object({
      rule: z.string(),
      file: z.string(),
      line: z.number(),
      message: z.string(),
    }),
  ),
});

// Files with one known finding for each part of the scan. A failed part can look like a clean one: without the known
// findings the check fails.
const CANARY_PREFIX = "web/sveltedoctorcanary";
const CANARY = "svelteDoctorCanary.ts";
const CANARY_TEXT =
  'export const used = 1;\nexport const unused = 2;\nconsole.log("canary");\n';
const CANARY_FILE = "svelteDoctorCanaryUnused.ts";
// Many rules run only when a component of the project uses runes. The scan of a part of web/ needs one too.
const CANARY_RUNES = "SvelteDoctorCanary.svelte";
const CANARY_RUNES_TEXT =
  '<script lang="ts">\n  const { a }: { a: string } = $props();\n</script>\n\n{a}\n';
const isCanary = (file: string) => file.toLowerCase().startsWith(CANARY_PREFIX);

// Svelte Doctor does not go into folders with these names. Our code there counts too, so the copy gives them another name.
const SKIPPED_FOLDERS = new Set(
  "node_modules .svelte-kit dist build .output coverage .git .worktrees static .svelte-doctor".split(
    " ",
  ),
);
/** The path of a file in the copy that the rules scan. */
export const scannedPath = (file: string) =>
  file
    .split("/")
    .map((part, i, all) =>
      i < all.length - 1 && SKIPPED_FOLDERS.has(part)
        ? `${part}.scanned`
        : part,
    )
    .join("/");

function git(...args: string[]): string {
  const r = Bun.spawnSync(["git", ...args], { cwd: ROOT, stderr: "pipe" });
  if (r.exitCode !== 0)
    throw new Error(
      `git ${args.join(" ")} failed: ${r.stderr.toString().trim()}`,
    );
  return r.stdout.toString();
}

const isFile = (path: string) =>
  lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

const lines = (text: string) => text.split("\0").filter(Boolean);

/** The tracked and the new files, without the ignored ones, so that a local build does not change the result. */
const listPaths = () => [
  ...new Set(lines(git("ls-files", "-z", "-co", "--exclude-standard"))),
];

function copy(
  files: readonly string[],
  from: string,
  to: string,
  name: (file: string) => string = (file) => file,
) {
  for (const file of files) {
    const target = join(to, name(file));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(from, file), target);
  }
}

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i < 0) return undefined;
  const value = process.argv[i + 1];
  if (!value) throw new Error(`${name} needs a value`);
  return value;
}

// The `verify` job stops after 10 minutes, and then it shows no output of any check.
const seconds = Number(
  option("--timeout") ?? (process.env.GITHUB_ACTIONS === "true" ? 360 : 3600),
);

/** Runs a tool of node_modules with node. Returns its output. */
async function tool(cwd: string, path: string, args: string[]) {
  const { PATH, HOME, NODE_OPTIONS } = process.env;
  const child = Bun.spawn(["node", join(ROOT, "node_modules", path), ...args], {
    cwd,
    // No token of the caller reaches the tool.
    env: { PATH, HOME, NODE_OPTIONS, NO_COLOR: "1" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: Math.max(1, Math.round(seconds * 1000 - performance.now())),
    killSignal: "SIGKILL",
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (child.signalCode === "SIGKILL")
    throw new Error(
      `${path} did not end in ${seconds} s, so the check stopped it. Nothing is known about the findings. Run the job again. If it stops again, see docs/workflow.md, "Svelte Doctor".`,
    );
  if (code !== 0)
    throw new Error(
      `${path} failed with exit code ${code}:\n${err}${out.slice(0, 2000)}`,
    );
  return out;
}

function parse<T>(schema: z.ZodType<T>, out: string, name: string): T {
  try {
    return schema.parse(JSON.parse(out));
  } catch (error) {
    throw new Error(
      `${name} failed: ${error instanceof Error ? error.message : String(error)}\n${out.slice(0, 2000)}`,
    );
  }
}

const doctor = async (cwd: string, args: string[]) =>
  parse(
    reportSchema,
    await tool(cwd, "svelte-doctor/dist/cli.mjs", [
      ...["check", ".", "--json", "--no-cache", "--fail-on", "never"],
      ...args,
    ]),
    "Svelte Doctor",
  ).diagnostics;

function expectKnown(found: readonly Finding[], file: string, rule: string) {
  if (!found.some((f) => f.file === file && f.rule === rule))
    throw new Error(
      `Svelte Doctor did not report the known "${rule}" finding: a part of its scan did not run.`,
    );
}

async function inTemp<T>(run: (temp: string) => Promise<T>): Promise<T> {
  const temp = mkdtempSync(join(tmpdir(), "svelte-doctor-"));
  try {
    return await run(temp);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

// Both scans read a copy: Svelte Doctor writes its history next to what it scans, and needs a package.json there.

/** The findings of the rules, in `files` of web/. */
const scanRules = (root: string, files: readonly string[], jobs: number) =>
  inTemp(async (temp) => {
    const sources = files.filter((file) => file.startsWith("web/"));
    const real = new Map(sources.map((file) => [scannedPath(file), file]));
    copy(sources, root, temp, scannedPath);
    const web = join(temp, "web");
    mkdirSync(web, { recursive: true });
    copy(["package.json"], root, web);
    writeFileSync(join(web, CANARY), CANARY_TEXT);
    writeFileSync(join(web, CANARY_RUNES), CANARY_RUNES_TEXT);
    const found = (
      await doctor(web, ["--no-dead-code", "--jobs", String(jobs)])
    ).map((finding) => ({ ...finding, file: `web/${finding.file}` }));
    expectKnown(found, `web/${CANARY}`, "no-console");
    return found
      .filter(({ file }) => !isCanary(file))
      .map((finding) => ({
        ...finding,
        file: real.get(finding.file) ?? finding.file,
      }));
  });

const unusedFilesSchema = z.object({
  issues: z.array(
    z.object({
      file: z.string(),
      files: z.array(z.object({ name: z.string() })).optional(),
    }),
  ),
});

/**
 * The dead code of web/ (knip), in the whole repository: the Worker and the tests use exports of web/ too.
 * Svelte Doctor 0.4.4 has a rule for an unused file (`files`), but it does not read the list that knip 6.59 gives, so
 * the rule never fires. The check asks knip for it.
 */
const scanDeadCode = (root: string, files: readonly string[]) =>
  inTemp(async (temp) => {
    // Svelte Doctor says nothing when this optional dependency of it is missing.
    createRequire(
      join(ROOT, "node_modules/svelte-doctor/package.json"),
    ).resolve("knip/session");
    // knip skips the files that a .gitignore names, also when git has them.
    copy(
      files.filter((file) => !file.endsWith(".gitignore")),
      root,
      temp,
    );
    symlinkSync(join(ROOT, "node_modules"), join(temp, "node_modules"));
    writeFileSync(join(temp, "web", CANARY), CANARY_TEXT);
    writeFileSync(join(temp, "web", CANARY_FILE), "export {};\n");
    // knip starts at the main.ts of a package.
    const entries = entryPoints(files, (file) =>
      readFileSync(join(root, file), "utf8"),
    );
    appendFileSync(
      join(temp, "main.ts"),
      `\nimport { used } from "./web/svelteDoctorCanary";\nconsole.log(used);\n${entries.map((file) => `import "./${file}";\n`).join("")}`,
    );
    const [found, unused] = await Promise.all([
      doctor(temp, ["--no-lint"]),
      tool(temp, "knip/bin/knip.js", [
        ...["--files", "--reporter", "json", "--no-exit-code"],
        "--no-progress",
      ]),
    ]);
    const all = [
      ...found,
      ...parse(unusedFilesSchema, unused, "knip")
        .issues.filter((issue) => issue.files?.length)
        .map(({ file }) => ({
          rule: "files",
          file,
          line: 0,
          message: "Unused file: nothing imports it",
        })),
    ];
    expectKnown(all, `web/${CANARY}`, "exports");
    expectKnown(all, `web/${CANARY_FILE}`, "files");
    // With a later version of knip the rule can fire too: each file counts once.
    const once = new Map(
      all.map((f) => [f.rule === "files" ? f.file : f, f] as const),
    );
    return [...once.values()].filter(
      ({ file }) => file.startsWith("web/") && !isCanary(file),
    );
  });

// ---- The records

function readRecords(): Counts {
  const folder = join(ROOT, RECORDS);
  if (!existsSync(folder)) return {};
  return parseRecords(
    new Map(
      readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".json"))
        .map((name) => [name, readFileSync(join(folder, name), "utf8")]),
    ),
  );
}

const LOG_MARK = "svelte-doctor-record ";

/** The records as lines of a CI log, and back. Then `--lower --log <file>` needs no scan. */
export const toLog = (counts: Counts): string[] =>
  [...recordFiles(counts)].map(
    ([name, text]) => `${LOG_MARK}${name} ${JSON.stringify(JSON.parse(text))}`,
  );

export function fromLog(log: string): Counts {
  const found = [
    ...log.matchAll(
      new RegExp(`(?:^|\\s)${LOG_MARK}(\\S+\\.json) (\\{.*\\})\\s*$`, "gm"),
    ),
  ];
  if (!found.length)
    throw new Error(
      "the log has no Svelte Doctor counts: its record is exact, or the check did not run",
    );
  return parseRecords(new Map(found.map(([, name, text]) => [name!, text!])));
}

function writeRecords(counts: Counts) {
  const folder = join(ROOT, RECORDS);
  rmSync(folder, { recursive: true, force: true });
  for (const [name, text] of recordFiles(counts)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

/** The records of the base branch. null: the base branch does not have this check. */
function baseRecords(base: string): Counts | null {
  const list = (path: string) =>
    lines(git("ls-tree", "-r", "-z", "--name-only", base, "--", path));
  if (!list(SELF).length) return null;
  return parseRecords(
    new Map(
      list(RECORDS).map((path) => [
        path.slice(RECORDS.length + 1),
        git("show", `${base}:${path}`),
      ]),
    ),
  );
}

/** A commit's text of a file, or "" when it does not have the file. */
function fileAt(commit: string, path: string): string {
  const r = Bun.spawnSync(["git", "show", `${commit}:${path}`], { cwd: ROOT });
  return r.exitCode === 0 ? r.stdout.toString() : "";
}

/** True when this branch changes the scan itself: then the base branch's record is the only thing to compare with. */
function changesTool(base: string): boolean {
  const versions = (lock: string) =>
    lock.match(/^ *"(?:svelte-doctor|knip)": \[.*$/gm)?.join("\n");
  const lock = join(ROOT, "bun.lock");
  return (
    fileAt(base, SELF) !== readFileSync(join(ROOT, SELF), "utf8") ||
    (existsSync(lock) &&
      versions(fileAt(base, "bun.lock")) !==
        versions(readFileSync(lock, "utf8")))
  );
}

/**
 * The commit to compare with, and the name of its branch for the messages.
 * - On a pull request and on main, CI has the merge commit and its parents: the first parent.
 * - On a manual run, CI has the branch's own last commits. The first parent is then a commit of the branch, which can
 *   have the finding already. So the merge base with main comes from GitHub: first the commits alone, to find it.
 */
function findBase(): { commit: string; name: string } {
  const { GITHUB_ACTIONS, GITHUB_EVENT_NAME, GITHUB_BASE_REF } = process.env;
  const ci = GITHUB_ACTIONS === "true";
  const rev = option("--base");
  const name =
    rev
      ?.replace(/^origin\//, "")
      .replace(/^([0-9a-f]{10})[0-9a-f]{30}$/, "$1") ??
    (GITHUB_BASE_REF || "main");
  try {
    if (rev || !ci)
      return {
        commit: git("merge-base", rev ?? "origin/main", "HEAD").trim(),
        name,
      };
    if (GITHUB_EVENT_NAME !== "workflow_dispatch")
      return { commit: git("rev-parse", "--verify", "HEAD^1").trim(), name };
    const head = git("rev-parse", "HEAD").trim();
    const url = git("remote", "get-url", "origin").trim();
    const temp = mkdtempSync(join(tmpdir(), "svelte-doctor-commits-"));
    try {
      git("init", "-q", "--bare", temp);
      const fetched = ["-C", temp, "fetch", "-q", "--no-tags"];
      git(...fetched, "--filter=tree:0", url, "refs/heads/main:main", head);
      const commit = git("-C", temp, "merge-base", "main", head).trim();
      // A run on main itself: compare with the commit before.
      if (commit === head)
        return { commit: git("rev-parse", "--verify", "HEAD^1").trim(), name };
      git("fetch", "-q", "--no-tags", "--depth=1", "origin", commit);
      return { commit, name };
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  } catch (error) {
    throw new Error(
      `The check needs the commit of ${name} that this branch starts from, and this clone does not have it. Run \`git fetch --unshallow origin main\` (or \`git fetch origin main\` when the clone is not shallow), then run the check again.\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Runs `use` with the files of a commit in a temporary folder. */
const withTree = <T>(
  commit: string,
  use: (tree: string, files: string[]) => Promise<T>,
) =>
  inTemp(async (temp) => {
    const tree = join(temp, "tree");
    mkdirSync(tree);
    git("archive", "-o", join(temp, "tree.tar"), commit);
    const tar = Bun.spawnSync(["tar", "-xf", "../tree.tar"], {
      cwd: tree,
      stderr: "pipe",
    });
    if (tar.exitCode !== 0) throw new Error(`tar: ${tar.stderr.toString()}`);
    const files = lines(
      git("ls-tree", "-r", "-z", "--name-only", commit),
    ).filter((file) => isFile(join(tree, file)));
    return use(tree, files);
  });

/** The files that this branch renames: old path → new path. */
function findRenames(base: string): Map<string, string> {
  const renamed = lines(
    git(
      ...["diff", "-z", "--name-status", "-M", "-l0", "--diff-filter=R"],
      ...[base, "--", "web"],
    ),
  );
  const renames = new Map<string, string>();
  for (let i = 0; i + 2 < renamed.length; i += 3)
    renames.set(renamed[i + 1]!, renamed[i + 2]!);
  return renames;
}

const total = (counts: Counts) =>
  Object.values(counts)
    .flatMap((rules) => Object.values(rules))
    .reduce((n, m) => n + m, 0);

/** The line of a dead export: knip's line does not reach the report. */
function lineOf({ file, line, message }: Finding): number {
  const name = /^Unused .*export: ([\w$]+)$|^Unused type: ([\w$]+)$/.exec(
    message,
  );
  const word = name?.[1] ?? name?.[2];
  if (line || !word) return line || 1;
  const text = readFileSync(join(ROOT, file), "utf8").split("\n");
  const has = new RegExp(`(?<![\\w$])${word.replaceAll("$", "\\$")}(?![\\w$])`);
  const at = text.findIndex((l) => /\bexport\b/.test(l) && has.test(l));
  return (at < 0 ? text.findIndex((l) => has.test(l)) : at) + 1 || 1;
}

// What to write, for the rules that are often wrong on our code or that have bad advice of their own.
const ADVICE: Record<string, string> = {
  exports: "Remove `export`. If nothing in the file uses it, remove the code.",
  files: "Delete the file, or import it where it is needed.",
  "prop-mutation":
    "`!name` counts as a write. If that is all, use `const props: Props = $props();` and `!props.name`.",
  "no-untrack-misuse":
    "If the `untrack` is necessary, keep it and put the read in a function with a name: `untrack(() => sayNotice(notice))`.",
  "no-unnecessary-derived-dependency":
    "Do not use a plain `const`: the value then never changes. Use `$derived(props.email)` with `const props: Props = $props();`, or `$derived.by(() => email)`.",
  "no-unnecessary-state":
    "The tool does not see a write by `bind:value` or `bind:this`. There, use `$state.raw(…)`. But if `bind:` writes a field of an object, make one state for each field. If nothing writes the value, use a `const`.",
  "no-deep-derived-chain":
    "Put the cheap steps (a comparison, a field, a text) in one pure function in a .ts file. Do not repeat costly work: all the steps in one function run again at each change. Keep the `$derived` of a slow step, or of a value that an `$effect` reads, and move the last steps to a child component.",
  "component-render-cost":
    "The limit is 11: 3 for each `$derived`, 2 for each `$effect`, 4 for a list operation near a `$derived`. Move one subject, with its `$derived` and `$effect`, to a child component or a .svelte.ts file. Do not change a `$derived` with costly work into a function: it then runs at each read.",
};
ADVICE["unused-function-export"] = ADVICE.types = ADVICE.exports!;

const printAdvice = (rule: string) => {
  if (ADVICE[rule]) console.error(`  What to write: ${ADVICE[rule]}`);
};

const printFindings = (findings: readonly Finding[]) =>
  findings.forEach((finding) =>
    console.error(
      `  ${finding.file}:${lineOf(finding)}  ${finding.rule}  ${finding.message}`,
    ),
  );

// bun scripts/svelte-doctor-check.ts [--lower [--log <CI log>]] [--base <rev>] [--jobs <n>] [--timeout <seconds>]
async function main(): Promise<boolean> {
  const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
  const paths = listPaths();
  const files = paths.filter((file) => isFile(join(ROOT, file)));
  const links = paths.filter(
    (file) =>
      file.startsWith("web/") &&
      lstatSync(join(ROOT, file), { throwIfNoEntry: false })?.isSymbolicLink(),
  );
  const hidden = [
    ...suppressions(files, read),
    ...links.map(
      (file) => `${file}: a link, which Svelte Doctor does not read`,
    ),
  ];
  if (hidden.length) {
    console.error(
      `Every rule of Svelte Doctor is on for all of web/ (docs/workflow.md, "Svelte Doctor"). Remove:\n${hidden.map((line) => `  ${line}`).join("\n")}`,
    );
    return false;
  }
  const { commit: base, name } = findBase();
  const old = baseRecords(base);
  const jobs = Number(
    option("--jobs") ?? Math.min(4, Math.max(2, availableParallelism())),
  );
  const totals = (list: ReturnType<typeof higherTotals>, of: string) =>
    list.forEach(({ rule, count: n, limit }) =>
      console.error(`  ${rule}: ${n} (${of} ${limit})`),
    );

  if (process.argv.includes("--lower")) {
    const log = option("--log");
    const counts = log
      ? fromLog(readFileSync(log, "utf8"))
      : count([
          ...(await scanDeadCode(ROOT, files)),
          ...(await scanRules(ROOT, files, jobs)),
        ]);
    const higher = old ? higherTotals(counts, old) : [];
    if (higher.length) {
      console.error(
        `Not lowered: there are more findings than in the record on ${name}. Fix them first. To see the ones of this branch, run ${COMMAND}.`,
      );
      totals(higher, "record");
      return false;
    }
    writeRecords(counts);
    console.info(
      `Wrote ${total(counts)} findings to ${RECORDS}/. Commit the changed files.`,
    );
    return true;
  }

  // Read first: a bad record must not cost a scan.
  const records = readRecords();
  return withTree(base, async (tree, baseFiles) => {
    const known = new Set(baseFiles);
    const changed = new Set([
      ...lines(git("diff", "-z", "--name-only", "--no-renames", base)),
      ...files.filter((file) => !known.has(file)),
    ]);
    const renames = findRenames(base);
    // The rules scan only the files of the base that this branch changes: that is much faster, and the other files have
    // the same findings in the two trees. This is not true for a rule that reads more than one file, so a doubt (below)
    // asks for a scan of all the files. The record has no finding of such a rule, so the first one is a doubt.
    const some = baseFiles.filter(
      (file) => !/\.(?:svelte|[jt]s)$/.test(file) || changed.has(file),
    );
    const [deadCode, oldDeadCode, [rules, someRules]] = await Promise.all([
      scanDeadCode(ROOT, files),
      scanDeadCode(tree, baseFiles),
      (async () =>
        [
          await scanRules(ROOT, files, jobs),
          await scanRules(tree, some, jobs),
        ] as const)(),
    ]);
    const findings = [...rules, ...deadCode];
    const counts = count(findings);
    const newIn = (oldRules: Finding[]) =>
      added(
        counts,
        moveCounts(count([...oldRules, ...oldDeadCode]), renames),
        known,
      );
    const over = higherTotals(counts, records);
    const differs = compare(counts, records);
    if (
      process.env.GITHUB_ACTIONS &&
      (differs.higher.length || differs.lower.length)
    )
      console.info(
        `The counts, for "--lower --log <this log>":\n${toLog(counts).join("\n")}\n`,
      );
    const raised = old ? higherTotals(records, old) : [];
    let fresh = newIn([
      ...rules.filter(({ file }) => !changed.has(file)),
      ...someRules.filter(({ file }) => changed.has(file)),
    ]);
    if (fresh.length || over.length)
      fresh = newIn(await scanRules(tree, baseFiles, jobs));

    if (fresh.length) {
      console.error("New Svelte Doctor findings. Fix them:");
      for (const { file, rule, count: n, limit } of fresh) {
        const folder = recordOf(file).replace(/\.json$/, "");
        console.error(
          known.has(file)
            ? `\n${file}  ${rule}: ${n} (${name} ${limit})`
            : `\n${file}  ${rule}: ${n} (a new file, and ${folder} has more of this rule than on ${name})`,
        );
        printFindings(
          findings.filter((f) => f.file === file && f.rule === rule),
        );
        if (!changed.has(file))
          console.error(
            "  You did not change this file. Your change removed the last use of this code, or it changed a file that this one needs.",
          );
        printAdvice(rule);
      }
      console.error(
        `\nThe check compares counts, so an old finding of the same rule can be in the list. Run it locally: ${COMMAND}\nIf the code is correct and the rule is wrong, see the clean forms in docs/workflow.md, "Svelte Doctor".`,
      );
    }
    // A total above the record that main has too is not from this change. But the record decides when it is the first one,
    // when this branch lowered it too far, and when this branch changes the tool: that finds the same in the two trees.
    const onMain = new Set(
      old && !changesTool(base)
        ? higherTotals(counts, old).map(({ rule }) => rule)
        : [],
    );
    for (const { rule } of old ? higherTotals(old, records) : [])
      onMain.delete(rule);
    const above = over.filter(({ rule }) => !onMain.has(rule));
    if (above.length && !fresh.length) {
      console.error(
        `\nMore findings than in ${RECORDS}/. This branch changes the record or the scan. Fix the findings, or write the record again: ${COMMAND} --lower`,
      );
      for (const { rule, count: n, limit } of above) {
        console.error(`\n${rule}: ${n} (record ${limit})`);
        printFindings(
          findings.filter(
            (f) =>
              f.rule === rule &&
              (counts[f.file]?.[rule] ?? 0) > (records[f.file]?.[rule] ?? 0),
          ),
        );
        printAdvice(rule);
      }
    }
    if (raised.length) {
      console.error(
        `\nA record only goes down. This one is higher than on ${name}. Write it again: ${COMMAND} --lower`,
      );
      totals(raised, name);
    }
    if (fresh.length || above.length || raised.length) return false;
    const left = total(counts);
    console.info(
      `svelte-doctor: ok. No count went up. ${left} known findings left.`,
    );
    for (const { rule, count: n, limit } of over)
      console.info(
        `${name} has more findings than the record: ${rule}: ${n} (record ${limit}). They are not from this change. Someone must fix them on ${name}.`,
      );
    if (!over.length && left < total(records))
      console.info(
        `The record has ${total(records)}. That is fine: you do not have to change it. To lower it: ${COMMAND} --lower`,
      );
    return true;
  });
}

if (import.meta.main) {
  try {
    if (!(await main())) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
