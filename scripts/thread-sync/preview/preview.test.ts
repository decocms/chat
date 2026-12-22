// The preview end to end, without a browser: the real local process on 127.0.0.1, the two modes, the script, and the
// fake server behind. IndexedDB is memory-idb.ts, unless THREAD_SYNC_IDB names a module with another one.
import {
  afterEach,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test";
import { BEARER, NOT_MINE, OTHER, ROOM } from "../adapter/fake";
import type { Mode } from "../adapter/page-types";
import type { Report } from "../adapter/read-only";
import { memoryIndexedDb } from "./memory-idb";
import type { Ask, Client, Screen } from "./mode";
import { createNovo } from "./novo";
import { runStage, stages, summary, type Results } from "./script";
import {
  accountTag,
  fakeAccount,
  linkOf,
  serveWipe,
  startPreview,
} from "./serve";
import { dbName, deleteDb, openSaved, wipeAll } from "./store";
import { createToday } from "./today";

const memory = memoryIndexedDb();
const other = process.env.THREAD_SYNC_IDB;
const factory = other
  ? ((await import(other)) as { indexedDB: IDBFactory }).indexedDB
  : memory.factory;
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
setDefaultTimeout(30_000);
let port = 47_100;
const ends: (() => void)[] = [];
beforeEach(() => {
  (globalThis as { indexedDB?: IDBFactory }).indexedDB = factory;
});
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) end();
  await sleep(5);
  await wipeAll();
  delete (globalThis as { indexedDB?: IDBFactory }).indexedDB;
});

async function start(latencyMs = 5) {
  const { fake, links } = fakeAccount(latencyMs);
  const preview = await startPreview({
    origin: "http://localhost:9",
    bearer: BEARER,
    links,
    port: ++port,
    sameWindow: "own",
    confirmMs: 60_000,
    fake: true,
    fetch: fake.fetch,
  });
  ends.push(() => void preview.stop());
  const base = `http://127.0.0.1:${port}`;
  const headers = { "x-page-key": preview.pageKey };
  const ask: Ask = async (path, body) =>
    (
      await fetch(base + path, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      })
    ).json();
  const config = (await (
    await fetch(`${base}/config`, { headers })
  ).json()) as { keys: string[] };
  const report = async () =>
    (await (await fetch(`${base}/report`, { headers })).json()) as Record<
      Mode,
      Report
    >;
  async function load(mode: Mode) {
    let screen: Screen = {
      key: null,
      status: "none",
      messages: [],
      more: false,
    };
    const screens: Screen[] = [];
    let drawn: ((screen: Screen) => void) | null = null;
    const options = {
      ask,
      account: "ana",
      confirmMs: 60_000,
      draw: (s: Screen) => {
        screen = s;
        screens.push(s);
        drawn?.(s);
      },
    };
    const client: Client =
      mode === "novo"
        ? await createNovo({ ...options, sameWindow: "own" })
        : await createToday({ ...options, saveMs: 50 });
    const close = () => client.close();
    ends.push(close);
    return {
      client,
      close,
      screens,
      screen: () => screen,
      onDrawn: (fn: typeof drawn) => void (drawn = fn),
      async settle() {
        for (let quiet = 0, n = 0; quiet < 8 && n < 1000; n++) {
          await sleep(5);
          quiet = client.idle() ? quiet + 1 : 0;
        }
      },
    };
  }
  return { fake, links, preview, base, headers, config, report, load };
}
const last = (s: Screen) => s.messages.at(-1)?.text ?? "";

