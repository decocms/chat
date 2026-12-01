// public/setup.sh, run with stub commands in a temporary home: on macOS the app's binary becomes the deco-chat CLI (links,
// PATH, a bun install removed), and a newest version that cannot be read stops the script with an error.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OLD_CLI } from "../shared/legacy";

const SETUP = join(import.meta.dir, "..", "public", "setup.sh");
const ORIGIN = "https://chat.example.test";

const script = (file: string, body: string) => {
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};

function machine(system: "Darwin" | "Linux", latest: "ok" | "fail") {
  const root = mkdtempSync(join(tmpdir(), "deco-chat-setup-"));
  const home = join(root, "home");
  const stub = join(root, "stub");
  const shellDir = join(root, "shell");
  const calls = join(root, "calls.log");
  for (const d of [home, stub, shellDir, join(home, ".deco-chat")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".deco-chat", "session.json"), JSON.stringify({ origin: ORIGIN }));
  // The app in its release archive: a deco-chat that answers --version.
  const app = join(root, "build", "deco.chat.app", "Contents", "MacOS");
  mkdirSync(app, { recursive: true });
  script(join(app, "deco-chat"), 'echo 9.9.9');
  // The app itself (chat-desktop's binary since Dec 2026; the Tauri shell deco-chat-tray before).
  script(join(app, "deco-chat-desktop"), "exit 0");
  const tarball = join(root, "app.tar.gz");
  spawnSync("tar", ["-czf", tarball, "-C", join(root, "build"), "deco.chat.app"]);
  // A bun install of the CLI that a login shell finds.
  const bunPkg = join(home, ".bun", "install", "global", "node_modules", "@decocms", "chat");
  mkdirSync(bunPkg, { recursive: true });
  writeFileSync(join(bunPkg, "cli.mjs"), "");
  mkdirSync(join(home, ".bun", "bin"), { recursive: true });
  for (const name of ["deco-chat", OLD_CLI]) symlinkSync("../install/global/node_modules/@decocms/chat/cli.mjs", join(home, ".bun", "bin", name));
  const log = `echo "$(basename "$0") $*" >> "${calls}"`;
  script(join(stub, "uname"), `case "$1" in -s) echo ${system};; -m) echo ${system === "Darwin" ? "arm64" : "x86_64"};; esac`);
  script(
    join(stub, "curl"),
    `${log}
for a in "$@"; do last="$a"; done
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
case "$*" in
  *"${ORIGIN}/api/tray/latest"*) ${latest === "ok" ? `echo '{"version":"9.9.9","tag":"tray-v9.9.9","assets":{}}'` : "exit 22"};;
  *tray-v9.9.9/deco.chat-macos-aarch64.app.tar.gz*) cp "${tarball}" "$out";;
  *) exit 22;;
esac`,
  );
  script(
    join(stub, "bun"),
    `${log}
[ "$1 $2 $3" = "remove -g @decocms/chat" ] && rm -f "${home}/.bun/bin/deco-chat" "${home}/.bun/bin/${OLD_CLI}"
exit 0`,
  );
  for (const name of ["claude", "herdr", "launchctl", "open", "pkill", "xattr", "npm", "systemctl"]) script(join(stub, name), `${log}\nexit 0`);
  script(join(stub, "pgrep"), "exit 1");
  // Linux keeps the person's CLI.
  if (system === "Linux") script(join(stub, "deco-chat"), "echo 9.9.8");
  // The login shell: zsh by name, with bun's folder on PATH and no ~/.local/bin.
  script(join(shellDir, "zsh"), `[ "$1" = -ilc ] && PATH="${home}/.bun/bin:/usr/bin:/bin" exec /bin/sh -c "$2"`);
  const r = spawnSync(process.env.TEST_SH ?? "/bin/sh", [SETUP], {
    env: { HOME: home, PATH: `${stub}:/usr/bin:/bin`, SHELL: join(shellDir, "zsh"), DECO_CHAT_ORIGIN: ORIGIN },
    encoding: "utf8",
    timeout: 60_000,
  });
  const called = existsSync(calls) ? readFileSync(calls, "utf8") : "";
  return { r, home, called };
}

test("macOS: the app's binary is the CLI, linked in ~/.local/bin; the bun install is removed; PATH has ~/.local/bin", () => {
  const { r, home, called } = machine("Darwin", "ok");
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  const bin = join(home, "Applications", "deco.chat.app", "Contents", "MacOS", "deco-chat");
  expect(existsSync(bin)).toBe(true);
  expect(readlinkSync(join(home, ".local", "bin", "deco-chat"))).toBe(bin);
  expect(readlinkSync(join(home, ".local", "bin", OLD_CLI))).toBe(bin);
  expect(called).toContain("bun remove -g @decocms/chat");
  expect(existsSync(join(home, ".bun", "bin", "deco-chat"))).toBe(false);
  expect(readFileSync(join(home, ".zshrc"), "utf8")).toContain('export PATH="$HOME/.local/bin:$PATH"');
  // The app is installed from the version the server named, not from GitHub's API.
  expect(called).toContain(`${ORIGIN}/api/tray/latest`);
  expect(called).not.toContain("api.github.com");
  expect(called).toContain("launchctl bootstrap");
  // At login the app starts in the menu bar only; the old app is stopped by its folder, whatever its executable's name.
  const agent = readFileSync(join(home, "Library", "LaunchAgents", "com.decochat.tray.plist"), "utf8");
  expect(agent).toContain("<string>--args</string><string>--menu-bar</string>");
  expect(called).toContain(`pkill -a -f ${join(home, "Applications", "deco.chat.app", "Contents", "MacOS")}/`);
  expect(existsSync(join(home, "Applications", "deco.chat.app", "Contents", "MacOS", "deco-chat-desktop"))).toBe(true);
  expect(r.stdout).toContain("your rooms in a window");
});

test("macOS: no newest version: it stops with an error, before it touches the app", () => {
  const { r, home } = machine("Darwin", "fail");
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("Couldn't read the newest version of the deco.chat app");
  expect(r.stdout).not.toContain("skipped");
  expect(existsSync(join(home, "Applications", "deco.chat.app"))).toBe(false);
  expect(existsSync(join(home, ".bun", "bin", "deco-chat"))).toBe(true);
});

test("Linux: no newest version: it stops with an error, and the person's CLI stays", () => {
  const { r, home, called } = machine("Linux", "fail");
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("Couldn't read the newest version of the deco.chat app");
  expect(called).not.toContain("bun remove");
  expect(existsSync(join(home, ".bun", "bin", "deco-chat"))).toBe(true);
});
