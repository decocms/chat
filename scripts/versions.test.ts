import { describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  compareVersions,
  isVersion,
  PLACES,
  readVersions,
  versionProblem,
  writeVersion,
} from "./versions";

const repo = join(import.meta.dir, "..");

/** A copy of only the files that hold the version. */
function copy() {
  const root = mkdtempSync(join(tmpdir(), "versions-"));
  for (const file of new Set(PLACES.map((p) => p.file))) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(repo, file), join(root, file));
  }
  return root;
}

describe("versions", () => {
  test("every place in the repository has one version", () => {
    const found = readVersions(repo);
    expect(found.every((f) => f.version !== null)).toBe(true);
    expect(versionProblem(found)).toBeNull();
  });

  test("a different version fails with the file that differs", () => {
    const root = copy();
    const file = join(root, "tray/tauri.conf.json");
    const text = readFileSync(file, "utf8");
    writeFileSync(
      file,
      text.replace(/"version": "[^"]*"/, '"version": "0.0.1"'),
    );
    const problem = versionProblem(readVersions(root));
    expect(problem).toContain("0.0.1  tray/tauri.conf.json");
    expect(problem).toContain("bun run bump");
  });

  test("writeVersion writes each place that is not built", () => {
    const root = copy();
    writeVersion(root, "99.0.0");
    for (const f of readVersions(root))
      expect(f.version).toBe(
        f.built ? readVersions(repo)[0]!.version : "99.0.0",
      );
    // Cargo.lock: only the app's own entry changes, not a dependency with the same version.
    const lock = readFileSync(join(root, "tray/Cargo.lock"), "utf8");
    expect(lock.match(/version = "99\.0\.0"/g)?.length).toBe(1);
  });

  test("only x.y.z is a version, compared as numbers", () => {
    expect(isVersion("1.10.0")).toBe(true);
    expect(isVersion("1.10")).toBe(false);
    expect(isVersion("1.10.0-beta")).toBe(false);
    expect(compareVersions("0.26.0", "1.10.0")).toBe(-1);
    expect(compareVersions("0.1.10", "1.10.0")).toBe(-1);
    expect(compareVersions("1.9.1", "1.10.0")).toBe(-1);
    expect(compareVersions("1.10.0", "1.10.0")).toBe(0);
  });
});