for (const mode of ["hoje", "novo"] as const) {
  test(`${mode}: opens, keeps a copy, and takes a new message and a deletion`, async () => {
    const { fake, config, load } = await start();
    const page = await load(mode);
    page.client.open(config.keys[0]!);
    await page.settle();
    expect(page.screen()).toMatchObject({ status: "ready", more: true });
    expect(page.screen().messages.length).toBeGreaterThanOrEqual(60);
    expect(last(page.screen())).toStartWith("240. ");
    page.client.older();
    await page.settle();
    expect(page.screen().messages.length).toBeGreaterThanOrEqual(120);
    const gone = page.screen().messages.at(-1)!.id;
    fake.post(ROOM, "main", "nova");
    fake.vanish(ROOM, gone);
    page.client.poll();
    await page.settle();
    expect(last(page.screen())).toBe("nova");
    expect(
      page.screen().messages.some((m) => m.id === gone && !m.deleted),
    ).toBe(false);
    page.client.open(config.keys[2]!);
    await page.settle();
    expect(last(page.screen())).toStartWith("90. ");
    page.close();
    // Another page load: the saved copy, right after the server says that the rooms are still ours.
    const again = await load(mode);
    await again.settle();
    again.client.open(config.keys[0]!);
    await again.settle();
    expect(last(again.screen())).toBe("nova");
  });

  test(`${mode}: a copy never shows before the server's yes; a lost room is deleted; no network and an ended sign-in are not the same`, async () => {
    const { fake, config, load } = await start();
    const first = await load(mode);
    for (const key of [config.keys[0]!, config.keys[2]!]) {
      first.client.open(key);
      await first.settle();
    }
    first.close();
    fake.fail(500);
    const page = await load(mode);
    page.client.open(config.keys[0]!);
    await sleep(120);
    expect(page.screen()).toMatchObject({ status: "offline", messages: [] });
    page.close();
    fake.fail(0);
    fake.members.delete(ROOM);
    const lost = await load(mode);
    lost.client.open(config.keys[0]!);
    await lost.settle();
    expect(lost.screen()).toMatchObject({
      status: "unavailable",
      messages: [],
    });
    lost.client.open(config.keys[2]!);
    await lost.settle();
    expect(lost.screen().status).toBe("ready");
    fake.expire();
    lost.client.resume();
    expect(lost.screen().messages).toEqual([]);
    await lost.settle();
    expect(lost.screen()).toMatchObject({ status: "credential", messages: [] });
    for (const s of [
      ...page.screens,
      ...lost.screens.filter((s) => s.key === config.keys[0]),
    ])
      expect(s.messages).toEqual([]);
  });

  test(`${mode}: an ended sign-in found by the regular question also hides the copy`, async () => {
    const { fake, config, load } = await start();
    const page = await load(mode);
    page.client.open(config.keys[0]!);
    await page.settle();
    fake.expire();
    page.client.poll();
    await page.settle();
    expect(page.screen()).toMatchObject({ status: "credential", messages: [] });
  });
}

test("the comparison: both modes, the same actions, one after the other, and only numbers in the result", async () => {
  const { config, load, report, preview, links } = await start();
  expect(stages(2).map((s) => `${s.mode} ${s.phase}`)).toEqual([
    "hoje cold",
    "hoje reload",
    "novo cold",
    "novo reload",
    "novo cold",
    "novo reload",
    "hoje cold",
    "hoje reload",
  ]);
  const results: Results = { steps: [], loads: [] };
  for (const stage of stages(2)) {
    if (stage.phase === "cold") await deleteDb(dbName(stage.mode, "ana"));
    const page = await load(stage.mode);
    const done = await runStage(
      stage,
      {
        client: page.client,
        keys: config.keys,
        report: async () => (await report())[stage.mode],
        now: () => performance.now(),
        sleep,
        hidden: () => false,
        onDrawn: page.onDrawn,
        dwellMs: 20,
        limitMs: 5000,
      },
      performance.now(),
    );
    results.steps.push(...done.steps);
    results.loads.push(...done.loads);
    page.close();
    await sleep(20);
  }
  const { lines, totals } = summary(results);
  expect(lines.map((l) => [l.opens, l.notShown])).toEqual(
    Array.from({ length: 6 }, () => [6, 0]),
  );
  expect(totals.map((t) => [t.loads, t.failed])).toEqual([
    [4, 0],
    [4, 0],
  ]);
  for (const t of totals) expect(t.bytes).toBeGreaterThan(0);
  const out = JSON.stringify({ ...summary(results), ...results });
  for (const secret of [
    preview.pageKey,
    BEARER,
    "inventada",
    ...links.flatMap((l) => [l.room, l.thread]),
    ...config.keys,
  ])
    expect(out).not.toContain(secret);
  if (process.env.THREAD_SYNC_SHOW) console.table(lines);
}, 60_000);

