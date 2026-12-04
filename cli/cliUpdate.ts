// The deco-chat CLI inside the deco.chat app: whether a path is the app's copy, which macOS app owns this CLI, and the
// ~/.local/bin links to it. The app updates itself (decocms/chat-desktop src/app_update.rs): no update code here.
import { lstatSync, mkdirSync, readlinkSync, renameSync, symlinkSync } from "node:fs";
import { OLD_CLI } from "../shared/legacy";

export const PKG = "@decocms/chat";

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
