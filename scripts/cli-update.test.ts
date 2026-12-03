// The menu bar app's CLI update (cli/cliUpdate.ts): the commands it runs for each kind of install.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkEvery, cliUpdate, downloadPage, inApp, installCommand, linkCli, ownerApp, PKG, setupCommand, UPDATE_CHECK_EVERY, updateSteps, userCli } from "../cli/cliUpdate";
import { OLD_CLI, OLD_NPM_PACKAGE } from "../shared/legacy";

const O = "https://chat.decocms.com";
const pm = (cmd: "bun" | "npm") => `/usr/local/bin/${cmd}`;
const bunGlobal = (pkg: string) =>
  `/Users/ana/.bun/install/global/node_modules/${pkg}/cli/cli.mjs`;
const npmGlobal = (pkg: string) =>
  `/usr/local/lib/node_modules/${pkg}/cli/cli.mjs`;

test("bun install: the exact version, without bun's manifest cache", () => {
  expect(
    cliUpdate("/Users/ana/.bun/bin/deco-chat", bunGlobal(PKG), "1.10.5", pm, O),
  ).toEqual([
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
});

test("npm install: the exact version, with npm's cache checked online", () => {
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "1.10.5", pm, O),
  ).toEqual([
    ["/usr/local/bin/npm", "i", "-g", "--prefer-online", `${PKG}@1.10.5`],
  ]);
});

