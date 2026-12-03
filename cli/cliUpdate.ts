import { lstatSync, mkdirSync, readlinkSync, renameSync, symlinkSync } from "node:fs";
import { OLD_CLI, OLD_NPM_PACKAGE } from "../shared/legacy";

export const PKG = "@decocms/chat";

/**
 * How to update the deco-chat CLI that the room Claudes use (not the one inside the app), as commands to run in order.
 * `real` is the real path of `bin`. npm (or bun) when it installed it (its real path is in @decocms/chat or the old
 * package), else install.sh again from `origin` (install.sh's ~/.deco-chat/cli.mjs). The old package is removed first:
 * both own the old command. `pm` finds bun or npm; without it there is no update.
 *
 * It installs `version`, the version that the menu read from the registry, not `@latest`, and without the package
 * manager's cache. Right after a release, bun resolved `@latest` from its manifest cache and installed the same
 * version again, so the menu said "did not update" for more than an hour (1.10.4).
 */
export function cliUpdate(
  bin: string,
  real: string,
  version: string,
  pm: (cmd: "bun" | "npm") => string | undefined,
  origin: string,
): string[][] | undefined {
  const path = real.replace(/\\/g, "/");
  const old = path.includes(`/node_modules/${OLD_NPM_PACKAGE}/`);
  if (!old && !path.includes(`/node_modules/${PKG}/`)) return [["sh", "-c", installCommand(origin)]];
  // The package manager that installed it: npm would install a second copy that PATH does not reach.
  const bun = path.includes("/.bun/install/global/");
  const cmd = pm(bun ? "bun" : "npm");
  if (!cmd) return undefined;
  const spec = `${PKG}@${version || "latest"}`;
  const add = bun
    ? [cmd, "add", "-g", "--no-cache", spec]
    : [cmd, "i", "-g", "--prefer-online", spec];
  return old
    ? [
        bun
          ? [cmd, "remove", "-g", OLD_NPM_PACKAGE]
          : [cmd, "rm", "-g", OLD_NPM_PACKAGE],
        add,
      ]
    : [add];
}

/**
 * Whether `path` is a deco-chat that ships inside the menu bar app: in the macOS bundle (…/deco.chat.app/Contents/), in
 * one of `appDirs` (the folder the app runs its core from, DECO_CHAT_HERDR_DIR; the Linux AppImage's APPDIR), or
 * compiled into a binary (bun's /$bunfs/ or B:\~BUN\). It changes only with the app (setup.sh, a tray release).
 */