test("the local process: 127.0.0.1 only, the key for every call, no secret in what the page gets, only reads upstream", async () => {
  const { fake, preview, base, headers, load, config } = await start();
  expect(preview.server.hostname).toBe("127.0.0.1");
  for (const path of ["/config", "/report", "/novo", "/hoje"])
    expect(
      (await fetch(base + path, { method: path.length > 5 ? "GET" : "POST" }))
        .status,
    ).toBe(401);
  expect(
    (
      await fetch(`${base}/config`, {
        headers: { ...headers, origin: "https://evil.example" },
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await fetch(`${base}/config`, {
        headers: { ...headers, host: "evil.example" },
      })
    ).status,
  ).toBe(403);
  for (const path of ["/", "/wipe", "/page.js", "/page.css"]) {
    const got = await fetch(base + path);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-security-policy")).toContain(
      "default-src 'none'",
    );
    const body = await got.text();
    for (const secret of [BEARER, preview.pageKey, ROOM, OTHER])
      expect(body).not.toContain(secret);
  }
  for (const mode of ["hoje", "novo"] as const) {
    const page = await load(mode);
    page.client.open(config.keys[0]!);
    await page.settle();
  }
  const text = await (await fetch(`${base}/config`, { headers })).text();
  for (const secret of [BEARER, ROOM, OTHER])
    expect(text).not.toContain(secret);
  for (const body of [
    { t: "room", key: `${NOT_MINE}/main` },
    { t: "ids", room: ROOM, ids: [1] },
  ])
    expect(
      await (
        await fetch(`${base}/hoje`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        })
      ).json(),
    ).toEqual({ t: "fail", reason: "forbidden" });
  expect(
    (
      await fetch(`${base}/hoje`, {
        method: "POST",
        headers,
        body: '{"t":"post"}',
      })
    ).status,
  ).toBe(400);
  expect(JSON.stringify(fake.seen)).not.toMatch(
    /room\.post|message\.post|"messages\.(?!list|getMany)/,
  );
});

test("the links: only conversations of this origin; the account's tag stays after a new sign-in and does not say who", () => {
  const origin = "https://chat.decocms.com";
  expect(linkOf(`${origin}/b/${ROOM}?t=abc123`, origin)).toEqual({
    room: ROOM,
    thread: "abc123",
  });
  expect(linkOf(` ${origin}/b/${ROOM} `, origin)).toEqual({
    room: ROOM,
    thread: "main",
  });
  for (const bad of [
    "",
    "x",
    `https://evil.example/b/${ROOM}`,
    `${origin}/settings`,
  ])
    expect(linkOf(bad, origin)).toBeNull();
  expect(accountTag("ana@x.co:g1:s1")).toBe(accountTag("ana@x.co:g2:s2"));
  expect(accountTag("ana@x.co:g1:s1")).not.toBe(accountTag("bia@x.co:g1:s1"));
  expect(accountTag("ana@x.co:g1:s1")).not.toContain("ana");
});

test("the store: a write that was aborted leaves nothing, and the wipe deletes every database of the preview", async () => {
  const rules = {
    size: () => 1,
    snippet: () => "",
    keep: { rows: 10, windows: 10, bytes: 1e6 },
  };
  const store = await openSaved<{ id: number }>(
    dbName("novo", "x"),
    rules as never,
  );
  ends.push(store.close);
  if (!other) {
    memory.control.abortWrites = 1;
    expect(await store.run({ op: "boot", account: "x" } as never)).toBeNull();
    expect(memory.raw()).not.toContain('"account"');
  }
  store.close();
  await openDbs();
  expect(await wipeAll()).toBe(3);
  expect((await indexedDB.databases()).map((d) => d.name)).toEqual([
    "another-app",
  ]);
  await deleteDb("another-app");
  async function openDbs() {
    for (const name of [
      dbName("hoje", "x"),
      dbName("hoje", "y"),
      "another-app",
    ])
      await new Promise<void>((resolve) => {
        const r = indexedDB.open(name, 1);
        r.onsuccess = () => (r.result.close(), resolve());
      });
  }
});

test("wipe: it needs no credential, serves only the page, and ends when the page says that it is done", async () => {
  const wipe = await serveWipe(++port);
  const base = `http://127.0.0.1:${port}`;
  expect((await fetch(wipe.url)).status).toBe(200);
  expect((await fetch(`${base}/config`)).status).toBe(404);
  expect(
    (
      await fetch(`${base}/wiped`, {
        method: "POST",
        headers: { origin: "https://evil.example" },
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await fetch(`${base}/wiped`, {
        method: "POST",
        headers: { origin: base },
      })
    ).status,
  ).toBe(200);
  await wipe.done;
});
