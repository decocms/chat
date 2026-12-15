// public/setup.sh, run with stub commands in a temporary home: on macOS the app's binary becomes the deco-chat CLI (links,
// PATH, a bun install removed), and a newest version that cannot be read stops the script with an error.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SETUP = join(import.meta.dir, "..", "public", "setup.sh");
const ORIGIN = "https://chat.example.test";

// Let the installer report its own timeout. Bun also needs time to prepare the temporary home and check the result.
const INSTALLER_TIMEOUT_MS = 60_000;
const SETUP_TEST_MS = INSTALLER_TIMEOUT_MS + 10_000;

// setup.sh hands pgrep and pkill the app's folder as a regular expression, its dots escaped.
const rx = (path: string) => path.replace(/[\][\\.*^$+?(){}|]/g, "\\$&");

const script = (file: string, body: string) => {
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};

type Place = { sysApp?: boolean; homeApp?: boolean; running?: "sys" | "home" | "both"; appEnv?: "sys" | "home"; sysLocked?: boolean; claude?: string };

/** The server's newest app: "ok" = this repo's tray-v9.9.9 with no links (an older answer), "desktop" = chat-desktop's
 *  v9.9.9 with the link of each file (Dec 2026 on), "fail" = no answer. */
const DESKTOP = "https://github.com/decocms/chat-desktop/releases/download/v9.9.9";
const latestJson = (latest: "ok" | "desktop") =>
  latest === "ok"
    ? '{"version":"9.9.9","tag":"tray-v9.9.9","assets":{}}'
    : JSON.stringify({
        version: "9.9.9",
        tag: "v9.9.9",
        assets: Object.fromEntries(["macos-aarch64.app.tar.gz", "macos-aarch64.dmg", "linux-x86_64.AppImage"].map((f) => [f, `${DESKTOP}/deco.chat-${f}`])),
      });

function machine(system: "Darwin" | "Linux", latest: "ok" | "desktop" | "fail", place: Place = {}) {
  const root = mkdtempSync(join(tmpdir(), "deco-chat-setup-"));
  // /Applications of this machine (DECO_CHAT_SYS_APPS), with an old app from the .dmg when sysApp.
  const sysApps = join(root, "Applications");
  mkdirSync(sysApps, { recursive: true });
  const home = join(root, "home");
  const stub = join(root, "stub");
  const shellDir = join(root, "shell");
  const calls = join(root, "calls.log");
  for (const d of [home, stub, shellDir, join(home, ".deco-chat")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".deco-chat", "session.json"), JSON.stringify({ origin: ORIGIN }));
  const sysApp = join(sysApps, "deco.chat.app");
  const homeApp = join(home, "Applications", "deco.chat.app");
  for (const [want, dir] of [[place.sysApp, sysApp], [place.homeApp, homeApp]] as const) {
    if (!want) continue;
    mkdirSync(join(dir, "Contents", "MacOS"), { recursive: true });
    writeFileSync(join(dir, "Contents", "old"), "");
  }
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
  for (const name of ["deco-chat"]) symlinkSync("../install/global/node_modules/@decocms/chat/cli.mjs", join(home, ".bun", "bin", name));
  const log = `echo "$(basename "$0") $*" >> "${calls}"`;
  script(join(stub, "uname"), `case "$1" in -s) echo ${system};; -m) echo ${system === "Darwin" ? "arm64" : "x86_64"};; esac`);
  script(
    join(stub, "curl"),
    `${log}
for a in "$@"; do last="$a"; done
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
case "$*" in
  *"${ORIGIN}/api/tray/latest"*) ${latest === "fail" ? "exit 22" : `echo '${latestJson(latest)}'`};;
  *"https://github.com/decocms/chat/releases/download/tray-v9.9.9/deco.chat-macos-aarch64.app.tar.gz"*) cp "${tarball}" "$out";;
  *"${DESKTOP}/deco.chat-macos-aarch64.app.tar.gz"*) cp "${tarball}" "$out";;
  *) exit 22;;
esac`,
  );
  script(
    join(stub, "bun"),
    `${log}
[ "$1 $2 $3" = "remove -g @decocms/chat" ] && rm -f "${home}/.bun/bin/deco-chat"
exit 0`,
  );
  for (const name of ["claude", "herdr", "launchctl", "open", "xattr", "npm", "systemctl"]) script(join(stub, name), `${log}\n${name === "claude" ? (place.claude ?? "") : ""}\nexit 0`);
  // pgrep: the running app answers only to the search for its folder (setup.sh picks the place by it).
  const runningDirs = place.running === "both" ? [sysApp, homeApp] : place.running === "sys" ? [sysApp] : place.running === "home" ? [homeApp] : [];
  const runningCases = runningDirs.map((d) => `*"${rx(d)}/Contents/MacOS/"*) [ -e "${root}/stopped" ] && exit 1; exit 0;;`).join(" ");
  script(join(stub, "pgrep"), runningCases ? `case "$*" in ${runningCases} esac\nexit 1` : "exit 1");
  script(join(stub, "pkill"), `${log}\ntouch "${root}/stopped"\nexit 0`);
  // Linux keeps the person's CLI.
  if (system === "Linux") script(join(stub, "deco-chat"), "echo 9.9.8");
  // The login shell: zsh by name, with bun's folder on PATH and no ~/.local/bin.
  script(join(shellDir, "zsh"), `[ "$1" = -ilc ] && PATH="${home}/.bun/bin:/usr/bin:/bin" exec /bin/sh -c "$2"`);
  // /Applications of an admin: this user cannot write it.
  if (place.sysLocked) chmodSync(sysApps, 0o555);
  const r = spawnSync(process.env.TEST_SH ?? "/bin/sh", [SETUP], {
    env: {
      HOME: home,
      PATH: `${stub}:/usr/bin:/bin`,
      SHELL: join(shellDir, "zsh"),
      DECO_CHAT_ORIGIN: ORIGIN,
      DECO_CHAT_SYS_APPS: sysApps,
      ...(place.appEnv ? { DECO_CHAT_APP: place.appEnv === "sys" ? sysApp : homeApp } : {}),
    },
    encoding: "utf8",
    timeout: INSTALLER_TIMEOUT_MS,
  });
  if (place.sysLocked) chmodSync(sysApps, 0o755);
  const called = existsSync(calls) ? readFileSync(calls, "utf8") : "";
  return { r, home, called, sysApp, homeApp };
}

