// Svelte Doctor on web/, with every rule, as a ratchet (docs/workflow.md, "Svelte Doctor").
// The check scans this tree and the base branch's tree with the same tool, and fails when a count goes up: for each file
// and rule, or for the folder when the file is new. scripts/data/svelte-doctor/ records what is left. It never goes up,
// and with no records left each finding fails.
import {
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
    if (name === "package.json" && !file.includes("/")) {
      const manifest = z
        .record(z.string(), z.unknown())
        .parse(JSON.parse(read(file)));
      for (const key of ["svelte-doctor", "knip"])
        if (key in manifest) out.push(`${file}: the "${key}" key`);
    }
    if (!file.startsWith("web/") || !/\.(?:svelte|[jt]s|css|html)$/.test(name))
      continue;
    read(file)
      .split("\n")
      .forEach((line, i) => {
        // knip does not report an export with one of these JSDoc tags.
        const found =
          /svelte-doctor-ignore/.exec(line) ??
          /^\s*(?:\/\*\*|\*).*?(@(?:public|beta|alias)\b)/.exec(line);
        if (found) out.push(`${file}:${i + 1}: ${found[1] ?? found[0]}`);
      });
  }
  return out;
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

// A file with one known finding for each of the two scans. A failed phase can look like a clean one: without the known
// findings the check fails.
const CANARY = "svelteDoctorCanary.ts";
const CANARY_TEXT =
  'export const used = 1;\nexport const unused = 2;\nconsole.log("canary");\n';
// Many rules run only when a component of the project uses runes. The scan of a part of web/ needs one too.
const CANARY_RUNES = "SvelteDoctorCanary.svelte";
const CANARY_RUNES_TEXT =
  '<script lang="ts">\n  const { a }: { a: string } = $props();\n</script>\n\n{a}\n';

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
const listFiles = () =>
  [
    ...new Set(lines(git("ls-files", "-z", "-co", "--exclude-standard"))),
  ].filter((file) => isFile(join(ROOT, file)));

function copy(files: readonly string[], from: string, to: string) {
  for (const file of files) {
    mkdirSync(dirname(join(to, file)), { recursive: true });
    copyFileSync(join(from, file), join(to, file));
  }
}

async function doctor(cwd: string, args: string[]): Promise<Finding[]> {
  const { PATH, HOME, NODE_OPTIONS } = process.env;
  const child = Bun.spawn(
    [
      "node",
      join(ROOT, "node_modules/svelte-doctor/dist/cli.mjs"),
      ...["check", ".", "--json", "--no-cache", "--fail-on", "never", ...args],
    ],
    // No token of the caller reaches the tool.
    {
      cwd,
      env: { PATH, HOME, NODE_OPTIONS, NO_COLOR: "1" },
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 900_000,
    },
  );
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  try {
    if (code !== 0) throw new Error(`exit code ${code}`);
    return reportSchema.parse(JSON.parse(out)).diagnostics;
  } catch (error) {
    throw new Error(
      `Svelte Doctor failed: ${error instanceof Error ? error.message : String(error)}\n${err}${out.slice(0, 2000)}`,
    );
  }
}

/** The findings of the rules and of the dead code. */
type Scan = { rules: Finding[]; deadCode: Finding[] };

/**
 * Two scans, on copies in a temporary folder: Svelte Doctor writes its history next to what it scans, and needs a
 * package.json there.
 * - The rules, on web/ alone, without the files in `skip`.
 * - The dead code (knip), on the whole repository: the Worker and the tests use exports of web/ too.
 */
