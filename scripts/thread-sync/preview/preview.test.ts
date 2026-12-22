// The preview end to end, without a browser: the real local process on 127.0.0.1, the two modes, the script, and the
// fake server behind. IndexedDB is memory-idb.ts, unless THREAD_SYNC_IDB names a module with another one.
import {
  afterEach,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BEARER, NOT_MINE, OTHER, ROOM } from "../adapter/fake";
import type { Mode, PageConfig } from "../adapter/page-types";
import type { Link, Report } from "../adapter/read-only";
import { memoryIndexedDb } from "./memory-idb";
import type { Ask, Client, Screen } from "./mode";
import { createNovo } from "./novo";
import { runStage, startRun, stages, summary, type Results } from "./script";
import {
  addressOf,
  fakeAccount,
  forgetLabelKey,
  labelKey,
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

type Run = {
  account?: ReturnType<typeof fakeAccount>;
  links?: Link[];
  origin?: string;
  bearer?: string;
  labelKey?: Uint8Array;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
};
const KEY = new Uint8Array(32).fill(7);
async function start(run: Run = {}) {
  const { fake, links: all } = run.account ?? fakeAccount(5);
  const links = run.links ?? all;
  const preview = await startPreview({
    origin: run.origin ?? "http://localhost:9",
    bearer: run.bearer ?? BEARER,
    labelKey: run.labelKey ?? KEY,
    links,
    port: ++port,
    sameWindow: "own",
    confirmMs: 60_000,
    fake: false,
    fetch: run.fetch ?? fake.fetch,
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
  ).json()) as PageConfig;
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
      replica: config.replica,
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

// The saved copies of one run and another run at the same address. No message can be read in the second run while
// `held`, so what shows is what was saved, after the server said yes to the rooms.
for (const mode of ["hoje", "novo"] as const) {
  const A = { room: ROOM, thread: "main" },
    A2 = { room: ROOM, thread: "abc123" },
    B = { room: OTHER, thread: "main" };
  const mark = (l: Link) => `mark ${l.room} ${l.thread}`;
  const cases: [string, Run & { links: Link[] }, "warm" | "cold"][] = [
    ["the same selection", { links: [A, B] }, "warm"],
    [
      "the same selection, a new sign-in",
      { links: [A, B], bearer: "ana@x.co:g2:other" },
      "warm",
    ],
    ["another order", { links: [B, A] }, "warm"],
    ["another room in the same place", { links: [B] }, "cold"],
    ["another thread in the same place", { links: [A2, B] }, "cold"],
    [
      "another account",
      { links: [A, B], bearer: "bia@x.co:g1:secret" },
      "cold",
    ],
    ["another origin", { links: [A, B], origin: "http://localhost:8" }, "cold"],
    [
      "another label key",
      { links: [A, B], labelKey: new Uint8Array(32).fill(8) },
      "cold",
    ],
  ];
  for (const [name, second, expected] of cases)
    test(`${mode}: a second run with ${name} is ${expected}, and never shows another conversation`, async () => {
      const account = fakeAccount(2);
      const { fake } = account;
      for (const l of [A, A2, B]) fake.post(l.room, l.thread, mark(l));
      let held = false;
      const fetch: Run["fetch"] = async (input, init) =>
        held && String(init?.body).includes("messages.list")
          ? new Response("held", { status: 500 })
          : fake.fetch(input, {
              ...init,
              headers: {
                ...(init?.headers as object),
                authorization: `Bearer ${BEARER}`,
              },
            });
      const one = await start({
        account,
        fetch,
        bearer: "ana@x.co:g1:secret",
        links: [A, B],
      });
      const before = await one.load(mode);
      for (const [i, l] of [A, B].entries()) {
        before.client.open(one.config.keys[i]!);
        await before.settle();
        expect(last(before.screen())).toBe(mark(l));
      }
      before.close();
      await one.preview.stop();
      held = true;
      const two = await start({
        bearer: "ana@x.co:g1:secret",
        ...second,
        account,
        fetch,
      });
      const after = await two.load(mode);
      for (const [i, l] of second.links.entries()) {
        const from = after.screens.length;
        after.client.open(two.config.keys[i]!);
        await sleep(80);
        const shown = after.screens
          .slice(from)
          .filter((s) => s.messages.length);
        expect(shown.map(last).filter((text) => text !== mark(l))).toEqual([]);
        expect(shown.length > 0).toBe(expected === "warm");
      }
      after.close();
      held = false;
      const third = await two.load(mode);
      for (const [i, l] of second.links.entries()) {
        third.client.open(two.config.keys[i]!);
        await third.settle();
        expect(last(third.screen())).toBe(mark(l));
      }
      third.close();
      await sleep(5);
      // The wipe finds the copies of the earlier selection too.
      expect((await indexedDB.databases()).length).toBe(
        expected === "warm" ? 1 : 2,
      );
      await wipeAll();
      expect(await indexedDB.databases()).toEqual([]);
    });
}

test("a comparison goes on after a page load, and not in another run of the local process", () => {
  const kept = new Map([
    ["key", "one"],
    ["plan", "rows"],
  ]);
  const memory = {
    get: (name: string) => kept.get(name) ?? null,
    set: (name: string, value: string) => void kept.set(name, value),
    drop: (name: string) => void kept.delete(name),
  };
  startRun(memory, "one");
  expect(kept.get("plan")).toBe("rows");
  startRun(memory, "two");
  expect([...kept]).toEqual([["key", "two"]]);
});

for (const mode of ["hoje", "novo"] as const)
  test(`${mode}: with an empty copy, a click at the start does not wait for the answer about the rooms`, async () => {
    const account = fakeAccount(1);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let hold = false;
    const { config, load } = await start({
      account,
      fetch: async (input, init) => {
        if (hold && String(init?.body).includes("events.since")) await held;
        return account.fake.fetch(input, init);
      },
    });
    hold = true;
    const page = await load(mode);
    page.client.open(config.keys[0]!);
    await sleep(100);
    expect(page.screen().status).toBe("ready");
    expect(last(page.screen())).toStartWith("240. ");
    // The room was lost after that, and the answer about the rooms says it.
    account.fake.members.delete(ROOM);
    release();
    await page.settle();
    expect(page.screen()).toMatchObject({
      status: "unavailable",
      messages: [],
    });
    page.close();
    // Nothing of it is left on the device.
    if (!other) expect(memory.raw()).not.toContain("[conversa 1]");
  });

test("the page's names for the conversations do not say which ones they are, in the messages too", async () => {
  const { config, load, links } = await start();
  for (const mode of ["hoje", "novo"] as const) {
    const page = await load(mode);
    page.client.open(config.keys[1]!);
    await page.settle();
    expect(page.screen().messages.length).toBeGreaterThan(0);
  }
  const names =
    JSON.stringify(config) + JSON.stringify(await indexedDB.databases());
  for (const id of [ROOM, OTHER, "abc123"]) {
    expect(names).not.toContain(id);
    if (!other) expect(memory.raw()).not.toContain(id);
  }
  expect(new Set(config.keys).size).toBe(links.length);
});

test("the comparison: both modes, the same actions, one after the other, and only numbers in the result", async () => {
  const { config, load, report, preview, links } = await start();
  expect(stages(2).map((s) => `${s.mode} ${s.phase}`)).toEqual(
    ["hoje", "novo", "novo", "hoje"].flatMap((mode) =>
      ["start", "cold", "reload"].map((phase) => `${mode} ${phase}`),
    ),
  );
  expect(stages(12, ["start"])).toHaveLength(24);
  const results: Results = { steps: [], loads: [] };
  for (const stage of stages(2)) {
    if (stage.phase !== "reload")
      await deleteDb(dbName(stage.mode, config.replica));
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
    [2, 2, 6, 6, 6, 6, 6, 6].map((n) => [n, 0]),
  );
  expect(totals.map((t) => [t.loads, t.failed])).toEqual([
    [6, 0],
    [6, 0],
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
    expect(got.headers.get("cross-origin-opener-policy")).toBe("same-origin");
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

test("the links: only conversations of this origin; the label key is made once, and the wipe deletes it", async () => {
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
  const dir = await mkdtemp(join(tmpdir(), "thread-sync-"));
  const first = await labelKey(dir);
  expect(await labelKey(dir)).toEqual(first);
  expect((await stat(join(dir, "label-key"))).mode & 0o777).toBe(0o600);
  await forgetLabelKey(dir);
  expect(await labelKey(dir)).not.toEqual(first);
  await rm(dir, { recursive: true });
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

test("the local network: only with invented messages, and only for the name that was given", async () => {
  expect(addressOf(1, undefined, false)).toEqual({
    hostname: "127.0.0.1",
    host: "127.0.0.1:1",
  });
  for (const bad of ["", "*", "--port", "a b", "x:80", "http://x"])
    expect(() => addressOf(1, bad, true)).toThrow("--lan");
  const { fake, links } = fakeAccount(1);
  const options = {
    origin: "http://localhost:9",
    bearer: BEARER,
    labelKey: KEY,
    links,
    port: ++port,
    sameWindow: "own" as const,
    confirmMs: 1,
    fetch: fake.fetch,
    lan: "machine.local",
  };
  expect(startPreview({ ...options, fake: false })).rejects.toThrow("--lan");
  expect(serveWipe(port, "machine.local")).rejects.toThrow("--lan");
  const preview = await startPreview({ ...options, fake: true });
  ends.push(() => void preview.stop());
  const status = async (host: string, origin?: string) =>
    (
      await fetch(`http://127.0.0.1:${port}/config`, {
        headers: {
          host,
          "x-page-key": preview.pageKey,
          ...(origin ? { origin } : {}),
        },
      })
    ).status;
  const own = `machine.local:${port}`;
  const page = await fetch(`http://127.0.0.1:${port}/`, {
    headers: { host: own },
  });
  expect(page.status).toBe(200);
  // Chrome logs an error for it there.
  expect(page.headers.has("cross-origin-opener-policy")).toBe(false);
  expect(await status(own, `http://${own}`)).toBe(200);
  expect(await status(own, "http://evil.example")).toBe(403);
  for (const host of [`127.0.0.1:${port}`, `other.local:${port}`])
    expect(await status(host)).toBe(403);
});

test("the command with --lan and no --fake ends before it asks for a token", async () => {
  for (const args of [
    ["--lan", "machine.local"],
    ["--lan=machine.local"],
    ["--lan"],
    ["wipe", "--lan", "machine.local"],
  ]) {
    const run = Bun.spawn(
      ["bun", `${import.meta.dir}/serve.ts`, ...args, "--port", "47099"],
      { stdin: "ignore", stdout: "pipe", stderr: "pipe" },
    );
    expect(await run.exited).toBe(1);
    const said =
      (await new Response(run.stdout).text()) +
      (await new Response(run.stderr).text());
    expect(said).toContain("--lan is only for --fake.");
    expect(said).not.toContain("token");
  }
});