test("macOS: the app's binary is the CLI, linked in ~/.local/bin; the bun install is removed; PATH has ~/.local/bin", () => {
  const { r, home, called } = machine("Darwin", "ok");
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  const bin = join(home, "Applications", "deco.chat.app", "Contents", "MacOS", "deco-chat");
  expect(existsSync(bin)).toBe(true);
  expect(readlinkSync(join(home, ".local", "bin", "deco-chat"))).toBe(bin);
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
  expect(called).toContain(`pkill -a -f ${rx(join(home, "Applications", "deco.chat.app"))}/Contents/MacOS/`);
  expect(existsSync(join(home, "Applications", "deco.chat.app", "Contents", "MacOS", "deco-chat-desktop"))).toBe(true);
  expect(r.stdout).toContain("your rooms in a window");
}, SETUP_TEST_MS);

test("macOS: a chat-desktop release (Dec 2026 on): the app comes from the server's link, not from decocms/chat", () => {
  const { r, home, called } = machine("Darwin", "desktop");
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  expect(called).toContain(`${DESKTOP}/deco.chat-macos-aarch64.app.tar.gz`);
  expect(called).not.toContain("decocms/chat/releases");
  expect(existsSync(join(home, "Applications", "deco.chat.app", "Contents", "MacOS", "deco-chat-desktop"))).toBe(true);
  expect(r.stdout).toContain("ok: deco.chat 9.9.9");
}, SETUP_TEST_MS);

test("macOS: no newest version: it stops with an error, before it touches the app", () => {
  const { r, home } = machine("Darwin", "fail");
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("Couldn't read the newest version of the deco.chat app");
  expect(r.stdout).not.toContain("skipped");
  expect(existsSync(join(home, "Applications", "deco.chat.app"))).toBe(false);
  expect(existsSync(join(home, ".bun", "bin", "deco-chat"))).toBe(true);
}, SETUP_TEST_MS);

test("Linux: no newest version: it stops with an error, and the person's CLI stays", () => {
  const { r, home, called } = machine("Linux", "fail");
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain("Couldn't read the newest version of the deco.chat app");
  expect(called).not.toContain("bun remove");
  expect(existsSync(join(home, ".bun", "bin", "deco-chat"))).toBe(true);
}, SETUP_TEST_MS);

// Thales, 2026-12-03: the app from the .dmg is in /Applications. "Instalar atualização" put the new app in ~/Applications
// and opened it beside the old one (two icons in the Dock); the old one kept running and offered the same update again.
const updated = (app: string) => existsSync(join(app, "Contents", "MacOS", "deco-chat-desktop")) && !existsSync(join(app, "Contents", "old"));

test("macOS: the app in /Applications (DECO_CHAT_APP) is replaced there, and no second copy goes to ~/Applications", () => {
  const { r, home, called, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true, running: "sys", appEnv: "sys" });
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  expect(updated(sysApp)).toBe(true);
  expect(existsSync(homeApp)).toBe(false);
  expect(called).toContain(`pkill -a -f ${rx(sysApp)}/Contents/MacOS/`);
  expect(called).toContain(`open ${sysApp}`);
  expect(readlinkSync(join(home, ".local", "bin", "deco-chat"))).toBe(join(sysApp, "Contents", "MacOS", "deco-chat"));
  expect(readFileSync(join(home, "Library", "LaunchAgents", "com.decochat.tray.plist"), "utf8")).toContain(`<string>${sysApp}</string>`);
  expect(r.stdout).not.toContain("is another deco-chat");
}, SETUP_TEST_MS);

