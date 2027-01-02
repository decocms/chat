// The local message mirror (cli/mirror.ts, cli/mirrorDb.ts, docs/mirror.md): fill with the cutoff, diffs by resume and
// by live events (edits, deletes), refill after a gap, privacy, lost access, 429, the read-only SQL guard, search.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ContentErrorCode, type ContentRpcClient } from "../shared/contentRpc";
import type { Message } from "../shared/room";
import { countingFetch, mirrorRoom, mirrorStats, mirrorSync } from "./mirror";
import { clearMirrors, mirrorFile, openMirror, openMirrorReadOnly, readOnlySql, searchMirror } from "./mirrorDb";

const ME = "ana@example.com",
  BIA = "bia@example.com",
  DAY = 86_400_000,
  NOW = Date.UTC(2027, 0, 2);

/** One room on a fake server: messages by id, a change log (rev), membership, and a 429 switch. */
function fakeServer() {
  const msgs = new Map<number, Message>();
  const changed = new Map<number, number>(); // id → rev
  const s = { rev: 1, member: true, limited: false, calls: [] as string[], privateTo: new Map<number, string>(), resumeOk: true };
  const put = (m: Message) => {
    msgs.set(m.id, m);
    changed.set(m.id, ++s.rev);
  };
  const visible = (id: number) => msgs.has(id) && (!s.privateTo.has(id) || s.privateTo.get(id) === ME);
  const state = (resume?: { since: number; rev: number }) => {
    const all = [...msgs.values()].filter((m) => visible(m.id)).sort((a, b) => a.id - b.id);
    const messages = resume && s.resumeOk ? all.filter((m) => m.id > resume.since || (changed.get(m.id) ?? 0) > resume.rev) : all.slice(-5);
    return {
      t: "state",
      me: ME,
      book: { title: "Sala Teste", owner: ME },
      messages,
      epics: [{ id: "e1", title: "Lançamento do site", tasks: [{ id: "t1", title: "Publicar", done: false, status: "todo", owner: null, due: null }], owner: null, status: null }],
      roomTasks: [],
      docs: { e1: "Plano: publicar na segunda" },
      doc: "Doc da sala",
      members: [ME, BIA],
      online: [],
      suggestions: [],
      at: NOW,
      eh: "h1",
      rev: s.rev,
      ...(resume && s.resumeOk ? { resume: true, epicsSame: true, epics: [] } : {}),
    };
  };
  const answer = (method: string, p: Record<string, any>) => {
    s.calls.push(method);
    if (!s.member) return { error: { code: ContentErrorCode.FORBIDDEN, message: "not a member of this room" } };
    if (method === "room.get") return { result: state(p.resume) };
    if (method === "messages.getMany") {
      const ids = p.ids as number[];
      return { result: { items: ids.filter(visible).map((id) => msgs.get(id)!), acks: [], missing: ids.filter((id) => !visible(id)) } };
    }
    return { error: { code: -32601, message: "no" } };
  };
  const fetcher = async (_url: string | URL | Request, init?: RequestInit) => {
    if (s.limited) return new Response("", { status: 429, headers: { "retry-after": "10" } });
    const body = JSON.parse(String(init!.body)) as { id: number; method: string; params: Record<string, unknown> }[];
    return Response.json(body.map((c) => ({ jsonrpc: "2.0", id: c.id, ...answer(c.method, c.params) })));
  };
  return { s, msgs, put, fetcher };
}
const msg = (id: number, ts: number, text: string, extra: Partial<Message> = {}): Message => ({ id, thread: "main", author: BIA, ts, text, ...extra });

let home = "";
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "mirror-test-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

async function setup() {
  const server = fakeServer();
  const mirror = (await openMirror(home, ME))!;
  const stats = mirrorStats();
  const backoff = { until: 0 };
  const { createContentRpcClient } = await import("../shared/contentRpc");
  const client: ContentRpcClient = createContentRpcClient(countingFetch(server.fetcher as typeof fetch, stats, backoff, () => NOW), "http://x/api/rpc");
  const sync = mirrorSync({ mirror, client, stats, now: () => NOW });
  return { server, mirror, stats, backoff, sync };
}
const rows = (mirror: NonNullable<Awaited<ReturnType<typeof openMirror>>>, sql: string, ...p: unknown[]) => mirror.db.prepare(sql).all(...p) as Record<string, unknown>[];

