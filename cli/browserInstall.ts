// The agent browser's two downloads, on first use (docs/agent-browser.md): playwright-core, the library that drives
// Chrome over CDP, and Chrome for Testing, the Chromium build Playwright pins. Neither ships in the CLI: cli.mjs is one
// file (on npm, from install.sh and inside the deco.chat app), and most people never use the browser.
// - playwright-core: the npm tarball of PLAYWRIGHT_VERSION, checked against PLAYWRIGHT_INTEGRITY (the lockfile's), and
//   unpacked by the system's tar into ~/.deco-chat/browsers/playwright-core-<version>.
// - Chrome for Testing: the zip that this playwright-core names for this platform (its registry), unpacked into
//   ~/.deco-chat/browsers/chromium-<revision>, where Playwright looks (PLAYWRIGHT_BROWSERS_PATH). We download it here,
//   not with Playwright's installer: that one forks process.execPath, which inside the deco.chat app is not Node.
// One install at a time for a home (a lock file, cli/fileLock.ts): the hub's first preview_open and a
// `deco-chat browser install` never unpack into the same folder. Each download is staged in ~/.deco-chat/browsers
// itself, so its rename stays on one filesystem (a /tmp on another one fails with EXDEV).
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type * as PlaywrightCore from "playwright-core";
import { withLock } from "./fileLock";

/** The playwright-core that the hub downloads. Keep it equal to the one in bun.lock (the types come from there). */
export const PLAYWRIGHT_VERSION = "1.65.0";
/** Its npm `dist.integrity` (sha512 of the tarball), as in bun.lock. */
export const PLAYWRIGHT_INTEGRITY = "sha512-vNSKgH6YqtN7cdT/L334zo0a+YwkrpicyrHJlWWPIm/Q+Nn2SWInil01oT0mbu96U4GgoRtCYQD9CzJQgju+lA==";
const TARBALL = `https://registry.npmjs.org/playwright-core/-/playwright-core-${PLAYWRIGHT_VERSION}.tgz`;

export type Playwright = typeof PlaywrightCore;
/** What the install reports while it runs: a step and, for a download, its bytes. */
export type Progress = { step: "library" | "browser" | "unpack" | "done"; done?: number; total?: number };

