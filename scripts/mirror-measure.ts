// The local mirror's measure (docs/mirror.md, "Measure"): the same "read every room" analysis twice, today (every
// message read from the server each time) and with the mirror (a first fill, then only the diff), against LOCAL
// development only. It counts server requests, JSON-RPC calls, rows and the D1 reads they cost, and the mirror's
// file size and fill time.
//
//   bun run dev                                   # DEV_EMAIL in .dev.vars, loopback only
//   bun scripts/mirror-measure.ts [http://127.0.0.1:8797] [--rooms 20] [--messages 250]
//
// It refuses any origin that is not loopback: never run it against production.
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContentRpcClient } from "../shared/contentRpc";
import { TEST_EMAIL_DOMAIN } from "../shared/testPeople";
import { countingFetch, mirrorStats, mirrorSync, type MirrorStats } from "../cli/mirror";
import { mirrorFile, openMirror } from "../cli/mirrorDb";

const arg = (k: string, d: number) => Number(process.argv[process.argv.indexOf(`--${k}`) + 1]) || d;
const BASE = process.argv[2]?.startsWith("http") ? process.argv[2] : "http://127.0.0.1:8797";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error(`loopback only, not ${BASE}`);
const ROOMS = arg("rooms", 20),
  MESSAGES = arg("messages", 250);
const EMAIL = `mirror-measure-${Date.now().toString(36)}@${TEST_EMAIL_DOMAIN}`;
const cookie = `dev_as=${encodeURIComponent(EMAIL)}`;
const asMe = ((url: string | URL | Request, init?: RequestInit) =>
  fetch(url, { ...init, headers: { ...((init?.headers as Record<string, string>) ?? {}), cookie } })) as typeof fetch;
const rpcUrl = `${BASE}/api/rpc`;

/** D1 reads that a call costs on the server (src/contentRpc.ts, src/book.ts roomSnapshot): each request reads the
 *  membership once per room; room.get also reads the room row, its people, requests, names, avatars, handles and uids. */
const D1 = { request: 1, "room.get": 7 } as const;
const counted = () => {
  const stats = mirrorStats();
  const methods = new Map<string, number>();
  const f = countingFetch(
    (async (url: string | URL | Request, init?: RequestInit) => {
      for (const c of JSON.parse(String(init?.body ?? "[]")) as { method: string }[]) methods.set(c.method, (methods.get(c.method) ?? 0) + 1);
      return asMe(url, init);
    }) as typeof fetch,
    stats,
    { until: 0 },
  );
  return { stats, methods, client: createContentRpcClient(f as typeof fetch, rpcUrl), d1: () => stats.requests * D1.request + (methods.get("room.get") ?? 0) * D1["room.get"] };
};
const row = (what: string, s: MirrorStats, d1: number, ms: number) => ({ what, requests: s.requests, calls: s.calls, rows: s.rows, d1_reads_est: d1, ms });

// ---- seed: rooms with messages in main and two threads (room.command over the content API, as the app sends) ----
const seed = counted();
const roomIds: string[] = [];
for (let r = 0; r < ROOMS; r++) {
  const out = (await (await asMe(`${BASE}/api/books`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: `measure ${r}` }) })).json()) as { id: string };
  roomIds.push(out.id);
  const threads = ["main"];
  for (const t of [0, 1]) {
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    await seed.client.call("room.command", { room: out.id, command: { t: "epic", title: `thread ${t} of room ${r}`, id } });
    threads.push(id);
  }
  for (let i = 0; i < MESSAGES; i += 20) {
    const calls = Array.from({ length: Math.min(20, MESSAGES - i) }, (_, k) => ({
      method: "room.command" as const,
      params: { room: out.id, command: { t: "msg" as const, thread: threads[(i + k) % 3]!, text: `mensagem ${i + k} da sala ${r}: lançamento reunião orçamento ${(i + k) % 7}`, client_id: crypto.randomUUID() } },
    }));
    await seed.client.batch(calls);
  }
}
console.error(`seeded ${ROOMS} rooms × ${MESSAGES} messages as ${EMAIL}`);

/** Today: every message of every room read from the server (messages.list, 100 a page, each thread), the cheapest
 *  read the server has. An analysis (or an agent's read_room loop) pays this each time it runs. */
async function readEverything(seen?: Map<string, string>) {
  const c = counted();
  const t = Date.now();
  let messages = 0;
  for (const room of roomIds) {
    const state = await c.client.call("room.get", { room, thread: "-" });
    if (!state.ok) throw new Error(state.error.message);
    const threads = ["main", ...(state.result as { epics: { id: string }[] }).epics.map((e) => e.id)];
    for (const thread of threads) {
      let cursor: string | undefined;
      for (;;) {
        const page = await c.client.call("messages.list", { room, thread, direction: "before", limit: 100, ...(cursor ? { cursor } : {}) });
        if (!page.ok) throw new Error(page.error.message);
        messages += page.result.items.length;
        for (const m of page.result.items) seen?.set(`${room}:${m.id}`, m.deleted ? "<deleted>" : m.text);
        c.stats.rows += page.result.items.length;
        if (!page.result.hasMore || !page.result.nextCursor) break;
        cursor = page.result.nextCursor;
      }
    }
  }
  return { ...row("today", c.stats, c.d1(), Date.now() - t), messages };
}