export function inApp(path: string, appDirs: string[]): boolean {
  const p = path.replace(/\\/g, "/");
  if (/\.app\/Contents\//.test(p) || /^(\/\$bunfs\/|[A-Za-z]:\/~BUN\/)/.test(p))
    return true;
  return appDirs.some((d) => {
    const dir = d.replace(/\\/g, "/").replace(/\/+$/, "");
    return !!dir && p.startsWith(`${dir}/`);
  });
}

/**
 * The person's deco-chat CLI (the one their Claudes and the plugin's hooks run): the first of `names` in `dirs` (PATH,
 * then where CLIs install) that exists and is not the app's own copy. `real` is the real path, or undefined when the
 * file does not exist. The app puts its own folder first on PATH, so a plain PATH lookup found the app's copy, and the
 * menu "updated" it with `update`, which cannot update it (Gimenes, 1.10.5 -> 1.10.6). Undefined when the app's copy is
 * the only one: it updates with the app.
 */
export function userCli(
  names: string[],
  dirs: string[],
  real: (path: string) => string | undefined,
  appDirs: string[],
): string | undefined {
  for (const name of names)
    for (const dir of dirs) {
      const bin = `${dir.replace(/[\\/]+$/, "")}/${name}`;
      const r = real(bin);
      if (r && !inApp(bin, appDirs) && !inApp(r, appDirs)) return bin;
    }
  return undefined;
}

/**
 * The macOS app that owns this CLI (owner, Dec 2026: "the tray talks only to its own binary, and updates with it"): the
 * bundle of `execPath` when it is deco.chat.app in ~/Applications (setup.sh) or /Applications (the .dmg), else "". A
 * compiled binary's execPath is its real path, also when it runs through a link (~/.local/bin/deco-chat). A dev build
 * (a chat-desktop checkout's target/…) owns nothing, and on Linux and Windows the person's own CLI (npm, bun, install.sh) stays the CLI.
 */
export function ownerApp(platform: string, execPath: string, home: string): string {
  if (platform !== "darwin") return "";
  const bundle = execPath.match(/^(.*\/deco\.chat\.app)\/Contents\/MacOS\/[^/]+$/)?.[1] ?? "";
  const home_ = home.replace(/\/+$/, "");
  return bundle === `${home_}/Applications/deco.chat.app` || bundle === "/Applications/deco.chat.app" ? bundle : "";
}

/**
 * Make ~/.local/bin/deco-chat and its old name links to `binary` (the app's own CLI), replacing a file or another link
 * there (install.sh's link, an older app). Returns the links it changed. Never throws.
 */
export function linkCli(binary: string, home: string): string[] {
  const dir = `${home.replace(/\/+$/, "")}/.local/bin`;
  const changed: string[] = [];
  for (const name of ["deco-chat", OLD_CLI]) {
    const link = `${dir}/${name}`;
    try {
      const st = lstatSync(link, { throwIfNoEntry: false });
      if (st?.isSymbolicLink() && readlinkSync(link) === binary) continue;
      if (st?.isDirectory()) continue;
      mkdirSync(dir, { recursive: true });
      // A new link next to it, then a rename over the old one: there is no moment with no deco-chat.
      const tmp = `${link}.deco-chat-${process.pid}`;
      symlinkSync(binary, tmp);
      renameSync(tmp, link);
      changed.push(link);
    } catch {}
  }
  return changed;
}

/**
 * The steps of the menu's "Instalar atualização", in order. When the app owns the CLI (macOS), only the app: its
 * binary is the CLI, so the CLI's version is always the app's. Elsewhere the person's CLI first, then the app.
 */
export function updateSteps(o: { appOwnsCli: boolean; cliBehind: boolean; appBehind: boolean }): ("cli" | "app")[] {
  return [...(!o.appOwnsCli && o.cliBehind ? (["cli"] as const) : []), ...(o.appBehind ? (["app"] as const) : [])];
}

/**
 * The shell command that updates the app: setup.sh again, from the server. It is saved to a file first, so a failed
 * download is a failure (with `curl | sh`, sh ran nothing and exited 0).
 */
export function setupCommand(origin: string): string {
  const url = `${origin.replace(/\/+$/, "")}/setup.sh`;
  return `f=$(mktemp) && curl -fsSL '${url.replace(/'/g, "")}' -o "$f" && sh "$f"; c=$?; rm -f "$f"; exit $c`;
}

/** Where "Instalar atualização" sends Windows (no setup.sh there): the download page of the session's deco.chat, which
 *  links the newest .msi from /api/tray/latest. Before Dec 2026 it was decocms/chat's tray-v release page; the app is
 *  released by decocms/chat-desktop now, so a link into one repo would break on the next move. */
export function downloadPage(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/download`;
}

/** The shell command that updates install.sh's own copy of the CLI: install.sh again, from the server, saved to a file
 *  first like setupCommand. */
export function installCommand(origin: string): string {
  const url = `${origin.replace(/\/+$/, "")}/install.sh`;
  return `f=$(mktemp) && curl -fsSL '${url.replace(/'/g, "")}' -o "$f" && sh "$f"; c=$?; rm -f "$f"; exit $c`;
}

/** How often the menu checks for a newer version without a click. /api/tray/latest has a 5-minute edge cache. */
export const UPDATE_CHECK_EVERY = 4 * 60 * 60_000;

/**
 * Runs `check` now and then each `every` ms, until the returned function stops it. A check that throws is given to
 * `fail` and the next tick tries again; a tick while a check still runs is skipped. The timer is unref'd, so it never
 * keeps the process alive. `timers` is for the tests.
 */
export function checkEvery(
  check: () => Promise<void>,
  fail: (e: unknown) => void,
  every = UPDATE_CHECK_EVERY,
  timers: { set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void } = {
    set: (fn, ms) => setInterval(fn, ms),
    clear: (t) => clearInterval(t as ReturnType<typeof setInterval>),
  },
): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await check(); } catch (e) { fail(e); } finally { busy = false; }
  };
  void tick();
  const timer = timers.set(() => void tick(), every);
  (timer as { unref?: () => void } | undefined)?.unref?.();
  return () => timers.clear(timer);
}
