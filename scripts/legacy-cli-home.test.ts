// The CLI's folder moves from ~/.vibebook to ~/.deco-chat (cli/legacy.ts, rename wave 2): safely, once, with a link
// left at the old name, and the old folder kept when anything fails.
import { expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addDecoChatCommand, resolveHome } from "../cli/legacy";

const home = () => mkdtempSync(join(tmpdir(), "dc-home-"));
const withOld = () => {
  const h = home();
  mkdirSync(join(h, ".vibebook", "bin"), { recursive: true });
  writeFileSync(join(h, ".vibebook", "session.json"), '{"origin":"x"}');
  return h;
};
const realFs = {
  lstat: (p: string) => {
    try {
      return lstatSync(p);
    } catch {
      return undefined;
    }
  },
  rename: renameSync,
  symlink: symlinkSync,
};

test("an old real folder moves to ~/.deco-chat and the old name links to it", () => {
  const h = withOld();
  expect(resolveHome(h)).toBe(join(h, ".deco-chat"));
  expect(lstatSync(join(h, ".deco-chat")).isDirectory()).toBe(true);
  expect(lstatSync(join(h, ".vibebook")).isSymbolicLink()).toBe(true);
  expect(readlinkSync(join(h, ".vibebook"))).toBe(join(h, ".deco-chat"));
  // A process that still uses the old path reads and writes the same files.
  expect(readFileSync(join(h, ".vibebook", "session.json"), "utf8")).toBe('{"origin":"x"}');
  writeFileSync(join(h, ".vibebook", "agents.json"), "{}");
  expect(existsSync(join(h, ".deco-chat", "agents.json"))).toBe(true);
  // The second run changes nothing.
  expect(resolveHome(h)).toBe(join(h, ".deco-chat"));
});

test("a new machine uses ~/.deco-chat and makes nothing", () => {
  const h = home();
  expect(resolveHome(h)).toBe(join(h, ".deco-chat"));
  expect(existsSync(join(h, ".deco-chat"))).toBe(false);
  expect(existsSync(join(h, ".vibebook"))).toBe(false);
});

test("~/.deco-chat already there: it wins, and a real ~/.vibebook beside it stays untouched", () => {
  const h = withOld();
  mkdirSync(join(h, ".deco-chat"));
  expect(resolveHome(h)).toBe(join(h, ".deco-chat"));
  expect(lstatSync(join(h, ".vibebook")).isDirectory()).toBe(true);
  expect(existsSync(join(h, ".vibebook", "session.json"))).toBe(true);
});

test("~/.deco-chat there and no ~/.vibebook (a move that stopped before its link): the link is made", () => {
  const h = home();
  mkdirSync(join(h, ".deco-chat"));
  expect(resolveHome(h)).toBe(join(h, ".deco-chat"));
  expect(lstatSync(join(h, ".vibebook")).isSymbolicLink()).toBe(true);
});

test("~/.vibebook that is a link (to another place) is used as it is", () => {
  const h = home();
  mkdirSync(join(h, "elsewhere"));
  symlinkSync(join(h, "elsewhere"), join(h, ".vibebook"));
  expect(resolveHome(h)).toBe(join(h, ".vibebook"));
  expect(existsSync(join(h, ".deco-chat"))).toBe(false);
});

test("the move fails (Windows: a file in it is open): the old folder stays in use", () => {
  const h = withOld();
  const fs = { ...realFs, rename: () => { throw Object.assign(new Error("busy"), { code: "EBUSY" }); } };
  expect(resolveHome(h, "win32", fs)).toBe(join(h, ".vibebook"));
  expect(lstatSync(join(h, ".vibebook")).isDirectory()).toBe(true);
  expect(existsSync(join(h, ".deco-chat"))).toBe(false);
});

test("the link fails (no permission): the folder moves back and the old one stays in use", () => {
  const h = withOld();
  const fs = { ...realFs, symlink: () => { throw Object.assign(new Error("perm"), { code: "EPERM" }); } };
  expect(resolveHome(h, "linux", fs)).toBe(join(h, ".vibebook"));
  expect(lstatSync(join(h, ".vibebook")).isDirectory()).toBe(true);
  expect(existsSync(join(h, ".vibebook", "session.json"))).toBe(true);
  expect(existsSync(join(h, ".deco-chat"))).toBe(false);
});

test("Windows links the old name with a junction (no admin rights needed)", () => {
  const h = withOld();
  const types: string[] = [];
  const fs = { ...realFs, symlink: (t: string, p: string, type: "dir" | "junction") => { types.push(type); symlinkSync(t, p); } };
  expect(resolveHome(h, "win32", fs)).toBe(join(h, ".deco-chat"));
  expect(types).toEqual(["junction"]);
});

test("an empty folder that an old process made again in the moment of the move is replaced by the link", () => {
  const h = withOld();
  const fs = {
    ...realFs,
    rename: (a: string, b: string) => {
      renameSync(a, b);
      mkdirSync(a); // an old CLI's mkdirSync(HOME) between the move and the link
    },
  };
  expect(resolveHome(h, "darwin", fs)).toBe(join(h, ".deco-chat"));
  expect(lstatSync(join(h, ".vibebook")).isSymbolicLink()).toBe(true);
});

test("CLIs that start at the same time end with one moved folder and one link", async () => {
  for (let round = 0; round < 3; round++) {
    const h = withOld();
    const script = `import { resolveHome } from ${JSON.stringify(join(import.meta.dir, "..", "cli", "legacy.ts"))}; process.stdout.write(resolveHome(${JSON.stringify(h)}));`;
    const runs = Array.from({ length: 8 }, () => Bun.spawn([process.execPath, "-e", script], { stdout: "pipe", stderr: "pipe" }));
    const outs = await Promise.all(runs.map((p) => new Response(p.stdout).text()));
    // Each one used a folder that works: the new one, or (a CLI that looked before the move) the old name, now a link.
    for (const o of outs) expect([join(h, ".deco-chat"), join(h, ".vibebook")]).toContain(o);
    expect(outs).toContain(join(h, ".deco-chat"));
    expect(lstatSync(join(h, ".deco-chat")).isDirectory()).toBe(true);
    expect(lstatSync(join(h, ".vibebook")).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(h, ".vibebook", "session.json"), "utf8")).toBe('{"origin":"x"}');
  }
});

test("install.sh's machine from before CLI 1.8.1 gets the deco-chat command beside vibebook", () => {
  const h = withOld();
  const dir = join(h, ".vibebook");
  writeFileSync(join(dir, "bin", "vibebook"), '#!/bin/sh\nexec node "x/cli.mjs" "$@"\n', { mode: 0o755 });
  mkdirSync(join(h, ".local", "bin"), { recursive: true });
  symlinkSync(join(dir, "bin", "vibebook"), join(h, ".local", "bin", "vibebook"));
  addDecoChatCommand(dir, h, "darwin");
  expect(readFileSync(join(dir, "bin", "deco-chat"), "utf8")).toBe(readFileSync(join(dir, "bin", "vibebook"), "utf8"));
  expect(lstatSync(join(dir, "bin", "deco-chat")).mode & 0o111).toBeTruthy();
  expect(readlinkSync(join(h, ".local", "bin", "deco-chat"))).toBe(join(dir, "bin", "deco-chat"));
});
