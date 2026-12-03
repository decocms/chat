// The deco-chat CLI inside the deco.chat app (cli/cliUpdate.ts): the app's copy, the macOS app that owns the CLI, the
// ~/.local/bin links. The app updates itself (decocms/chat-desktop src/app_update.rs): the CLI has no update code.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inApp, linkCli, ownerApp } from "../cli/cliUpdate";
import { OLD_CLI } from "../shared/legacy";

const APP = "/Users/ana/Applications/deco.chat.app/Contents/MacOS";

test("the app's copy: in the macOS bundle, compiled, or in the app's folder (Linux: the AppImage's APPDIR)", () => {
  expect(inApp(`${APP}/deco-chat`, [])).toBe(true);
  expect(inApp("/$bunfs/root/deco-chat", [])).toBe(true);
  expect(inApp("B:\\~BUN\\root\\deco-chat.exe", [])).toBe(true);
  expect(inApp("/tmp/.mount_decoXY/usr/bin/deco-chat", ["/tmp/.mount_decoXY"])).toBe(true);
  expect(inApp("/Users/ana/.bun/bin/deco-chat", [APP])).toBe(false);
  expect(inApp("/tmp/.mount_decoXYZ/deco-chat", ["/tmp/.mount_decoXY"])).toBe(false);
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
