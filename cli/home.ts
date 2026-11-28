// The CLI's folder: ~/.deco-chat (Gimenes #6527, rename wave 2). Until Nov 2026 it was ~/.vibebook. On the first run
// of a new CLI, the old folder moves to the new name and a link with the old name points to it, so a menu bar app, a
// runner or a hook that still uses ~/.vibebook keeps working. Anything that fails keeps the old folder in use.
import { copyFileSync, chmodSync, existsSync, lstatSync, readdirSync, renameSync, rmdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

export const NEW_DIR = ".deco-chat";
export const OLD_DIR = ".vibebook";

type Fs = {
  lstat: (p: string) => { isDirectory(): boolean; isSymbolicLink(): boolean } | undefined;
  rename: (from: string, to: string) => void;
  symlink: (target: string, path: string, type: "dir" | "junction") => void;
};

const realFs: Fs = {
  lstat: (p) => {
    try {
      return lstatSync(p);
    } catch {
      return undefined;
    }
  },
  rename: renameSync,
  symlink: symlinkSync,
};

/** Point `old` at `neu` (a junction on Windows, which needs no admin rights). An empty folder that an old process
 *  made again at `old` in the moment between the move and the link is removed first. False when `old` stays as is. */
function linkOld(neu: string, old: string, platform: string, fs: Fs): boolean {
  const st = fs.lstat(old);
  if (st?.isSymbolicLink()) return true;
  if (st?.isDirectory()) {
    try {
      if (readdirSync(old).length) return false;
      rmdirSync(old);
    } catch {
      return false;
    }
  } else if (st) return false;
  try {
    fs.symlink(neu, old, platform === "win32" ? "junction" : "dir");
    return true;
  } catch {
    return !!fs.lstat(old)?.isSymbolicLink(); // another CLI made it at the same moment
  }
}

/** The CLI's folder in `home`, moved from ~/.vibebook to ~/.deco-chat when that is safe:
 *  - ~/.deco-chat is there (a folder or a link): use it. If ~/.vibebook is missing, link it to the new one.
 *  - ~/.vibebook is a real folder and ~/.deco-chat is missing: one atomic rename, then the link. If the rename fails
 *    (Windows: a file in it is open), use ~/.vibebook. If the link fails, the folder moves back.
 *  - ~/.vibebook is a link, or anything else: use it as it is.
 *  - Neither: ~/.deco-chat (a new machine).
 *  Two CLIs at the same time: only one rename succeeds; the other finds ~/.deco-chat and uses it. */
export function resolveHome(home: string, platform: string = process.platform, fs: Fs = realFs): string {
  const neu = join(home, NEW_DIR), old = join(home, OLD_DIR);
  const n = fs.lstat(neu), o = fs.lstat(old);
  if (n) {
    if (!o && n.isDirectory()) linkOld(neu, old, platform, fs);
    return neu;
  }
  if (!o) return neu;
  if (o.isSymbolicLink() || !o.isDirectory()) return old;
  try {
    fs.rename(old, neu);
  } catch {
    return fs.lstat(neu) ? neu : old; // another CLI moved it first, or the move failed
  }
  if (linkOld(neu, old, platform, fs)) return neu;
  try {
    fs.rename(neu, old);
    return old;
  } catch {
    return neu;
  }
}

/** A machine that install.sh set up before CLI 1.8.1 has only bin/vibebook: add bin/deco-chat (the same script), and
 *  its link in ~/.local/bin when bin/vibebook has one there. Never throws. */
export function addDecoChatCommand(dir: string, home: string, platform: string = process.platform) {
  if (platform === "win32") return;
  try {
    const bin = join(dir, "bin");
    const old = join(bin, "vibebook"), neu = join(bin, "deco-chat");
    if (!existsSync(old) || existsSync(neu)) return;
    copyFileSync(old, neu);
    chmodSync(neu, 0o755);
    const local = join(home, ".local", "bin");
    if (lstatSync(join(local, "vibebook"), { throwIfNoEntry: false })?.isSymbolicLink() && !existsSync(join(local, "deco-chat"))) symlinkSync(neu, join(local, "deco-chat"));
  } catch {}
}
