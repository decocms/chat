// Svelte Doctor on web/, with every rule, as a ratchet (docs/workflow.md, "Svelte Doctor").
// scripts/data/svelte-doctor/ records how many findings each file has for each rule. The check fails when a count is not
// its record: a higher count is a new finding, a lower one asks for a lower record (`--lower`). With no records left,
// each finding fails. A record never goes up: the check also compares the records with the base branch.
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

/** The base branch's records after the branch's renames (old path → new path): a moved file keeps its counts. */
export function moveCounts(
  counts: Counts,
  renames: ReadonlyMap<string, string>,
): Counts {
  const out: Counts = {};
  for (const [file, rules] of Object.entries(counts))
    out[renames.get(file) ?? file] = rules;
  return out;
}

/** A count above its record is new, except when the base branch allows it: then only the record is out of date. */
export function splitHigher(
  higher: readonly Difference[],
  base: Counts | null,
): { fresh: Difference[]; outdated: Difference[] } {
  const allowed = ({ file, rule, count: n }: Difference) =>
    n <= (base?.[file]?.[rule] ?? 0);
  return {
    fresh: higher.filter((difference) => !allowed(difference)),
    outdated: higher.filter(allowed),
  };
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
const CANARY_RULES = ["no-console", "exports"];

function git(...args: string[]): string {
  const r = Bun.spawnSync(["git", ...args], { cwd: ROOT, stderr: "pipe" });
  if (r.exitCode !== 0)
    throw new Error(
      `git ${args.join(" ")} failed: ${r.stderr.toString().trim()}`,
    );
  return r.stdout.toString();
}

/** The tracked and the new files, without the ignored ones, so that a local build does not change the result. */
const listFiles = () =>
  [
    ...new Set(git("ls-files", "-z", "-co", "--exclude-standard").split("\0")),
  ].filter(
    (file) =>
      file && lstatSync(join(ROOT, file), { throwIfNoEntry: false })?.isFile(),
  );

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

/**
 * Two scans, on copies in a temporary folder: Svelte Doctor writes its history next to what it scans, and needs a
 * package.json there.
 * - The rules, on web/ alone.
 * - The dead code (knip), on the whole repository: the Worker and the tests use exports of web/ too.
 */
async function scan(files: string[], jobs: number): Promise<Finding[]> {
  // Svelte Doctor says nothing when this optional dependency of it is missing.
  createRequire(join(ROOT, "node_modules/svelte-doctor/package.json")).resolve(
    "knip/session",
  );
  const temp = mkdtempSync(join(tmpdir(), "svelte-doctor-"));
  try {
    const web = join(temp, "web");
    const repo = join(temp, "repo");
    const sources = files
      .filter((file) => file.startsWith("web/"))
      .map((file) => file.slice("web/".length));
    copy(sources, join(ROOT, "web"), web);
    copy(["package.json"], ROOT, web);
    writeFileSync(join(web, CANARY), CANARY_TEXT);
    copy(files, ROOT, repo);
    symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"));
    writeFileSync(join(repo, "web", CANARY), CANARY_TEXT);
    // knip starts at the main.ts of a package.
    writeFileSync(
      join(repo, "main.ts"),
      `import { used } from "./web/svelteDoctorCanary";\nconsole.log(used);\n`,
    );
    const deadCode = await doctor(repo, ["--no-lint"]);
    const rules = await doctor(web, ["--no-dead-code", "--jobs", String(jobs)]);
    const found = [
      ...rules.map((finding) => ({ ...finding, file: `web/${finding.file}` })),
      ...deadCode.filter(({ file }) => file.startsWith("web/")),
    ];
    const canary = found.filter(({ file }) => file === `web/${CANARY}`);
    for (const rule of CANARY_RULES)
      if (!canary.some((finding) => finding.rule === rule))
        throw new Error(
          `Svelte Doctor did not report the known "${rule}" finding: a part of its scan did not run.`,
        );
    return found.filter((finding) => !canary.includes(finding));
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

/** The records of the base branch, after this branch's renames. null: the base branch does not have this check. */
function baseRecords(base: string): Counts | null {
  const list = (path: string) =>
    git("ls-tree", "-r", "-z", "--name-only", base, "--", path)
      .split("\0")
      .filter(Boolean);
  if (!list(SELF).length) return null;
  const records = parseRecords(
    new Map(
      list(RECORDS).map((path) => [
        path.slice(RECORDS.length + 1),
        git("show", `${base}:${path}`),
      ]),
    ),
  );
  const renamed = git(
    ...["diff", "-z", "--name-status", "-M", "-l0", "--diff-filter=R"],
    ...[base, "--", "web"],
  ).split("\0");
  const renames = new Map<string, string>();
  for (let i = 0; i + 2 < renamed.length; i += 3)
    renames.set(renamed[i + 1]!, renamed[i + 2]!);
  return moveCounts(records, renames);
}

const total = (counts: Counts) =>
  Object.values(counts)
    .flatMap((rules) => Object.values(rules))
    .reduce((sum, n) => sum + n, 0);

function printHigher(higher: Difference[], findings: Finding[], of: string) {
  for (const { file, rule, count: n, limit } of higher) {
    console.error(`\n${file}  ${rule}: ${n} (${of} ${limit})`);
    for (const finding of findings)
      if (finding.file === file && finding.rule === rule)
        console.error(`  ${file}:${finding.line}  ${rule}  ${finding.message}`);
  }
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
  const base = baseRecords(git("merge-base", rev, "HEAD").trim());
  const lowering = process.argv.includes("--lower");
  // Read first: a bad record must not cost a scan.
  const records = lowering ? {} : readRecords();
  const jobs = Number(
    option("--jobs") ?? Math.min(4, Math.max(2, availableParallelism())),
  );
  const findings = await scan(files, jobs);
  const counts = count(findings);

  if (lowering) {
    const { higher } = compare(counts, base ?? counts);
    if (higher.length) {
      console.error(
        `Not lowered: these counts are higher than on ${rev}. Fix the findings. If you moved a file, \`git add\` it first.`,
      );
      printHigher(higher, findings, rev);
      return false;
    }
    writeRecords(counts);
    console.info(
      `Wrote ${total(counts)} findings to ${RECORDS}/. Commit the changed files.`,
    );
    return true;
  }

  const { higher, lower } = compare(counts, records);
  const { fresh, outdated } = splitHigher(higher, base);
  const stale = [...outdated, ...lower];
  // A stale record can be above the base branch too: lowering it is enough.
  const raised = (base ? compare(records, base).higher : []).filter(
    ({ file, rule }) => !lower.some((d) => d.file === file && d.rule === rule),
  );
  if (fresh.length) {
    console.error("New Svelte Doctor findings. Fix them:");
    printHigher(fresh, findings, "record");
    console.error(
      `\nThe record is a count, so an old finding of the same rule can be in the list. Run it locally: ${COMMAND}`,
    );
  }
  if (stale.length) {
    console.error(
      `\nThese records are not up to date: a finding is fixed, or a file moved. Write them again and commit them: ${COMMAND} --lower`,
    );
    for (const { file, rule, count: n, limit } of stale)
      console.error(`  ${file}  ${rule}: ${n} (record ${limit})`);
  }
  if (raised.length) {
    console.error(
      `\nA record only goes down. These are higher than on ${rev}. Fix the findings, then run: ${COMMAND} --lower`,
    );
    for (const { file, rule, count: n, limit } of raised)
      console.error(`  ${file}  ${rule}: ${n} (${rev} ${limit})`);
  }
  if (higher.length || lower.length || raised.length) return false;
  console.info(
    `svelte-doctor: ok (${total(counts)} known findings left in ${RECORDS}/)`,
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