/** ~/.deco-chat/browsers: playwright-core and the browsers (PLAYWRIGHT_BROWSERS_PATH). */
export const browsersDir = (home: string) => join(home, "browsers");
const libraryDir = (home: string) => join(browsersDir(home), `playwright-core-${PLAYWRIGHT_VERSION}`);
const libraryReady = (home: string) => existsSync(join(libraryDir(home), "package.json"));
/** A new folder for one download, next to where it ends up (same filesystem). */
const staging = (home: string, what: string) => {
  const dir = join(browsersDir(home), `.staging-${what}-${process.pid}-${randomBytes(4).toString("hex")}`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
};
/** Run an install step alone among this computer's processes. */
const installing = <T>(home: string, fn: () => Promise<T>, onWait?: () => void) => {
  mkdirSync(browsersDir(home), { recursive: true });
  return withLock(join(browsersDir(home), "install.lock"), fn, { onWait });
};

/** The sha512 integrity string (npm's format) of some bytes. */
export const integrityOf = (bytes: Uint8Array) => `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

const run = (cmd: string, args: string[]) =>
  new Promise<void>((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 20 }, (e, _out, err) => (e ? reject(new Error(`${cmd} failed: ${String(err || e.message).trim().slice(0, 300)}`)) : resolve())),
  );

/** Download a URL to a file, reporting the bytes. */
async function download(url: string, file: string, onBytes: (done: number, total: number) => void): Promise<void> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) });
  if (!r.ok || !r.body) throw new Error(`download failed: ${r.status} ${url}`);
  const total = Number(r.headers.get("content-length")) || 0;
  let done = 0;
  const out = createWriteStream(file);
  // A write error (disk full, folder removed) rejects the download instead of waiting forever for "drain".
  let failed: Error | null = null;
  const failure = new Promise<never>((_, rej) =>
    out.once("error", (e) => {
      failed = e;
      rej(e);
    }),
  );
  failure.catch(() => {});
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { done: end, value } = await Promise.race([reader.read(), failure]);
      if (end) break;
      done += value.length;
      if (!out.write(value)) await Promise.race([new Promise((res) => out.once("drain", res)), failure]);
      onBytes(done, total);
    }
    await Promise.race([new Promise<void>((res) => out.end(() => res())), failure]);
  } catch (e) {
    out.destroy();
    await reader.cancel().catch(() => {});
    throw failed ?? e;
  }
  if (total && done !== total) throw new Error(`download cut short: ${done} of ${total} bytes`);
}

/** Unpack a zip with the system's tool: ditto on macOS (keeps the .app's links and modes), tar (bsdtar) on Windows,
 *  unzip on Linux. */
async function unzip(zip: string, into: string, platform = process.platform): Promise<void> {
  mkdirSync(into, { recursive: true });
  if (platform === "darwin") return run("ditto", ["-x", "-k", zip, into]);
  if (platform === "win32") return run("tar", ["-xf", zip, "-C", into]);
  return run("unzip", ["-q", "-o", zip, "-d", into]);
}

/** Download and unpack playwright-core when it is missing. Call it holding the install lock. */
async function fetchLibrary(home: string, progress: (p: Progress) => void): Promise<void> {
  const dir = libraryDir(home);
  if (libraryReady(home)) return;
  progress({ step: "library" });
  const r = await fetch(TARBALL, { signal: AbortSignal.timeout(5 * 60_000) });
  if (!r.ok) throw new Error(`could not download playwright-core: ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (integrityOf(bytes) !== PLAYWRIGHT_INTEGRITY) throw new Error("playwright-core download does not match its checksum");
  const tmp = staging(home, "pw");
  try {
    writeFileSync(join(tmp, "p.tgz"), bytes);
    await run("tar", ["-xzf", join(tmp, "p.tgz"), "-C", tmp]);
    mkdirSync(dirname(dir), { recursive: true });
    rmSync(dir, { recursive: true, force: true });
    renameSync(join(tmp, "package"), dir);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const requireLibrary = (home: string) => {
  // Playwright reads PLAYWRIGHT_BROWSERS_PATH when it loads: set it first.
  process.env.PLAYWRIGHT_BROWSERS_PATH = browsersDir(home);
  return createRequire(join(libraryDir(home), "package.json"))("./index.js") as Playwright;
};

/** playwright-core, loaded from ~/.deco-chat/browsers (downloaded first when missing). */
export async function loadPlaywright(home: string, progress: (p: Progress) => void = () => {}): Promise<Playwright> {
  if (!libraryReady(home)) await installing(home, () => fetchLibrary(home, progress));
  return requireLibrary(home);
}

/** The part of Playwright's registry that we read (lib/coreBundle.js, internal, fixed by PLAYWRIGHT_VERSION). */
type Executable = { directory?: string; downloadURLs: string[]; executablePath: () => string | undefined };
function chromiumOf(home: string): Executable {
  const core = createRequire(join(libraryDir(home), "package.json"))("./lib/coreBundle.js") as { registry?: { registry?: { findExecutable?: (n: string) => Executable | undefined } } };
  const exe = core.registry?.registry?.findExecutable?.("chromium");
  if (!exe?.directory || !exe.downloadURLs.length) throw new Error(`Chrome for Testing is not available for this platform (${process.platform} ${process.arch})`);
  return exe;
}

/** The installed Chrome for Testing executable, or null. */
function installedChrome(home: string): string | null {
  if (!libraryReady(home)) return null;
  requireLibrary(home);
  const exe = chromiumOf(home);
  const path = exe.executablePath();
  return path && existsSync(path) && existsSync(join(exe.directory!, "INSTALLATION_COMPLETE")) ? path : null;
}

/** Whether Chrome for Testing is on disk, complete (preview_status after a hub restart). Never downloads. */
export function chromeInstalled(home: string): boolean {
  try {
    return !!installedChrome(home);
  } catch {
    return false;
  }
}

/** The Chrome for Testing executable, downloaded first when missing. */
export async function ensureChrome(home: string, progress: (p: Progress) => void = () => {}): Promise<string> {
  const ready = libraryReady(home) ? installedChrome(home) : null;
  if (ready) return ready;
  // Another process may be installing: wait for it, then find its install done.
  return installing(home, () => installChrome(home, progress), () => progress({ step: "browser" }));
}

async function installChrome(home: string, progress: (p: Progress) => void): Promise<string> {
  await fetchLibrary(home, progress);
  requireLibrary(home);
  const exe = chromiumOf(home);
  const path = exe.executablePath();
  const dir = exe.directory!;
  const marker = join(dir, "INSTALLATION_COMPLETE");
  if (path && existsSync(path) && existsSync(marker)) {
    progress({ step: "done" });
    return path;
  }
  const tmp = staging(home, "chrome");
  try {
    const zip = join(tmp, "chrome.zip");
    let last = 0;
    await download(exe.downloadURLs[0], zip, (done, total) => {
      if (done - last < 1 << 20 && done !== total) return;
      last = done;
      progress({ step: "browser", done, total });
    });
    progress({ step: "unpack" });
    rmSync(dir, { recursive: true, force: true });
    await unzip(zip, dir);
    writeFileSync(marker, "");
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const got = exe.executablePath();
  if (!got || !existsSync(got)) throw new Error("Chrome for Testing was unpacked, but its executable is missing");
  progress({ step: "done" });
  return got;
}
