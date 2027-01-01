// scripts/svelte-doctor-check.ts itself, with git and Svelte Doctor, on the branches of a small repository. A file there
// has one "no-console" finding for each log. Run: bun run test:svelte-doctor (1 to 3 minutes). `bun test` does not run it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

describe("a pull request", () => {
  const CHAT = "web/features/chat";
  const SELF = "scripts/svelte-doctor-check.ts";
  const USES_TWO =
    'import { one, two } from "../web/lib/used";\nconsole.info(one, two);\n';
  const PACKAGE =
    '{"name":"t","type":"module","scripts":{"start":"bun src/server.ts"},"devDependencies":{"svelte":"5"}}';
  const logs = (n: number) =>
    Array.from({ length: n }, (_, i) => `console.log(${i});\n`).join("");
  let repo = "";
  let clones = "";
  const run = (...command: string[]) => runIn(repo, {}, ...command);
  const runIn = (
    cwd: string,
    env: Record<string, string>,
    ...command: string[]
  ) => {
    const r = Bun.spawnSync(command, {
      cwd,
      env: {
        ...process.env,
        GITHUB_ACTIONS: "false",
        GITHUB_BASE_REF: "",
        GITHUB_EVENT_NAME: "",
        ...env,
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    return {
      ok: r.exitCode === 0,
      text: r.stdout.toString() + r.stderr.toString(),
    };
  };
  const git = (...args: string[]) => {
    const identity = ["-c", "user.name=t", "-c", "user.email=t@localhost"];
    const r = run("git", ...identity, "-c", "commit.gpgsign=false", ...args);
    if (!r.ok) throw new Error(r.text);
  };
  /** A branch from main. `files`: the number of logs, or null to delete the file. */
  const branch = (
    name: string,
    files: Record<string, number | null>,
    texts: Record<string, string> = {},
    from = "main",
  ) => {
    git("checkout", "-qf", "-B", name, from);
    write(files);
    writeTexts(texts);
    git("add", "-A");
    git("commit", "-qm", name);
  };
  const write = (files: Record<string, number | null>) => {
    for (const [file, n] of Object.entries(files))
      if (n === null) rmSync(join(repo, file));
      else writeTexts({ [file]: logs(n) });
  };
  const writeTexts = (texts: Record<string, string>) => {
    for (const [file, text] of Object.entries(texts)) {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      writeFileSync(join(repo, file), text);
    }
  };
  const check = (...args: string[]) =>
    run("bun", SELF, "--base", "main", "--jobs", "2", ...args);

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "svelte-doctor-test-"));
    clones = `${repo}-clones`;
    const root = join(import.meta.dir, "..");
    mkdirSync(join(repo, "scripts"));
    copyFileSync(join(root, SELF), join(repo, SELF));
    symlinkSync(join(root, "node_modules"), join(repo, "node_modules"));
    writeFileSync(join(repo, ".gitignore"), "node_modules\n");
    writeFileSync(join(repo, "package.json"), PACKAGE);
    write({
      [`${CHAT}/a.ts`]: 4,
      [`${CHAT}/b.ts`]: 2,
      "web/features/home/h.ts": 3,
      "docs/a.md": 0,
    });
    writeTexts({
      "web/index.html": '<script type="module" src="./main.ts"></script>\n',
      "web/main.ts": 'import.meta.glob("./features/**/*.ts");\n',
      "web/lib/used.ts": "export const one = 1;\nexport const two = 2;\n",
      "src/server.ts": USES_TWO,
    });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("reset", "-q", "scripts");
    git("commit", "-qm", "before the check");
    expect(check("--lower").text).toContain("Wrote 9 findings");
    git("add", "-A");
    git("commit", "-qm", "the check");
  }, 600_000);
  afterAll(() => {
    for (const path of [repo, clones])
      rmSync(path, { recursive: true, force: true });
  });

  test("two that fix findings pass with the old record, and merge without a conflict", () => {
    branch("first", { [`${CHAT}/a.ts`]: 1 });
    const first = check();
    expect(first.text).toContain("you do not have to change it");
    expect(first.ok).toBe(true);
    branch("second", { [`${CHAT}/b.ts`]: 0 });
    expect(check().ok).toBe(true);
    git("merge", "-q", "--no-edit", "first");
    const merged = check();
    expect(merged.text).toContain("4 known findings left");
    expect(merged.ok).toBe(true);
  }, 600_000);

  test("one that raises a file fails, also when another file goes down", () => {
    branch("raise", { [`${CHAT}/a.ts`]: 0, [`${CHAT}/b.ts`]: 3 });
    const { ok, text } = check();
    expect(ok).toBe(false);
    expect(text).toContain(`${CHAT}/b.ts  no-console: 3 (main 2)`);
  }, 600_000);

  test("one that splits a file passes, and one finding more fails", () => {
    const split = { [`${CHAT}/a.ts`]: null, [`${CHAT}/parts/one.ts`]: 3 };
    branch("split", { ...split, [`${CHAT}/parts/two.ts`]: 1 });
    expect(check()).toMatchObject({ ok: true });
    branch("split-more", { ...split, [`${CHAT}/parts/two.ts`]: 2 });
    expect(check().text).toContain("features/chat has more of this rule");
  }, 600_000);

  test("a fix in another folder does not pay for a new file", () => {
    branch("distant", { "web/features/home/h.ts": 0, [`${CHAT}/new.ts`]: 1 });
    const { ok, text } = check();
    expect(ok).toBe(false);
    expect(text).toContain(`${CHAT}/new.ts  no-console: 1 (a new file`);
  }, 600_000);

  test("a fixed finding cannot come back, and a higher record does not help", () => {
    branch("fixed", { [`${CHAT}/a.ts`]: 1 });
    const back = { [`${CHAT}/a.ts`]: 2 };
    write(back);
    expect(run("bun", SELF, "--base", "fixed").text).toContain(
      `${CHAT}/a.ts  no-console: 2 (fixed 1)`,
    );
    branch("hand", { [`${CHAT}/a.ts`]: 5 });
    writeFileSync(
      join(repo, "scripts/data/svelte-doctor/features/chat.json"),
      JSON.stringify({
        [`${CHAT}/a.ts`]: { "no-console": 5 },
        [`${CHAT}/b.ts`]: { "no-console": 2 },
      }),
    );
    expect(check().text).toContain("A record only goes down");
    expect(check("--lower").text).toContain("Not lowered");
  }, 600_000);

  /** The checkout of CI: the last two commits only. */
  const clone = (name: string) => {
    const path = join(clones, name);
    rmSync(path, { recursive: true, force: true });
    git("clone", "-q", "--depth", "2", "-b", name, `file://${repo}`, path);
    symlinkSync(
      join(import.meta.dir, "../node_modules"),
      join(path, "node_modules"),
    );
    return (env: Record<string, string>) =>
      runIn(path, env, "bun", SELF, "--jobs", "2");
  };

  test("a manual run sees a finding of an earlier commit of the branch", () => {
    branch("manual", { [`${CHAT}/b.ts`]: 3 });
    for (const text of ["1\n", "2\n"]) {
      writeTexts({ "docs/a.md": text });
      git("commit", "-qam", "docs");
    }
    const { ok, text } = clone("manual")({
      GITHUB_ACTIONS: "true",
      GITHUB_EVENT_NAME: "workflow_dispatch",
    });
    expect(text).toContain(`${CHAT}/b.ts  no-console: 3 (main 2)`);
    expect(ok).toBe(false);
  }, 600_000);

  test("a clone without the base says what to do", () => {
    expect(clone("manual")({}).text).toContain(
      "git fetch --unshallow origin main",
    );
  }, 600_000);

  test("a main that is above the record does not stop the others", () => {
    branch("main-above", { [`${CHAT}/b.ts`]: 3 });
    const from = (name: string, files: Record<string, number>) => {
      branch(name, files, {}, "main-above");
      return run("bun", SELF, "--base", "main-above", "--jobs", "2");
    };
    const docs = from("docs", { "docs/a.md": 1 });
    expect(docs.text).toContain("no-console: 10 (record 9)");
    expect(docs.ok).toBe(true);
    const more = from("more", { "web/features/home/h.ts": 4 });
    expect(more.text).toContain("h.ts  no-console: 4 (main-above 3)");
    expect(more.ok).toBe(false);
    git("checkout", "-qf", "docs");
    rmSync(join(repo, "scripts/data"), { recursive: true });
    const gone = run("bun", SELF, "--base", "main-above", "--jobs", "2");
    expect(gone.ok).toBe(false);
  }, 600_000);

  test("dead code in a file that the branch does not touch: the file, the line, the rule and what to do", () => {
    branch(
      "server",
      {},
      {
        "src/server.ts":
          'import { one } from "../web/lib/used";\nconsole.info(one);\n',
      },
    );
    const { ok, text } = check();
    expect(ok).toBe(false);
    expect(text).toContain(
      "web/lib/used.ts:2  exports  Unused export: two\n  You did not change this file.",
    );
    expect(text).toContain("Remove `export`.");
  }, 600_000);

  test("a tool that hangs stops the check, with a message", () => {
    git("checkout", "-qf", "main");
    const { ok, text } = check("--timeout", "1");
    expect(ok).toBe(false);
    expect(text).toContain("did not end in 1 s");
  }, 600_000);

  test("a folder that the tool skips, a file that .gitignore names and an unused file", () => {
    const folders = ["build", "static", "dist", "coverage"];
    branch(
      "skipped",
      Object.fromEntries(folders.map((f) => [`${CHAT}/${f}/n.ts`, 1])),
      {
        ".gitignore": "node_modules\nweb/lib/used.ts\n",
        "web/lib/used.ts":
          "export const one = 1;\nexport const two = 2;\nexport const three = 3;\n",
        "web/lib/alone.ts": "export const alone = 1;\n",
      },
    );
    const { ok, text } = check();
    expect(ok).toBe(false);
    for (const folder of folders)
      expect(text).toContain(`${CHAT}/${folder}/n.ts:1  no-console`);
    expect(text).toContain("web/lib/used.ts:3  exports  Unused export: three");
    expect(text).toContain("web/lib/alone.ts:1  files  Unused file");
  }, 600_000);

  test("a link, a file type that the tool does not read, a canary's name and a patch of the tool", () => {
    branch(
      "hidden",
      { [`${CHAT}/n.mts`]: 1, "web/svelteDoctorCanary.ts": 1 },
      {
        "package.json": PACKAGE.replace(
          "{",
          '{"patchedDependencies":{"knip@6.59.0":"a.patch"},',
        ),
      },
    );
    symlinkSync("../../../src/server.ts", join(repo, CHAT, "link.ts"));
    const { ok, text } = check();
    expect(ok).toBe(false);
    for (const line of [
      `${CHAT}/link.ts: a link`,
      `${CHAT}/n.mts: Svelte Doctor does not read this type`,
      "web/svelteDoctorCanary.ts: the check uses this name",
      'package.json: "patchedDependencies" changes',
    ])
      expect(text).toContain(line);
  }, 600_000);
});