test("macOS: an older app's menu (no DECO_CHAT_APP) that runs from /Applications updates it there, even with a copy in ~/Applications", () => {
  const { r, called, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true, homeApp: true, running: "sys" });
  expect(r.status).toBe(0);
  expect(updated(sysApp)).toBe(true);
  expect(updated(homeApp)).toBe(false);
  expect(called).toContain(`open ${sysApp}`);
  // The copy in the other place is stopped too: one app, one runner.
  expect(called).toContain(`pkill -a -f ${rx(homeApp)}/Contents/MacOS/`);
}, SETUP_TEST_MS);

test("macOS: only an app in /Applications, none running: it is updated there", () => {
  const { r, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true });
  expect(r.status).toBe(0);
  expect(updated(sysApp)).toBe(true);
  expect(existsSync(homeApp)).toBe(false);
}, SETUP_TEST_MS);

test("macOS: an app in ~/Applications stays there, also with an old one in /Applications", () => {
  const { r, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true, homeApp: true, running: "home", appEnv: "home" });
  expect(r.status).toBe(0);
  expect(updated(homeApp)).toBe(true);
  expect(updated(sysApp)).toBe(false);
}, SETUP_TEST_MS);

test("macOS: no DECO_CHAT_APP and both copies run: the one in /Applications (the .dmg) is updated", () => {
  const { r, called, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true, homeApp: true, running: "both" });
  expect(r.status).toBe(0);
  expect(updated(sysApp)).toBe(true);
  expect(updated(homeApp)).toBe(false);
  expect(called).toContain(`open ${sysApp}`);
}, SETUP_TEST_MS);

test("macOS: /Applications not writable: the app goes to ~/Applications, as before", () => {
  const { r, called, sysApp, homeApp } = machine("Darwin", "ok", { sysApp: true, running: "sys", appEnv: "sys", sysLocked: true });
  expect(r.status).toBe(0);
  expect(updated(homeApp)).toBe(true);
  expect(updated(sysApp)).toBe(false);
  expect(called).toContain(`open ${homeApp}`);
}, SETUP_TEST_MS);

// Gui, 2026-12-07: decocms/chat was added under its old marketplace name, so `marketplace add` did nothing, there was no
// marketplace deco-chat, the install failed and setup.sh stopped before it replaced the app ("Nova versão" did nothing).
const claudeStub = (mk: string, installOk: boolean) => `case "$*" in
  "plugin marketplace list --json") echo '[{"name":"aurabr","source":"github","repo":"decocms/chat-x"},{"name":"${mk}","source":"github","repo":"decocms/chat","installLocation":"/x"}]';;
  "plugin install deco-chat@${mk}") ${installOk ? "exit 0" : "exit 1"};;
  "plugin install "*) exit 1;;
  "plugin list") echo "  deco-chat@${mk}";;
esac`;

test("macOS: decocms/chat under another marketplace name: the plugin is installed from that name", () => {
  const { r, called } = machine("Darwin", "ok", { claude: claudeStub("oldname", true) });
  expect(r.status).toBe(0);
  expect(called).toContain("claude plugin install deco-chat@oldname");
  expect(called).not.toContain("deco-chat@deco-chat");
  expect(r.stdout).toContain("ok: deco-chat@oldname");
}, SETUP_TEST_MS);

test("macOS: decocms/chat as deco-chat: installed from deco-chat", () => {
  const { r, called } = machine("Darwin", "ok", { claude: claudeStub("deco-chat", true) });
  expect(r.status).toBe(0);
  expect(called).toContain("claude plugin install deco-chat@deco-chat");
}, SETUP_TEST_MS);

test("macOS: the plugin's install fails: a warning, and the app is still updated", () => {
  const { r, homeApp } = machine("Darwin", "ok", { claude: 'case "$*" in "plugin install"*) exit 1;; esac' });
  expect(r.status).toBe(0);
  expect(r.stdout).toContain("warning: couldn't install the deco-chat plugin. Run: claude plugin install deco-chat@deco-chat");
  expect(updated(homeApp)).toBe(true);
}, SETUP_TEST_MS);

test("macOS: the plugin is already installed and its install fails: ok, and the app is still updated", () => {
  const { r, homeApp } = machine("Darwin", "ok", { claude: claudeStub("oldname", false) });
  expect(r.status).toBe(0);
  expect(r.stdout).toContain("ok: deco-chat@oldname (already installed; its update failed)");
  expect(updated(homeApp)).toBe(true);
}, SETUP_TEST_MS);
