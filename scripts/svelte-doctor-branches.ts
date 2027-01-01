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
  const logs = (n: number) =>
    Array.from({ length: n }, (_, i) => `console.log(${i});\n`).join("");
  let repo = "";
  const run = (...command: string[]) => {
    const r = Bun.spawnSync(command, {
      cwd: repo,
      env: { ...process.env, GITHUB_ACTIONS: "false" },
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
  const branch = (name: string, files: Record<string, number | null>) => {
    git("checkout", "-qf", "-B", name, "main");
    write(files);
    git("add", "-A");
    git("commit", "-qm", name);
  };
  const write = (files: Record<string, number | null>) => {
    for (const [file, n] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      if (n === null) rmSync(join(repo, file));
      else writeFileSync(join(repo, file), logs(n));
    }
  };
  const check = (...args: string[]) =>
    run("bun", SELF, "--base", "main", "--jobs", "2", ...args);

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "svelte-doctor-test-"));
    const root = join(import.meta.dir, "..");
    mkdirSync(join(repo, "scripts"));
    copyFileSync(join(root, SELF), join(repo, SELF));
    symlinkSync(join(root, "node_modules"), join(repo, "node_modules"));
    writeFileSync(join(repo, ".gitignore"), "node_modules\n");
    writeFileSync(
      join(repo, "package.json"),
      '{"name":"t","type":"module","devDependencies":{"svelte":"5"}}',
    );
    write({
      [`${CHAT}/a.ts`]: 4,
      [`${CHAT}/b.ts`]: 2,
      "web/features/home/h.ts": 3,
    });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("reset", "-q", "scripts");
    git("commit", "-qm", "before the check");
    expect(check("--lower").text).toContain("Wrote 9 findings");
    git("add", "-A");
    git("commit", "-qm", "the check");
  }, 120_000);
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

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
  }, 120_000);

  test("one that raises a file fails, also when another file goes down", () => {
    branch("raise", { [`${CHAT}/a.ts`]: 0, [`${CHAT}/b.ts`]: 3 });
    const { ok, text } = check();
    expect(ok).toBe(false);
    expect(text).toContain(`${CHAT}/b.ts  no-console: 3 (main 2)`);
  }, 120_000);

  test("one that splits a file passes, and one finding more fails", () => {
    const split = { [`${CHAT}/a.ts`]: null, [`${CHAT}/parts/one.ts`]: 3 };
    branch("split", { ...split, [`${CHAT}/parts/two.ts`]: 1 });
    expect(check()).toMatchObject({ ok: true });
    branch("split-more", { ...split, [`${CHAT}/parts/two.ts`]: 2 });
    expect(check().text).toContain("features/chat has more of this rule");
  }, 120_000);

  test("a fix in another folder does not pay for a new file", () => {
    branch("distant", { "web/features/home/h.ts": 0, [`${CHAT}/new.ts`]: 1 });
    const { ok, text } = check();
    expect(ok).toBe(false);
    expect(text).toContain(`${CHAT}/new.ts  no-console: 1 (a new file`);
  }, 120_000);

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
  }, 120_000);
});