const home = mkdtempSync(join(tmpdir(), "mirror-measure-"));
try {
  const before1 = await readEverything();
  // A few changes between the two runs: new messages, an edit, a delete in 3 rooms.
  const change = async () => {
    for (const room of roomIds.slice(0, 3)) {
      const sent = await seed.client.call("room.command", { room, command: { t: "msg", thread: "main", text: "nova depois da primeira análise", client_id: crypto.randomUUID() } });
      void sent;
      const last = await seed.client.call("messages.list", { room, thread: "main", direction: "before", limit: 3 });
      if (last.ok && last.result.items.length >= 3) {
        await seed.client.call("room.command", { room, command: { t: "msg.edit", id: last.result.items[0]!.id, text: "editada depois da primeira análise" } });
        await seed.client.call("room.command", { room, command: { t: "msg.delete", id: last.result.items[1]!.id } });
      }
    }
  };
  await change();
  const before2 = await readEverything();

  // With the mirror: first fill, the same changes, then one sync round (the diff) before the second analysis.
  const mirror = (await openMirror(home, EMAIL))!;
  const fill = counted();
  const sync1 = mirrorSync({ mirror, client: fill.client, stats: fill.stats, budget: 10_000 });
  let t = Date.now();
  await sync1.round(roomIds);
  const after1 = row("mirror: first fill", fill.stats, fill.d1(), Date.now() - t);
  const count = (mirror.db.prepare("SELECT count(*) AS n FROM messages").get() as { n: number }).n;
  await change();
  const diff = counted();
  const sync2 = mirrorSync({ mirror, client: diff.client, stats: diff.stats, budget: 10_000 });
  t = Date.now();
  await sync2.round(roomIds, { all: true });
  const after2 = row("mirror: second run, no hub (room.get resume per room)", diff.stats, diff.d1(), Date.now() - t);
  // With the hub: it heard the room events (here: read back with events.since, as the hub does after a reconnect),
  // so only the changed ids are read (messages.getMany), and no room.get.
  const seqNow = await seed.client.call("events.since", { seq: 0 });
  const seq0 = seqNow.ok ? seqNow.result.seq : 0;
  await change();
  await new Promise((r) => setTimeout(r, 1500)); // the Book's outbox sends room events after 150 ms (docs/content-rpc.md, "Cost")
  const hub = counted();
  const sync3 = mirrorSync({ mirror, client: hub.client, stats: hub.stats, budget: 10_000 });
  t = Date.now();
  const evs = await hub.client.call("events.since", { seq: seq0 });
  if (!evs.ok || evs.result.reset) throw new Error("events.since reset");
  await Promise.all(evs.result.events.map((e) => sync3.notice(e, true)));
  const after3 = { ...row("mirror: third run, with the hub (room events → getMany)", hub.stats, hub.d1(), Date.now() - t), events: evs.result.events.length };
  // The mirror equals the server: every message, its text, edits and deletes.
  const server = new Map<string, string>();
  await readEverything(server);
  const mine = new Map(
    (mirror.db.prepare("SELECT room_id, id, text, deleted FROM messages").all() as { room_id: string; id: number; text: string; deleted: number | null }[]).map((m) => [`${m.room_id}:${m.id}`, m.deleted ? "<deleted>" : m.text]),
  );
  const same = server.size === mine.size && [...server].every(([k, v]) => mine.get(k) === v);
  if (!same)
    console.error("differ:", JSON.stringify([...new Set([...server.keys(), ...mine.keys()])].filter((k) => server.get(k) !== mine.get(k)).map((k) => [k, server.get(k)?.slice(0, 40), mine.get(k)?.slice(0, 40)])));
  // The analysis itself, local: zero server reads.
  t = Date.now();
  const local = mirror.db.prepare("SELECT room_id, count(*) AS n, sum(length(text)) AS chars FROM messages GROUP BY room_id").all().length;
  const localMs = Date.now() - t;
  mirror.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const file = mirrorFile(home, EMAIL);
  const bytes = statSync(file).size;
  mirror.close();
  console.log(
    JSON.stringify(
      {
        setup: { rooms: ROOMS, messages_per_room: MESSAGES, base: BASE },
        runs: [before1, before2, after1, after2, after3],
        mirror_equals_server: same,
        compared_messages: server.size,
        local_query: { rooms: local, ms: localMs, server_requests: 0 },
        mirror: { messages: count, bytes, bytes_per_message: Math.round(bytes / Math.max(1, count)) },
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
