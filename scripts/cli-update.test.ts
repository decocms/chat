// The menu bar app's CLI update (cli/cliUpdate.ts): the commands it runs for each kind of install.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cliUpdate, inApp, linkCli, notUpdated, ownerApp, PKG, setupCommand, updateSteps, userCli } from "../cli/cliUpdate";
import { OLD_CLI, OLD_NPM_PACKAGE } from "../shared/legacy";

const pm = (cmd: "bun" | "npm") => `/usr/local/bin/${cmd}`;
const bunGlobal = (pkg: string) =>
  `/Users/ana/.bun/install/global/node_modules/${pkg}/cli/cli.mjs`;
const npmGlobal = (pkg: string) =>
  `/usr/local/lib/node_modules/${pkg}/cli/cli.mjs`;

test("bun install: the exact version, without bun's manifest cache", () => {
  expect(
    cliUpdate("/Users/ana/.bun/bin/deco-chat", bunGlobal(PKG), "1.10.5", pm),
  ).toEqual([
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
});

test("npm install: the exact version, with npm's cache checked online", () => {
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "1.10.5", pm),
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
    ),
  ).toEqual([
    ["/usr/local/bin/bun", "remove", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
  expect(
    cliUpdate("/usr/local/bin/x", npmGlobal(OLD_NPM_PACKAGE), "1.10.5", pm),
  ).toEqual([
    ["/usr/local/bin/npm", "rm", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/npm", "i", "-g", "--prefer-online", `${PKG}@1.10.5`],
  ]);
});

test("install.sh's own copy updates itself; no version, no package manager", () => {
  expect(
    cliUpdate(
      "/Users/ana/.deco-chat/bin/deco-chat",
      "/Users/ana/.deco-chat/cli.mjs",
      "1.10.5",
      pm,
    ),
  ).toEqual([["/Users/ana/.deco-chat/bin/deco-chat", "update"]]);
});

test("no package manager found: no update; no version read: latest", () => {
  expect(
    cliUpdate(
      "/usr/local/bin/deco-chat",
      npmGlobal(PKG),
      "1.10.5",
      () => undefined,
    ),
  ).toBeUndefined();
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "", pm)?.[0]?.at(-1),
  ).toBe(`${PKG}@latest`);
});

test("Windows paths", () => {
  expect(
    cliUpdate(
      "C:\\npm\\deco-chat.cmd",
      `C:\\Users\\ana\\AppData\\Roaming\\npm\\node_modules\\${PKG.replace("/", "\\")}\\cli\\cli.mjs`,
      "1.10.5",
      pm,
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

test("update from a copy it cannot update: what it says", () => {
  expect(notUpdated("file:///$bunfs/root/deco-chat")).toContain(
    "vem com o app deco.chat",
  );
  expect(notUpdated(`file://${bunGlobal(PKG)}`)).toContain(
    `bun add -g ${PKG}@latest`,
  );
  expect(notUpdated(`file://${npmGlobal(PKG)}`)).toContain(
    `npm i -g ${PKG}@latest`,
  );
});

test("update from a copy it cannot update exits 1", () => {
  // From the repo (not install.sh's folder), as from npm or bun: nothing is updated.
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
  expect(r.stderr).toContain("Nada foi atualizado");
});

// macOS: the app owns the CLI (its binary is deco-chat, through ~/.local/bin), and the menu updates only the app.
test("the macOS app in ~/Applications or /Applications owns the CLI; a dev build, Linux and Windows do not", () => {
  expect(ownerApp("darwin", `${APP}/deco-chat`, "/Users/ana")).toBe("/Users/ana/Applications/deco.chat.app");
  expect(ownerApp("darwin", "/Applications/deco.chat.app/Contents/MacOS/deco-chat", "/Users/ana/")).toBe("/Applications/deco.chat.app");
  expect(ownerApp("darwin", "/Users/ana/chat/tray/target/debug/bundle/macos/deco.chat.app/Contents/MacOS/deco-chat", "/Users/ana")).toBe("");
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