async function scan(
  root: string,
  files: readonly string[],
  jobs: number,
  skip: ReadonlySet<string> = new Set(),
): Promise<Scan> {
  // Svelte Doctor says nothing when this optional dependency of it is missing.
  createRequire(join(ROOT, "node_modules/svelte-doctor/package.json")).resolve(
    "knip/session",
  );
  const temp = mkdtempSync(join(tmpdir(), "svelte-doctor-"));
  try {
    const web = join(temp, "web");
    const repo = join(temp, "repo");
    const sources = files
      .filter((file) => file.startsWith("web/") && !skip.has(file))
      .map((file) => file.slice("web/".length));
    copy(sources, join(root, "web"), web);
    copy(["package.json"], root, web);
    writeFileSync(join(web, CANARY), CANARY_TEXT);
    writeFileSync(join(web, CANARY_RUNES), CANARY_RUNES_TEXT);
    copy(files, root, repo);
    symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"));
    writeFileSync(join(repo, "web", CANARY), CANARY_TEXT);
    // knip starts at the main.ts of a package.
    writeFileSync(
      join(repo, "main.ts"),
      `import { used } from "./web/svelteDoctorCanary";\nconsole.log(used);\n`,
    );
    const known = (found: Finding[], file: string, rule: string) => {
      if (!found.some((f) => f.file === file && f.rule === rule))
        throw new Error(
          `Svelte Doctor did not report the known "${rule}" finding: a part of its scan did not run.`,
        );
    };
    const deadCode = await doctor(repo, ["--no-lint"]);
    known(deadCode, `web/${CANARY}`, "exports");
    const rules = await doctor(web, ["--no-dead-code", "--jobs", String(jobs)]);
    known(rules, CANARY, "no-console");
    return {
      rules: rules
        .filter(({ file }) => file !== CANARY && file !== CANARY_RUNES)
        .map((finding) => ({ ...finding, file: `web/${finding.file}` })),
      deadCode: deadCode.filter(
        ({ file }) => file.startsWith("web/") && file !== `web/${CANARY}`,
      ),
    };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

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

/**
 * The base branch's files, and what Svelte Doctor finds there. The tool is this branch's.
 * The rules scan only the files that this branch changes: that is much faster, and the other files have the findings that
 * they have in `head`. This is not true for a rule that reads more than one file. No such rule has a finding in the
 * record, so `higherTotals` catches its first one. The dead code scan reads everything.
 */
async function scanBase(
  base: string,
  jobs: number,
  head: Promise<Scan>,
): Promise<{ files: Set<string>; counts: Counts }> {
  const diff = (...args: string[]) =>
    lines(git("diff", "-z", ...args, base, "--", "web"));
  const changed = new Set(diff("--name-only", "--no-renames"));
  const temp = mkdtempSync(join(tmpdir(), "svelte-doctor-base-"));
  try {
    const tree = join(temp, "tree");
    mkdirSync(tree);
    git("archive", "-o", join(temp, "tree.tar"), base);
    const tar = Bun.spawnSync(["tar", "-xf", "../tree.tar"], {
      cwd: tree,
      stderr: "pipe",
    });
    if (tar.exitCode !== 0) throw new Error(`tar: ${tar.stderr.toString()}`);
    const files = lines(git("ls-tree", "-r", "-z", "--name-only", base)).filter(
      (file) => isFile(join(tree, file)),
    );
    const same = new Set(
      files.filter(
        (file) =>
          /^web\/.*\.(?:svelte|[jt]s)$/.test(file) && !changed.has(file),
      ),
    );
    const [old, now] = await Promise.all([scan(tree, files, jobs, same), head]);
    const renamed = diff("--name-status", "-M", "-l0", "--diff-filter=R");
    const renames = new Map<string, string>();
    for (let i = 0; i + 2 < renamed.length; i += 3)
      renames.set(renamed[i + 1]!, renamed[i + 2]!);
    const findings = [
      ...now.rules.filter(({ file }) => same.has(file)),
      ...old.rules,
      ...old.deadCode,
    ];
    return {
      files: new Set(files),
      counts: moveCounts(count(findings), renames),
    };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const total = (counts: Counts) =>
  Object.values(counts)
    .flatMap((rules) => Object.values(rules))
    .reduce((n, m) => n + m, 0);

function printTotals(totals: ReturnType<typeof higherTotals>, of: string) {
  for (const { rule, count: n, limit } of totals)
    console.error(`  ${rule}: ${n} (${of} ${limit})`);
}

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i < 0) return undefined;
  const value = process.argv[i + 1];
  if (!value) throw new Error(`${name} needs a value`);
  return value;
}

// bun scripts/svelte-doctor-check.ts [--lower] [--base <rev>] [--jobs <n>]
// --base: as in release-gate.ts. In CI the checkout has only the merge commit and its parents, so HEAD^1 is the base.
async function main(): Promise<boolean> {
  const files = listFiles();
  const hidden = suppressions(files, (path) =>
    readFileSync(join(ROOT, path), "utf8"),
  );
  if (hidden.length) {
    console.error(
      `Every rule of Svelte Doctor is on for all of web/ (docs/workflow.md, "Svelte Doctor"). Remove:\n${hidden.map((line) => `  ${line}`).join("\n")}`,
    );
    return false;
  }
  const rev =
    option("--base") ??
    (process.env.GITHUB_ACTIONS === "true" ? "HEAD^1" : "origin/main");
  const base = git("merge-base", rev, "HEAD").trim();
  const old = baseRecords(base);
  const jobs = Number(
    option("--jobs") ?? Math.min(4, Math.max(2, availableParallelism())),
  );

  if (process.argv.includes("--lower")) {
    const { rules, deadCode } = await scan(ROOT, files, jobs);
    const counts = count([...rules, ...deadCode]);
    const higher = old ? higherTotals(counts, old) : [];
    if (higher.length) {
      console.error(
        `Not lowered: there are more findings than in the record on ${rev}. Run ${COMMAND} to see the new ones, and fix them.`,
      );
      printTotals(higher, rev);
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
  const head = scan(ROOT, files, jobs);
  const [{ rules, deadCode }, before] = await Promise.all([
    head,
    scanBase(base, jobs, head),
  ]);
  const findings = [...rules, ...deadCode];
  const counts = count(findings);
  const fresh = added(counts, before.counts, before.files);
  const over = higherTotals(counts, records);
  const raised = old ? higherTotals(records, old) : [];
  if (fresh.length) {
    console.error("New Svelte Doctor findings. Fix them:");
    for (const { file, rule, count: n, limit } of fresh) {
      console.error(
        before.files.has(file)
          ? `\n${file}  ${rule}: ${n} (${rev} ${limit})`
          : `\n${file}  ${rule}: ${n} (a new file, and ${recordOf(file).replace(/\.json$/, "")} has more of this rule than on ${rev})`,
      );
      for (const finding of findings)
        if (finding.file === file && finding.rule === rule)
          console.error(`  ${file}:${finding.line}  ${finding.message}`);
    }
    console.error(
      `\nThe check compares counts, so an old finding of the same rule can be in the list. Run it locally: ${COMMAND}`,
    );
  }
  if (over.length) {
    console.error(
      `\nMore findings than in ${RECORDS}/. Fix them. If you edited the record, write it again: ${COMMAND} --lower`,
    );
    printTotals(over, "record");
  }
  if (raised.length) {
    console.error(
      `\nA record only goes down. This one is higher than on ${rev}. Write it again: ${COMMAND} --lower`,
    );
    printTotals(raised, rev);
  }
  if (fresh.length || over.length || raised.length) return false;
  const left = total(counts);
  console.info(
    `svelte-doctor: ok. No count went up. ${left} known findings left (${rev} ${total(before.counts)}).`,
  );
  if (left < total(records))
    console.info(
      `The record has ${total(records)}. That is fine: you do not have to change it. To lower it: ${COMMAND} --lower`,
    );
  return true;
}

if (import.meta.main) {
  try {
    if (!(await main())) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
