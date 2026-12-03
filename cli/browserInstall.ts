// The agent browser's two downloads, on first use (docs/agent-browser.md): playwright-core, the library that drives
// Chrome over CDP, and Chrome for Testing, the Chromium build Playwright pins. Neither ships in the CLI: cli.mjs is one
// file (on npm, from install.sh and inside the deco.chat app), and most people never use the browser.
// - playwright-core: the npm tarball of PLAYWRIGHT_VERSION, checked against PLAYWRIGHT_INTEGRITY (the lockfile's), and
//   unpacked by the system's tar into ~/.deco-chat/browsers/playwright-core-<version>.
// - Chrome for Testing: the zip that this playwright-core names for this platform (its registry), unpacked into
//   ~/.deco-chat/browsers/chromium-<revision>, where Playwright looks (PLAYWRIGHT_BROWSERS_PATH). We download it here,
//   not with Playwright's installer: that one forks process.execPath, which inside the deco.chat app is not Node.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type * as PlaywrightCore from "playwright-core";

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
  try {
    const reader = r.body.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      done += value.length;
      if (!out.write(value)) await new Promise((res) => out.once("drain", res));
      onBytes(done, total);
    }
  } finally {
    await new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())));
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

/** playwright-core, loaded from ~/.deco-chat/browsers (downloaded first when missing). */
export async function loadPlaywright(home: string, progress: (p: Progress) => void = () => {}): Promise<Playwright> {
  const dir = libraryDir(home);
  if (!existsSync(join(dir, "package.json"))) {
    progress({ step: "library" });
    const r = await fetch(TARBALL, { signal: AbortSignal.timeout(5 * 60_000) });
    if (!r.ok) throw new Error(`could not download playwright-core: ${r.status}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (integrityOf(bytes) !== PLAYWRIGHT_INTEGRITY) throw new Error("playwright-core download does not match its checksum");
    const tmp = join(tmpdir(), `deco-chat-pw-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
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
  // Playwright reads PLAYWRIGHT_BROWSERS_PATH when it loads: set it first.
  process.env.PLAYWRIGHT_BROWSERS_PATH = browsersDir(home);
  return createRequire(join(dir, "package.json"))("./index.js") as Playwright;
}

/** The part of Playwright's registry that we read (lib/coreBundle.js, internal, fixed by PLAYWRIGHT_VERSION). */
type Executable = { directory?: string; downloadURLs: string[]; executablePath: () => string | undefined };
function chromiumOf(home: string): Executable {
  const core = createRequire(join(libraryDir(home), "package.json"))("./lib/coreBundle.js") as { registry?: { registry?: { findExecutable?: (n: string) => Executable | undefined } } };
  const exe = core.registry?.registry?.findExecutable?.("chromium");
  if (!exe?.directory || !exe.downloadURLs.length) throw new Error(`Chrome for Testing is not available for this platform (${process.platform} ${process.arch})`);
  return exe;
}

/** The Chrome for Testing executable, downloaded first when missing. */
export async function ensureChrome(home: string, progress: (p: Progress) => void = () => {}): Promise<string> {
  await loadPlaywright(home, progress);
  const exe = chromiumOf(home);
  const path = exe.executablePath();
  const dir = exe.directory!;
  const marker = join(dir, "INSTALLATION_COMPLETE");
  if (path && existsSync(path) && existsSync(marker)) return path;
  const tmp = join(tmpdir(), `deco-chat-chrome-${process.pid}-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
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
