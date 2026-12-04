// A lock file that serializes one change across the processes of this computer: the hub, `deco-chat browser …` and
// `deco-chat browser install` (cli/browserAccess.ts, cli/browserInstall.ts). It is created with O_EXCL ("wx"), so only one
// process holds it, and it holds { pid, at }. A lock whose process is gone, or that is older than `staleMs`, is taken over.
import { closeSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from "node:fs";

type Holder = { pid: number; at: number };

function holder(path: string): { raw: string; h: Holder | null } | null {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return null;
  }
  try {
    const h = JSON.parse(raw) as Partial<Holder>;
    return { raw, h: typeof h.pid === "number" && typeof h.at === "number" ? { pid: h.pid, at: h.at } : null };
  } catch {
    return { raw, h: null };
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process exists, it is another user's.
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** Take the lock once: a release function, or null when another live process holds it. */
export function tryLock(path: string, staleMs: number, now = Date.now()): (() => void) | null {
  for (let i = 0; i < 2; i++) {
    try {
      const fd = openSync(path, "wx", 0o600);
      const me = JSON.stringify({ pid: process.pid, at: now });
      try {
        writeSync(fd, me);
      } finally {
        closeSync(fd);
      }
      return () => {
        // Remove it only while it is still ours (a holder that took it over as stale keeps its own).
        if (holder(path)?.raw === me) try { unlinkSync(path); } catch {}
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    const seen = holder(path);
    if (!seen) continue; // released in between: try again
    // A lock with no holder in it (its process died between the create and the write) is stale after a few seconds.
    let made = now;
    try {
      made = statSync(path).mtimeMs;
    } catch {}
    const stale = seen.h ? !alive(seen.h.pid) || now - seen.h.at > staleMs : now - made > Math.min(staleMs, 5000);
    if (!stale) return null;
    // Take over only the lock that we judged stale, not one that a third process made in between.
    if (holder(path)?.raw === seen.raw) try { unlinkSync(path); } catch {}
  }
  return null;
}

const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Run fn while holding the lock, waiting up to waitMs for it (synchronously: the change itself is a few ms). */
export function withLockSync<T>(path: string, fn: () => T, opts: { waitMs?: number; staleMs?: number } = {}): T {
  const end = Date.now() + (opts.waitMs ?? 5000);
  for (;;) {
    const release = tryLock(path, opts.staleMs ?? 30_000);
    if (release)
      try {
        return fn();
      } finally {
        release();
      }
    if (Date.now() > end) throw new Error(`${path} is held by another deco-chat process: try again`);
    sleepSync(20);
  }
}

/** Run fn while holding the lock, waiting for it as long as its holder lives (an install can take minutes). */
export async function withLock<T>(path: string, fn: () => Promise<T>, opts: { staleMs?: number; pollMs?: number; onWait?: () => void } = {}): Promise<T> {
  let waited = false;
  for (;;) {
    const release = tryLock(path, opts.staleMs ?? 30 * 60_000);
    if (release)
      try {
        return await fn();
      } finally {
        release();
      }
    if (!waited) opts.onWait?.();
    waited = true;
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 500));
  }
}