test("file: 0600, WAL, one account; sign-out deletes it", async () => {
  const mirror = (await openMirror(home, ME))!;
  expect(statSync(mirrorFile(home, ME)).mode & 0o777).toBe(0o600);
  expect((mirror.db.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
  expect(mirror.getMeta("account")).toBe(ME);
  mirror.close();
  clearMirrors(home);
  expect(() => statSync(mirrorFile(home, ME))).toThrow();
});

test("fill: the last 90 days only, with threads, tasks and docs", async () => {
  const { server, mirror, sync, stats } = await setup();
  server.put(msg(1, NOW - 200 * DAY, "velho demais"));
  server.put(msg(2, NOW - 91 * DAY, "quase"));
  for (let i = 3; i <= 2500; i++) server.put(msg(i, NOW - 30 * DAY + i * 1000, `mensagem ${i}`, i % 2 ? { thread: "e1" } : {}));
  await sync.round(["r1"]);
  const ids = rows(mirror, "SELECT id FROM messages WHERE room_id = 'r1' ORDER BY id").map((r) => r.id);
  expect(ids.length).toBe(2498);
  expect(ids[0]).toBe(3);
  expect(rows(mirror, "SELECT title, doc FROM threads")).toEqual([{ title: "Lançamento do site", doc: "Plano: publicar na segunda" }]);
  expect(rows(mirror, "SELECT thread_id, title FROM tasks")).toEqual([{ thread_id: "e1", title: "Publicar" }]);
  expect(mirror.cursor("r1")).toMatchObject({ newest_id: 2500, rev: server.s.rev, from_ts: NOW - 90 * DAY });
  // 1 room.get + 2 ranges of 2000 ids: 3 HTTP requests for 2500 messages
  expect(stats.requests).toBe(3);
});

test("resume: only what changed since the rev, edits and deletes applied", async () => {
  const { server, mirror, sync, stats } = await setup();
  for (let i = 1; i <= 50; i++) server.put(msg(i, NOW - DAY + i, `linha ${i}`));
  await sync.round(["r1"]);
  server.put(msg(10, NOW - DAY + 10, "linha 10 corrigida", { edited: NOW }));
  server.put(msg(20, NOW - DAY + 20, "", { deleted: NOW }));
  server.put(msg(51, NOW, "nova"));
  const before = stats.rows;
  await sync.round(["r1"]);
  expect(stats.rows - before).toBe(3); // the 3 changed rows, not the room
  expect(rows(mirror, "SELECT text, edited FROM messages WHERE id = 10")).toEqual([{ text: "linha 10 corrigida", edited: NOW }]);
  expect(rows(mirror, "SELECT text, deleted FROM messages WHERE id = 20")).toEqual([{ text: "", deleted: NOW }]);
  expect(rows(mirror, "SELECT count(*) AS n FROM messages")).toEqual([{ n: 51 }]);
  // FTS follows the edit: the old words are gone, the new ones are found
  const db = (await openMirrorReadOnly(home, ME))!;
  expect(searchMirror(db, "corrigida").messages.map((m) => m.message_id)).toEqual([10]);
  expect(searchMirror(db, "linha 20").messages).toEqual([]);
});

test("live events: new, edit and delete read by id, within the event", async () => {
  const { server, mirror, sync } = await setup();
  for (let i = 1; i <= 5; i++) server.put(msg(i, NOW - DAY + i, `oi ${i}`));
  await sync.round(["r1"], { live: true });
  server.put(msg(6, NOW, "chegou agora"));
  await sync.notice({ book: "r1", ids: [6], kind: "new" });
  server.put(msg(2, NOW - DAY + 2, "oi editado", { edited: NOW }));
  await sync.notice({ book: "r1", ids: [2], kind: "edit" });
  server.msgs.delete(3); // gone for this person (hard delete, or now private)
  await sync.notice({ book: "r1", ids: [3], kind: "delete" });
  expect(rows(mirror, "SELECT id, text FROM messages ORDER BY id")).toEqual([
    { id: 1, text: "oi 1" },
    { id: 2, text: "oi editado" },
    { id: 4, text: "oi 4" },
    { id: 5, text: "oi 5" },
    { id: 6, text: "chegou agora" },
  ]);
});

test("a whole state after a gap refills; after no gap it keeps the room", async () => {
  const { server, mirror, sync, stats } = await setup();
  for (let i = 1; i <= 20; i++) server.put(msg(i, NOW - DAY + i, `m ${i}`));
  await sync.round(["r1"], { live: true });
  server.s.resumeOk = false; // the resume is too old: the server sends a whole state
  server.msgs.delete(7); // a change the mirror never heard of
  await sync.round(["r1"], { all: true, live: true });
  expect(stats.refilled).toBe(0); // live: the state's lists are enough
  expect(rows(mirror, "SELECT count(*) AS n FROM messages")).toEqual([{ n: 20 }]);
  sync.gap();
  await sync.round(["r1"]);
  expect(stats.refilled).toBe(1);
  expect(rows(mirror, "SELECT count(*) AS n FROM messages WHERE id = 7")).toEqual([{ n: 0 }]);
});

test("privacy: another person's private message or Claude ask is never stored", async () => {
  const { server, mirror, sync } = await setup();
  server.put(msg(1, NOW - 10, "⏸ Seu Claude quer rodar rm -rf", { kind: "agent" }));
  server.put(msg(2, NOW - 9, "Aprovar", { reply_to: 1 }));
  server.put(msg(3, NOW - 8, "⏸ Seu Claude quer ler um arquivo", { kind: "agent", author: ME }));
  server.put(msg(4, NOW - 7, "só para a Bia"));
  server.s.privateTo.set(4, BIA); // private_to on the server: answered as missing
  server.put(msg(5, NOW - 6, "público"));
  await sync.round(["r1"]);
  expect(rows(mirror, "SELECT id FROM messages ORDER BY id").map((r) => r.id)).toEqual([3, 5]);
  // A message that becomes private after it was mirrored goes with the next event about it.
  server.s.privateTo.set(5, BIA);
  await sync.notice({ book: "r1", ids: [5], kind: "edit" });
  expect(rows(mirror, "SELECT id FROM messages ORDER BY id").map((r) => r.id)).toEqual([3]);
});

test("lost access: the room and all its rows go", async () => {
  const { server, mirror, sync, stats } = await setup();
  server.put(msg(1, NOW, "oi"));
  await sync.round(["r1"]);
  expect(mirror.cursor("r1")).not.toBeNull();
  server.s.member = false;
  await sync.round(["r1"]);
  expect(stats.dropped).toBe(1);
  expect(mirror.cursor("r1")).toBeNull();
  expect(rows(mirror, "SELECT (SELECT count(*) FROM messages) + (SELECT count(*) FROM threads) + (SELECT count(*) FROM tasks) AS n")).toEqual([{ n: 0 }]);
});

test("429: the round stops, backs off without more requests, and leaves the rest", async () => {
  const { server, sync, stats, backoff } = await setup();
  server.put(msg(1, NOW, "oi"));
  server.s.limited = true;
  const out = await sync.round(["r1", "r2", "r3", "r4", "r5", "r6"]);
  expect(out.left.length).toBeGreaterThan(0);
  expect(backoff.until).toBe(NOW + 10_000);
  expect(stats.requests).toBeLessThanOrEqual(4); // at most the 4 parallel first reads; the rest never sent
  const sent = stats.requests;
  await sync.round(["r1"]); // still inside retry-after: nothing goes out
  expect(stats.requests).toBe(sent);
});

test("budget: a round makes at most its budget of requests", async () => {
  const server = fakeServer();
  for (let i = 1; i <= 100; i++) server.put(msg(i, NOW - i, `x ${i}`));
  const mirror = (await openMirror(home, ME))!;
  const stats = mirrorStats();
  const { createContentRpcClient } = await import("../shared/contentRpc");
  const client = createContentRpcClient(countingFetch(server.fetcher as typeof fetch, stats, { until: 0 }), "http://x/api/rpc");
  const sync = mirrorSync({ mirror, client, stats, now: () => NOW, budget: 5 });
  const out = await sync.round(Array.from({ length: 10 }, (_, i) => `r${i}`));
  expect(stats.requests).toBe(5);
  expect(out.left.length).toBeGreaterThan(0);
});

test("sql: only one SELECT; the connection refuses writes anyway", async () => {
  const { server, sync } = await setup();
  server.put(msg(1, NOW, "oi"));
  await sync.round(["r1"]);
  expect(readOnlySql("SELECT count(*) FROM messages")).toBeNull();
  expect(readOnlySql("with x as (select 1) select * from x;")).toBeNull();
  expect(readOnlySql("SELECT 'delete' AS word")).toBeNull();
  for (const bad of ["DELETE FROM messages", "select 1; drop table messages", "PRAGMA query_only = OFF", "ATTACH 'x' AS y", "  update rooms set title = ''", "WITH x AS (SELECT 1) DELETE FROM messages"])
    expect(readOnlySql(bad)).not.toBeNull();
  const db = (await openMirrorReadOnly(home, ME))!;
  expect(() => db.exec("DELETE FROM messages")).toThrow();
  expect((db.prepare("SELECT count(*) AS n FROM messages").get() as { n: number }).n).toBe(1);
});

test("search and local read: accents and prefixes; a room not fresh is not answered locally", async () => {
  const { server, mirror, sync } = await setup();
  server.put(msg(1, NOW - 5, "Reunião sobre o lançamento"));
  await sync.round(["r1"], { live: true });
  const db = (await openMirrorReadOnly(home, ME))!;
  const found = searchMirror(db, "reuniao lanca");
  expect(found.messages.map((m) => m.message_id)).toEqual([1]);
  expect(found.epics.map((e) => e.title)).toEqual([]);
  expect(searchMirror(db, "lancamento").epics.map((e) => e.title)).toEqual(["Lançamento do site"]);
  expect(mirrorRoom(mirror, "r1", NOW)?.room.messages.map((m) => m.id)).toEqual([1]);
  mirror.setLive(false);
  expect(mirrorRoom(mirror, "r1", NOW + 11 * 60_000)).toBeNull();
});

test("fill: a room larger than a round's budget goes on where it stopped, round after round", async () => {
  const server = fakeServer();
  for (let i = 1; i <= 9000; i++) server.put(msg(i, NOW - DAY + i, `m ${i}`));
  const mirror = (await openMirror(home, ME))!;
  const stats = mirrorStats();
  const { createContentRpcClient } = await import("../shared/contentRpc");
  const client = createContentRpcClient(countingFetch(server.fetcher as typeof fetch, stats, { until: 0 }), "http://x/api/rpc");
  const sync = mirrorSync({ mirror, client, stats, now: () => NOW, budget: 3 });
  await sync.round(["r1"]);
  expect(mirror.cursor("r1")).toMatchObject({ filled_at: null, fill_next: 9000 - 2 * 2000 });
  expect(rows(mirror, "SELECT count(*) AS n FROM messages")).toEqual([{ n: 4000 }]);
  for (let i = 0; i < 5 && !mirror.cursor("r1")?.filled_at; i++) await sync.round();
  expect(mirror.cursor("r1")).toMatchObject({ fill_next: null, filled_at: NOW });
  expect(rows(mirror, "SELECT count(*) AS n FROM messages")).toEqual([{ n: 9000 }]);
  expect(stats.requests).toBe(1 + 5); // one room.get and five ranges: nothing read twice
});

test("history: a partial 90-day fill restarts for all history and keeps the rows it has", async () => {
  const { server, mirror } = await setup();
  server.put(msg(1, NOW - 200 * DAY, "older row"));
  server.put(msg(2, NOW - 91 * DAY, "just outside the cutoff"));
  server.put(msg(2001, NOW - 40 * DAY, "warm row"));
  for (let id = 3997; id <= 4001; id++) server.put(msg(id, NOW - DAY, "recent row"));
  const { createContentRpcClient } = await import("../shared/contentRpc");
  const client = createContentRpcClient(server.fetcher as typeof fetch, "http://x/api/rpc");
  const sync = mirrorSync({ mirror, client, now: () => NOW, budget: 2 });
  const ids = () => rows(mirror, "SELECT id FROM messages ORDER BY id").map((row) => row.id);
  const recent = [3997, 3998, 3999, 4000, 4001];

  expect((await sync.round(["r1"])).left).toEqual(["r1"]);
  expect(mirror.cursor("r1")).toMatchObject({ filled_at: null, fill_next: 2001, from_ts: NOW - 90 * DAY });
  expect(ids()).toEqual(recent);
  sync.history();
  expect((await sync.round()).left).toEqual(["r1"]);
  expect(mirror.cursor("r1")).toMatchObject({ filled_at: null, fill_next: 2001, from_ts: 0 });
  expect(ids()).toEqual(recent);
  await sync.round();
  expect(mirror.cursor("r1")).toMatchObject({ filled_at: NOW, fill_next: null, from_ts: 0 });
  expect(ids()).toEqual([1, 2, 2001, ...recent]);
});

test("history: a restarted hub repairs a live room that was marked filled at the old cutoff", async () => {
  const { server, mirror, sync } = await setup();
  server.put(msg(1, NOW - 200 * DAY, "older row"));
  server.put(msg(2, NOW - DAY, "warm row"));
  await sync.round(["r1"], { live: true });
  mirror.setMeta("days", "all");
  expect(mirror.cursor("r1")).toMatchObject({ filled_at: NOW, from_ts: NOW - 90 * DAY, live: 1 });
  expect(mirrorRoom(mirror, "r1", NOW)).toBeNull();
  mirror.close();

  const { hubMirror } = await import("./mirror");
  const hub = (await hubMirror({ home, account: ME, fetch: server.fetcher as typeof fetch, url: "http://x/api/rpc" }))!;
  try {
    for (let attempt = 0; attempt < 175 && hub.mirror.cursor("r1")?.from_ts !== 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(hub.mirror.cursor("r1")).toMatchObject({ fill_next: null, from_ts: 0 });
    expect(mirrorRoom(hub.mirror, "r1", Date.now())?.room.messages.map((message) => message.id)).toEqual([1, 2]);
  } finally {
    hub.close();
  }
});

test("history: a manual request during the hub's range read never finishes at the old cutoff", async () => {
  const server = fakeServer();
  server.put(msg(1, NOW - 200 * DAY, "older row"));
  server.put(msg(2, NOW - DAY, "warm row"));
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let held = false;
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    const batch = JSON.parse(String(init?.body)) as { method: string }[];
    if (!held && batch.some((call) => call.method === "messages.getMany")) {
      held = true;
      started.resolve();
      await release.promise;
    }
    return server.fetcher(url, init);
  };
  const { hubMirror } = await import("./mirror");
  const hub = (await hubMirror({ home, account: ME, fetch: fetcher as typeof fetch, url: "http://x/api/rpc", budget: 2, paceMs: 5 }))!;
  try {
    const running = hub.round(["r1"]);
    await started.promise;
    hub.history();
    const manual = hub.round(["r1"]);
    release.resolve();
    expect((await manual).left).toEqual(["r1"]);
    await running;
    expect(hub.mirror.cursor("r1")?.filled_at).toBeNull();
    for (let attempt = 0; attempt < 100 && !hub.mirror.cursor("r1")?.filled_at; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(hub.mirror.cursor("r1")).toMatchObject({ fill_next: null, from_ts: 0 });
    expect(rows(hub.mirror, "SELECT id FROM messages ORDER BY id")).toEqual([{ id: 1 }, { id: 2 }]);
  } finally {
    release.resolve();
    hub.close();
  }
});

test("history: a room the active round already visited gets another round", async () => {
  const { server, mirror, sync } = await setup();
  server.put(msg(1, NOW - 200 * DAY, "older row"));
  server.put(msg(2, NOW - DAY, "warm row"));
  await sync.round(["r1", "r2"]);
  mirror.close();

  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let held = false;
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    const batch = JSON.parse(String(init?.body)) as { method: string; params: { room: string } }[];
    if (!held && batch.some((call) => call.method === "room.get" && call.params.room === "r2")) {
      held = true;
      started.resolve();
      await release.promise;
    }
    return server.fetcher(url, init);
  };
  const { hubMirror } = await import("./mirror");
  const hub = (await hubMirror({ home, account: ME, fetch: fetcher as typeof fetch, url: "http://x/api/rpc", budget: 4, paceMs: 5 }))!;
  try {
    const running = hub.round();
    await started.promise;
    for (let attempt = 0; attempt < 100 && hub.mirror.cursor("r1")?.synced_at === NOW; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(hub.mirror.cursor("r1")?.synced_at).not.toBe(NOW);
    hub.history();
    release.resolve();
    expect((await running).left).toEqual([]);
    expect(hub.mirror.cursor("r1")?.filled_at).toBeNull();
    for (let attempt = 0; attempt < 100 && !hub.mirror.cursor("r1")?.filled_at; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(hub.mirror.cursor("r1")).toMatchObject({ fill_next: null, from_ts: 0 });
    expect(rows(hub.mirror, "SELECT id FROM messages WHERE room_id = 'r1' ORDER BY id")).toEqual([{ id: 1 }, { id: 2 }]);
  } finally {
    release.resolve();
    hub.close();
  }
});

test("hub: the first fill goes on by itself until every room is filled", async () => {
  const server = fakeServer();
  for (let i = 1; i <= 5000; i++) server.put(msg(i, Date.now() - DAY + i, `m ${i}`));
  const { hubMirror } = await import("./mirror");
  const hub = (await hubMirror({ home, account: ME, fetch: server.fetcher as typeof fetch, url: "http://x/api/rpc", budget: 2, paceMs: 5 }))!;
  void hub.round(["r1", "r2"]);
  void hub.round(["r3"]); // a `mirror sync` while a round runs: its rooms are not lost
  const filled = () => ["r1", "r2", "r3"].every((id) => hub.mirror.cursor(id)?.filled_at);
  for (let i = 0; i < 200 && !filled(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(filled()).toBe(true);
  expect(hub.mirror.getMeta("pending")).toBe("[]");
  hub.close();
});

/** A message shaped like real ones: long text, an agent's fields, some with a mention link, null fields and a
 *  client_id, as messages.getMany sends them. */
const realistic = (id: number): Message =>
  ({
    id,
    thread: id % 3 ? "main" : "e1",
    author: id % 2 ? ME : BIA,
    ts: NOW - DAY + id,
    text: `${id % 5 < 2 ? "[@Bia](https://chat.decocms.com/u/0b5e1a2c3d4e5f60718293a4b5) " : ""}Subi o deploy da vitrine nova e conferi o checkout; ${"o cupom de frete grátis aplica no carrinho e a página de produto carrega em menos de dois segundos. ".repeat(4)}`,
    kind: id % 2 ? "agent" : null,
    via: id % 2 ? "Claude Opus 5.5" : null,
    agent_id: id % 2 ? "a_0123456789abcdef0123456789abcdef" : undefined,
    agent_name: id % 2 ? "claude" : undefined,
    agent_kind: id % 2 ? "claude" : undefined,
    card: null,
    choices: null,
    poll: null,
    reply_to: null,
    edited: null,
    deleted: null,
    for_who: null,
    tag: null,
    client_id: crypto.randomUUID(),
  }) as unknown as Message;

test("size: no field stored twice; a message reads back as the server sent it", async () => {
  const { server, mirror, sync } = await setup();
  for (let i = 1; i <= 2000; i++) server.put(realistic(i));
  await sync.round(["r1"]);
  const row = rows(mirror, "SELECT json, search FROM messages WHERE id = 3")[0] as { json: string; search: string | null };
  expect(Object.keys(JSON.parse(row.json)).sort()).toEqual(["agent_kind", "agent_name", "via"]);
  expect(row.search).toBeNull(); // no link: the flat text is the text
  expect(rows(mirror, "SELECT search FROM messages WHERE id = 1")[0]!.search).toStartWith("@Bia Subi o deploy");
  expect(Object.keys(JSON.parse(String(rows(mirror, "SELECT state FROM rooms")[0]!.state)))).not.toContain("epics");
  // The reader gets the message back (without the nulls and the sender tab's client_id), and the room its threads.
  const { client_id: _c, ...sent } = realistic(1) as Message & { client_id: string };
  const clean = Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== null && v !== undefined));
  const room = mirror.room("r1")!;
  expect(room.messages[0]).toEqual(clean as unknown as Message);
  expect(room.epics.map((e) => [e.title, e.tasks.map((t) => t.title)])).toEqual([["Lançamento do site", ["Publicar"]]]);
  expect(room.docs).toEqual({ e1: "Plano: publicar na segunda" });
  // Search still finds the flat words of a message with a link, and of one without.
  const db = (await openMirrorReadOnly(home, ME))!;
  expect(searchMirror(db, "bia vitrine", undefined, 5000).messages.length).toBe(800);
  expect(searchMirror(db, "cupom frete", undefined, 5000).messages.length).toBe(2000);
  mirror.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const perMessage = statSync(mirrorFile(home, ME)).size / 2000;
  expect(perMessage).toBeLessThan(1400);
});

test("schema: a file of another schema version is deleted and made again", async () => {
  const old = (await openMirror(home, ME))!;
  old.setMeta("schema_version", "1");
  old.db.exec("INSERT INTO rooms (id, state, from_ts, synced_at) VALUES ('r1', '{}', 0, 0)");
  old.close();
  const mirror = (await openMirror(home, ME))!;
  expect(mirror.getMeta("schema_version")).toBe("2");
  expect(mirror.rooms()).toEqual([]);
});