test("the old package is removed first, by the package manager that installed it", () => {
  expect(
    cliUpdate(
      "/Users/ana/.bun/bin/x",
      bunGlobal(OLD_NPM_PACKAGE),
      "1.10.5",
      pm,
      O,
    ),
  ).toEqual([
    ["/usr/local/bin/bun", "remove", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
  expect(
    cliUpdate("/usr/local/bin/x", npmGlobal(OLD_NPM_PACKAGE), "1.10.5", pm, O),
  ).toEqual([
    ["/usr/local/bin/npm", "rm", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/npm", "i", "-g", "--prefer-online", `${PKG}@1.10.5`],
  ]);
});

test("install.sh's own copy: install.sh again; no version, no package manager", () => {
  expect(
    cliUpdate(
      "/Users/ana/.deco-chat/bin/deco-chat",
      "/Users/ana/.deco-chat/cli.mjs",
      "1.10.5",
      pm,
      O,
    ),
  ).toEqual([["sh", "-c", installCommand(O)]]);
  expect(installCommand(`${O}/`)).toContain(`curl -fsSL '${O}/install.sh'`);
});

test("no package manager found: no update; no version read: latest", () => {
  expect(
    cliUpdate(
      "/usr/local/bin/deco-chat",
      npmGlobal(PKG),
      "1.10.5",
      () => undefined,
      O,
    ),
  ).toBeUndefined();
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "", pm, O)?.[0]?.at(-1),
  ).toBe(`${PKG}@latest`);
});

test("Windows paths", () => {
  expect(
    cliUpdate(
      "C:\\npm\\deco-chat.cmd",
      `C:\\Users\\ana\\AppData\\Roaming\\npm\\node_modules\\${PKG.replace("/", "\\")}\\cli\\cli.mjs`,
      "1.10.5",
      pm,
      O,
    )?.[0]?.slice(1),
  ).toEqual(["i", "-g", "--prefer-online", `${PKG}@1.10.5`]);
});

// Which CLI the menu updates: the person's (PATH, agent dirs), never the app's own copy.
const APP = "/Users/ana/Applications/deco.chat.app/Contents/MacOS";
const files = (map: Record<string, string>) => (p: string) => map[p];

test("the app's copy is first on PATH: the bun install after it is the CLI", () => {
  const real = files({
    [`${APP}/deco-chat`]: `${APP}/deco-chat`,
    "/Users/ana/.bun/bin/deco-chat": bunGlobal(PKG),
  });
  expect(
    userCli(["deco-chat"], [APP, "/usr/bin", "/Users/ana/.bun/bin"], real, [
      APP,
    ]),
  ).toBe("/Users/ana/.bun/bin/deco-chat");
  // Also without DECO_CHAT_HERDR_DIR: the bundle path says it.
  expect(userCli(["deco-chat"], [APP, "/Users/ana/.bun/bin"], real, [])).toBe(
    "/Users/ana/.bun/bin/deco-chat",
  );
});

test("a link on PATH to the app's copy is the app's copy", () => {
  const real = files({ "/usr/local/bin/deco-chat": `${APP}/deco-chat` });
  expect(userCli(["deco-chat"], ["/usr/local/bin"], real, [])).toBeUndefined();
});

test("only the app's copy: no CLI to update (it updates with the app)", () => {
  const real = files({ [`${APP}/deco-chat`]: `${APP}/deco-chat` });
  expect(userCli(["deco-chat"], [APP], real, [APP])).toBeUndefined();
  // Linux: the AppImage's folder (APPDIR) or the app's folder.
  expect(
    inApp("/tmp/.mount_decoXY/usr/bin/deco-chat", ["/tmp/.mount_decoXY"]),
  ).toBe(true);
  expect(inApp("/Users/ana/.bun/bin/deco-chat", [APP])).toBe(false);
});

test("deco-chat before the old name, in any folder", () => {
  const real = files({
    [`/usr/local/bin/${OLD_CLI}`]: `/usr/local/bin/${OLD_CLI}`,
    "/Users/ana/.bun/bin/deco-chat": bunGlobal(PKG),
  });
  expect(
    userCli(
      ["deco-chat", OLD_CLI],
      ["/usr/local/bin", "/Users/ana/.bun/bin"],
      real,
      [],
    ),
  ).toBe("/Users/ana/.bun/bin/deco-chat");
});

test("there is no update command: it prints the help, with the package-manager command, and exits 1", () => {
  const home = mkdtempSync(join(tmpdir(), "deco-chat-update-"));
  const r = spawnSync(
    process.execPath,
    [join(import.meta.dir, "..", "cli", "deco-chat.ts"), "update"],
    {
      env: { ...process.env, DECO_CHAT_HOME: home },
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  expect(r.status).toBe(1);
  expect(r.stdout).toContain("npm i -g @decocms/chat@latest");
  expect(r.stdout).not.toContain("deco-chat update");
});

// macOS: the app owns the CLI (its binary is deco-chat, through ~/.local/bin), and the menu updates only the app.
test("the macOS app in ~/Applications or /Applications owns the CLI; a dev build, Linux and Windows do not", () => {
  expect(ownerApp("darwin", `${APP}/deco-chat`, "/Users/ana")).toBe("/Users/ana/Applications/deco.chat.app");
  expect(ownerApp("darwin", "/Applications/deco.chat.app/Contents/MacOS/deco-chat", "/Users/ana/")).toBe("/Applications/deco.chat.app");
  expect(ownerApp("darwin", "/Users/ana/chat-desktop/target/deco.chat.app/Contents/MacOS/deco-chat", "/Users/ana")).toBe("");
  expect(ownerApp("darwin", "/Users/ana/.bun/bin/bun", "/Users/ana")).toBe("");
  expect(ownerApp("linux", `${APP}/deco-chat`, "/Users/ana")).toBe("");
});

test("menu update on macOS: only the app, never a CLI step", () => {
  expect(updateSteps({ appOwnsCli: true, cliBehind: true, appBehind: true })).toEqual(["app"]);
  expect(updateSteps({ appOwnsCli: true, cliBehind: true, appBehind: false })).toEqual([]);
  // Linux (the AppImage), or an app that does not own the CLI: the person's CLI first, then the app.
  expect(updateSteps({ appOwnsCli: false, cliBehind: true, appBehind: true })).toEqual(["cli", "app"]);
  expect(updateSteps({ appOwnsCli: false, cliBehind: false, appBehind: true })).toEqual(["app"]);
});

test("the app links ~/.local/bin/deco-chat and the old name to its binary, over install.sh's link", () => {
  const home = mkdtempSync(join(tmpdir(), "deco-chat-links-"));
  const bin = `${home}/Applications/deco.chat.app/Contents/MacOS/deco-chat`;
  mkdirSync(`${home}/.local/bin`, { recursive: true });
  symlinkSync(`${home}/.deco-chat/bin/deco-chat`, `${home}/.local/bin/deco-chat`);
  writeFileSync(`${home}/.local/bin/${OLD_CLI}`, "#!/bin/sh\n");
  expect(linkCli(bin, home)).toEqual([`${home}/.local/bin/deco-chat`, `${home}/.local/bin/${OLD_CLI}`]);
  expect(readlinkSync(`${home}/.local/bin/deco-chat`)).toBe(bin);
  expect(readlinkSync(`${home}/.local/bin/${OLD_CLI}`)).toBe(bin);
  // Already linked: nothing changes. No ~/.local/bin yet: it is made.
  expect(linkCli(bin, home)).toEqual([]);
  const fresh = mkdtempSync(join(tmpdir(), "deco-chat-links-"));
  expect(linkCli(bin, fresh)).toHaveLength(2);
  expect(readlinkSync(`${fresh}/.local/bin/deco-chat`)).toBe(bin);
});

test("the app update runs setup.sh from a file: a failed download fails", () => {
  const r = spawnSync("sh", ["-c", setupCommand("http://127.0.0.1:9")], { encoding: "utf8", timeout: 30_000 });
  expect(r.status).not.toBe(0);
  expect(setupCommand("https://chat.decocms.com/")).toContain("'https://chat.decocms.com/setup.sh'");
});

// The menu's check without a click (checkEvery): now, then every 4 h, with fake timers.
const fakeTimers = () => {
  const t = { fn: undefined as (() => void) | undefined, ms: 0, cleared: false, unref: false };
  const timers = {
    set: (fn: () => void, ms: number) => { t.fn = fn; t.ms = ms; return { unref: () => { t.unref = true; } }; },
    clear: () => { t.cleared = true; },
  };
  return { t, timers };
};
const settle = () => new Promise((r) => setTimeout(r, 0));

test("checkEvery: checks at once and every 4 h, on an unref'd timer, until stopped", async () => {
  const { t, timers } = fakeTimers();
  let runs = 0;
  const stop = checkEvery(async () => { runs++; }, () => {}, undefined, timers);
  await settle();
  expect(runs).toBe(1);
  expect(t.ms).toBe(UPDATE_CHECK_EVERY);
  expect(UPDATE_CHECK_EVERY).toBe(4 * 60 * 60_000);
  expect(t.unref).toBe(true);
  t.fn!();
  await settle();
  t.fn!();
  await settle();
  expect(runs).toBe(3);
  stop();
  expect(t.cleared).toBe(true);
});

test("checkEvery: a failed check is reported and the next tick tries again", async () => {
  const { t, timers } = fakeTimers();
  const failed: unknown[] = [];
  let runs = 0;
  checkEvery(async () => { runs++; if (runs === 1) throw new Error("offline"); }, (e) => failed.push(e), 1000, timers);
  await settle();
  expect(failed.map((e) => (e as Error).message)).toEqual(["offline"]);
  t.fn!();
  await settle();
  expect(runs).toBe(2);
  expect(failed.length).toBe(1);
});

test("checkEvery: a tick while a check still runs is skipped", async () => {
  const { t, timers } = fakeTimers();
  let runs = 0;
  let finish = () => {};
  checkEvery(() => { runs++; return new Promise<void>((r) => { finish = r; }); }, () => {}, 1000, timers);
  t.fn!();
  expect(runs).toBe(1);
  finish();
  await settle();
  t.fn!();
  expect(runs).toBe(2);
});

test("Windows' update opens the session's download page, not one repo's release page (the app moved to chat-desktop)", () => {
  expect(downloadPage("https://chat.decocms.com/")).toBe("https://chat.decocms.com/download");
  expect(downloadPage("http://127.0.0.1:8797")).toBe("http://127.0.0.1:8797/download");
  expect(downloadPage(O)).not.toContain("github.com");
});
