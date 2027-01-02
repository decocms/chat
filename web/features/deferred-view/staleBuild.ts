/**
 * A tab opened before a deploy asks for chunk names that the new deploy no
 * longer serves (each build hashes them). Its import() then fails, and a retry
 * asks for the same missing file. warmChunks puts the lazy chunks of the build in the HTTP cache soon after the
 * start, so this happens only when that did not finish (Data Saver, a deploy in the first seconds, a cleared cache).
 * Then the only fix is a fresh page: reload once.
 */

/** The browsers' messages for a dynamic import whose file did not load. */
const STALE_CHUNK =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

export const isStaleChunk = (error: unknown) =>
  error instanceof Error && STALE_CHUNK.test(error.message);

/** sessionStorage key: when this tab last reloaded for a new build. */
const KEY = "vb-stale-build-reload";
/** The same for a chunk that the page needs to start. Its own key: a reload for a lazy chunk just before must not
 *  block the one reload that lets the page start. */
const BOOT_KEY = "vb-stale-boot-reload";
/** Inside this window a second failure shows the error instead: no reload loop. */
const GUARD_MS = 60_000;

type StaleBuildWindow = {
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
  location: Pick<Location, "reload">;
  navigator?: Pick<Navigator, "onLine">;
};

/** Reloads the page once for a newer build. False: it already did recently, it is offline, or it cannot tell. */
export function reloadForNewBuild(
  win: StaleBuildWindow | undefined = typeof window === "undefined"
    ? undefined
    : window,
  now: number = Date.now(),
  key: string = KEY,
): boolean {
  if (!win) return false;
  // Offline, the file did not come for that reason. A reload then shows the browser's offline page, not the app.
  if (win.navigator?.onLine === false) return false;
  try {
    const last = Number(win.sessionStorage.getItem(key) ?? 0);
    if (now - last < GUARD_MS) return false;
    win.sessionStorage.setItem(key, String(now));
  } catch {
    // No storage (private mode, blocked): no guard against a loop, so do not reload.
    return false;
  }
  win.location.reload();
  return true;
}

/**
 * Loads a chunk that the page cannot start without (web/main.ts). It runs before mount.ts listens to
 * `vite:preloadError`, so it handles a stale chunk itself. When the page reloads, the promise never settles: nothing
 * mounts while the page goes away. When it cannot reload, the import error goes to the caller.
 */
export async function loadBootChunk<T>(
  load: () => Promise<T>,
  win?: StaleBuildWindow,
  now?: number,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (isStaleChunk(error) && reloadForNewBuild(win, now, BOOT_KEY))
      return new Promise<never>(() => {});
    throw error;
  }
}
