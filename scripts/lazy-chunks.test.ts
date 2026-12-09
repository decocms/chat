import { expect, test } from "bun:test";
import { lazyChunkFiles } from "../web/build/lazyChunks";
import {
  lazyChunkUrls,
  WARM_DELAY_MS,
  warmLazyChunks,
  type WarmChunksEnv,
} from "../web/features/deferred-view/warmChunks";

const chunk = (
  fileName: string,
  imports: string[] = [],
  dynamicImports: string[] = [],
) => ({ type: "chunk" as const, fileName, imports, dynamicImports });

test("the lazy list leaves out what the page loads at start", () => {
  const bundle = {
    "assets/main.js": chunk(
      "assets/main.js",
      ["assets/helper.js"],
      ["assets/mount.js", "assets/auth.js"],
    ),
    "assets/helper.js": chunk("assets/helper.js"),
    "assets/mount.js": chunk(
      "assets/mount.js",
      ["assets/runtime.js"],
      ["assets/Viewer.js"],
    ),
    "assets/auth.js": chunk("assets/auth.js", ["assets/runtime.js"]),
    "assets/runtime.js": chunk("assets/runtime.js"),
    "assets/Viewer.js": chunk("assets/Viewer.js", [
      "assets/runtime.js",
      "assets/Button.js",
    ]),
    "assets/Button.js": chunk("assets/Button.js"),
    "assets/editor.js": chunk("assets/editor.js"),
    "assets/style.css": {
      type: "asset" as const,
      fileName: "assets/style.css",
    },
    "assets/rnnoise.wasm": {
      type: "asset" as const,
      fileName: "assets/rnnoise.wasm",
    },
  };
  expect(lazyChunkFiles(bundle, "assets/main.js")).toEqual([
    "assets/Button.js",
    "assets/Viewer.js",
    "assets/editor.js",
  ]);
});

const page = (text: string | null) => ({
  getElementById: (id: string) =>
    id === "vb-lazy-chunks" && text !== null
      ? ({ textContent: text } as HTMLElement)
      : null,
});

test("lazyChunkUrls reads only /assets/*.js names from the page", () => {
  expect(
    lazyChunkUrls(
      page(
        JSON.stringify([
          "/assets/FileViewer-Abc_1.js",
          "https://elsewhere.example/x.js",
          "/assets/../secret.js",
          "/assets/style.css",
          42,
        ]),
      ),
    ),
  ).toEqual(["/assets/FileViewer-Abc_1.js"]);
  expect(lazyChunkUrls(page(null))).toEqual([]);
  expect(lazyChunkUrls(page("not json"))).toEqual([]);
  expect(lazyChunkUrls(page('{"a":1}'))).toEqual([]);
});

function fixture(
  status: (url: string) => number | "offline",
  saveData = false,
) {
  const timers = new Map<number, () => void>();
  let next = 0;
  const delays: number[] = [];
  const fetched: { url: string; init: RequestInit }[] = [];
  let inFlight = 0,
    maxInFlight = 0,
    drained = 0;
  const env: WarmChunksEnv = {
    saveData,
    clock: {
      schedule(fn, ms) {
        delays.push(ms);
        timers.set(++next, fn);
        return next;
      },
      cancel: (handle) => void timers.delete(handle as number),
    },
    async fetch(url, init) {
      fetched.push({ url, init });
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight--;
      const code = status(url);
      if (code === "offline") throw TypeError("Failed to fetch");
      const body = new ReadableStream({
        pull(controller) {
          controller.enqueue(new Uint8Array(8));
          controller.close();
          if (code === 200) drained++;
        },
      });
      return new Response(body, { status: code });
    },
  };
  const fire = async () => {
    for (const [id, fn] of [...timers]) {
      timers.delete(id);
      fn();
    }
    for (let i = 0; i < 50; i++) await Promise.resolve();
    await Bun.sleep(0);
  };
  return {
    env,
    timers,
    delays,
    fetched,
    fire,
    drained: () => drained,
    maxInFlight: () => maxInFlight,
  };
}

const urls = ["/assets/a.js", "/assets/b.js", "/assets/c.js"];

test("warmLazyChunks waits for the app to start, then fetches each chunk once, one at a time, to the end", async () => {
  const f = fixture(() => 200);
  warmLazyChunks(urls, f.env);
  expect(f.fetched).toEqual([]);
  expect(f.delays).toEqual([WARM_DELAY_MS]);
  await f.fire();
  expect(f.fetched.map((r) => r.url)).toEqual(urls);
  expect(f.fetched[0]!.init).toMatchObject({
    credentials: "same-origin",
    priority: "low",
  });
  expect(f.maxInFlight()).toBe(1);
  expect(f.drained()).toBe(3);
});

test("warmLazyChunks stops at the first missing file: a newer deploy removed this build", async () => {
  const f = fixture((url) => (url === "/assets/b.js" ? 404 : 200));
  warmLazyChunks(urls, f.env);
  await f.fire();
  expect(f.fetched.map((r) => r.url)).toEqual(["/assets/a.js", "/assets/b.js"]);
});

test("warmLazyChunks stops when offline", async () => {
  const f = fixture(() => "offline");
  warmLazyChunks(urls, f.env);
  await f.fire();
  expect(f.fetched.map((r) => r.url)).toEqual(["/assets/a.js"]);
});

test("warmLazyChunks does nothing with Data Saver, with no list, or after stop", async () => {
  const saver = fixture(() => 200, true);
  warmLazyChunks(urls, saver.env);
  await saver.fire();
  expect(saver.delays).toEqual([]);
  expect(saver.fetched).toEqual([]);

  const empty = fixture(() => 200);
  warmLazyChunks([], empty.env);
  expect(empty.delays).toEqual([]);

  const stopped = fixture(() => 200);
  const stop = warmLazyChunks(urls, stopped.env);
  stop();
  expect(stopped.timers.size).toBe(0);
  await stopped.fire();
  expect(stopped.fetched).toEqual([]);
});

test("stop during the run ends it after the current file", async () => {
  const f = fixture(() => 200);
  let stop = () => {};
  const fetch = f.env.fetch;
  f.env.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (url === "/assets/a.js") stop();
    return res;
  };
  stop = warmLazyChunks(urls, f.env);
  await f.fire();
  expect(f.fetched.map((r) => r.url)).toEqual(["/assets/a.js"]);
});
