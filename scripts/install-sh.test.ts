// public/install.sh with a stub curl, and node only in a folder that the deco.chat app's PATH does not have (nvm's): the
// shim must name node by its path, and must not write through a link to the app's binary (Dec 2026, both broke the app).
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const INSTALL = join(import.meta.dir, "..", "public", "install.sh");
const script = (file: string, body: string) => {
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};

test("install.sh's shim runs node by its path, and leaves the app's binary alone", () => {
  const root = mkdtempSync(join(tmpdir(), "deco-chat-install-"));
  const home = join(root, "home"), stub = join(root, "stub"), nvm = join(root, "nvm", "bin");
  for (const d of [stub, nvm, join(home, ".deco-chat", "bin")]) mkdirSync(d, { recursive: true });
  // curl writes a CLI; node prints its arguments.
  script(join(stub, "curl"), 'while [ $# -gt 0 ]; do [ "$1" = -o ] && { echo cli > "$2"; }; shift; done');
  script(join(nvm, "node"), 'echo "ran $*"');
  // The app's binary, linked from ~/.deco-chat/bin/deco-chat as on a Mac with the deco.chat app.
  const app = join(root, "deco.chat.app", "Contents", "MacOS");
  mkdirSync(app, { recursive: true });
  script(join(app, "deco-chat"), "echo app");
  symlinkSync(join(app, "deco-chat"), join(home, ".deco-chat", "bin", "deco-chat"));

  const env = { HOME: home, PATH: `${nvm}:${stub}:/usr/bin:/bin` };
  const r = spawnSync("/bin/sh", [INSTALL], { env, encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);

  const shim = join(home, ".deco-chat", "bin", "deco-chat");
  expect(lstatSync(shim).isSymbolicLink()).toBe(false);
  expect(readFileSync(join(app, "deco-chat"), "utf8")).toContain("echo app");
  // The app's PATH: no nvm.
  const run = spawnSync(shim, ["watch", "--menu"], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  expect(run.stderr).toBe("");
  expect(run.stdout.trim()).toBe(`ran ${join(home, ".deco-chat", "cli.mjs")} watch --menu`);
});
