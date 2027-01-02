import type { ClientClock } from "../../lib/client/clock";

/**
 * Each build hashes its chunk names, and a deploy serves only the newest build. A tab that opens a lazy view for the
 * first time after a deploy asks for a file that is gone (404), and staleBuild reloads the page for it. Main deploys
 * many times a day, so a tab that stays open meets this often.
 *
 * `/assets/*` is immutable for a year (public/_headers). A file that this tab fetched once stays in the browser's HTTP
 * cache, and a later import() takes it from there, also after a deploy. Thus the app fetches each lazy chunk of its own
 * build once, soon after it starts. It does not run them: the bytes go to the HTTP cache (disk), not to the page's
 * memory.
 */

/** The id of the JSON list in index.html that web/build/lazyChunks.ts writes. */
export const LAZY_CHUNKS_ID = "vb-lazy-chunks";
/** After the start of the app, so its own requests go first. */
const WARM_DELAY_MS = 15_000;

const CHUNK = /^\/assets\/[\w.-]+\.js$/;

/** The lazy chunks of this build, from index.html. */
export const lazyChunkUrls = (doc: Pick<Document, "getElementById">) =>
  chunkUrls(doc, LAZY_CHUNKS_ID);
/** A list of chunks in index.html. Empty in development and when the list is not there. */
export function chunkUrls(doc: Pick<Document, "getElementById">, id: string) {
  const raw = doc.getElementById(id)?.textContent;
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list)
      ? list.filter(
          (url): url is string => typeof url === "string" && CHUNK.test(url),
        )
      : [];
  } catch {
    return [];
  }
}

type WarmChunksEnv = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  clock: ClientClock;
  /** The person asked the browser to use less data. */
  saveData: boolean;
};

/** Fetches `urls` one at a time, after WARM_DELAY_MS. Returns the stop. */
export function warmLazyChunks(urls: readonly string[], env: WarmChunksEnv) {
  if (!urls.length || env.saveData) return () => {};
  let active = true;
  async function run() {
    for (const url of urls) {
      if (!active) return;
      try {
        const res = await env.fetch(url, {
          credentials: "same-origin",
          priority: "low",
        });
        // A newer deploy already removed this build: the other files are gone too.
        if (!res.ok) {
          await res.body?.cancel();
          return;
        }
        // Read to the end: the browser keeps only a complete response. Nothing here keeps the bytes.
        await res.body?.pipeTo(new WritableStream());
      } catch {
        // Offline: the next start of the app tries again.
        return;
      }
    }
  }
  const timer = env.clock.schedule(() => void run(), WARM_DELAY_MS);
  return () => {
    active = false;
    env.clock.cancel(timer);
  };
}

/** The browser's fetch and Data Saver setting. */
export function browserWarmEnv(win: Window, clock: ClientClock): WarmChunksEnv {
  const connection = (
    win.navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return {
    fetch: win.fetch.bind(win),
    clock,
    saveData: connection?.saveData === true,
  };
}
