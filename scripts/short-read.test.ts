// The short read_room (src/shortRead.ts, Book.agentRead), through the MCP handler over the room's own code and schema in
// a real SQLite. The rule that matters most: no new message is lost. One that does not fit is counted and comes in the
// next read.
//   bun test scripts/short-read.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import { shadowDiff } from "../cli/replicaRead";
import { READ_INDEX_MAX, READ_MESSAGE_CHARS } from "../src/shortRead";

// The same stub as the other room tests: one module for every file of a `bun test` run.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
mock.module("../dist-mcp/index.html", () => ({ default: "" }));
const { handleAgentMcp } = await import("../src/agent");
// Its own copy of the module: the schema is made once per copy, and another test file of the run may have made it.
const { ensureSchema } = (await import(`${"../src/index"}?short-read`)) as typeof import("../src/index");
const { Book } = await import("../src/book");

const ANA = "ana@example.test";
const BIA = "bia@example.test";
const ROOM = "aaaaaaaaaaaa";
const NOW = Date.now();
const DAY = 864e5;

/** A D1 shim on bun:sqlite. */
function d1(raw: Database) {
  const stmt = (sql: string, args: unknown[] = []) => {
    const all = () => raw.query(sql).all(...(args as string[]));
    return {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async () => all()[0] ?? null,
      all: async () => ({ results: all(), meta: { changes: 0 } }),
      run: async () => ({ results: [], meta: { changes: raw.query(sql).run(...(args as string[])).changes } }),
    };
  };
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (all: ReturnType<typeof stmt>[]) => {
      const out = [];
      for (const s of all) out.push(await s.run());
      return out;
    },
  };
}
const made = new Database(":memory:");
await ensureSchema(d1(made) as never);
const EMPTY = made.serialize();

type Message = { id: number; epic_id: string; text: string; edited?: boolean; from_your_human: boolean };
type Thread = {
  id: string;
  title: string;
  status: string;
  doc?: string;
  tasks?: { id: string; vibe_notes?: string[] }[];
  recent_messages?: { id: number; text: string; cut?: boolean; from_your_human?: boolean }[];
  new_messages?: number;
  answer?: boolean;
  from_message_id?: number;
  vibe_notes?: string[];
  task_notes?: { id: string; vibe_notes: string[] }[];
};
type Read = {
  room_id: string;
  title: string;
  last_id: number;
  doc?: string;
  messages: Message[];
  messages_left?: { new?: number; edited?: number; earlier?: number };
  main_recent_messages?: { id: number }[];
  epics: Thread[];
  epics_left_out?: { open: number; done: number; with_vibe_notes?: string[] };
  epic_not_found?: string;
  unacked: { message_id: number }[];
  due_reminders: { message_id: number }[];
  brief_requests?: { brief_id: number; epic_id: string }[];
  how_to_answer: string;
};

async function world() {
  const raw = Database.deserialize(EMPTY);
  const DB = d1(raw);
  for (const [email, handle] of [[ANA, "ana"], [BIA, "bia"]] as const) {
    raw.run(`INSERT INTO users (email, handle, created_at) VALUES (?, ?, 1)`, [email, handle]);
    raw.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, email]);
  }
  raw.run(`INSERT INTO books (id, title, owner, created_at, updated_at) VALUES (?, 'Room', ?, 1, 1)`, [ROOM, ANA]);
  const db = new Database(":memory:");
  const sql = {
    exec(text: string, ...args: (string | number | null)[]) {
      // The schema is many statements in one call.
      if (!args.length && /^\s*(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE)/i.test(text)) {
        db.run(text);
        return { toArray: () => [], one: () => undefined, [Symbol.iterator]: () => [][Symbol.iterator]() };
      }
      const rows = db.query(text).all(...args) as Record<string, unknown>[];
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const pending: Promise<unknown>[] = [];
  const waitUntil = (p: Promise<unknown>) => void pending.push(p.catch(() => {}));
  const stub = new Proxy({}, { get: (_, k) => (k === "then" ? undefined : async () => (k === "fetch" ? Response.json({}) : [])) });
  const env = { DB, MCP_LIMIT: { limit: async () => ({ success: true }) } } as Record<string, unknown>;
  env.PEOPLE = { idFromName: (n: string) => n, get: () => stub };
  const ctx = {
    storage: { sql, setAlarm: async () => {}, getAlarm: async () => null, transactionSync: (f: () => unknown) => f() },
    waitUntil,
    getWebSockets: () => [],
    setWebSocketAutoResponse: () => {},
    blockConcurrencyWhile: (f: () => unknown) => f(),
    id: { name: ROOM },
  };
  // In a run of all the tests, the stub of the first file is the one in use, and it may not keep ctx and env.
  const book = Object.assign(Object.create(Book.prototype) as InstanceType<typeof Book>, { ctx, env });
  Object.assign(book, Reflect.construct(Book, [ctx, env]), { ctx, env });
  env.BOOK = {
    idFromName: (n: string) => n,
    get: () =>
      new Proxy(book, {
        // Only the read is the room's own code: receipts and presence are other tests.
        get: (o, k) => (k === "agentRead" ? o.agentRead.bind(o) : Reflect.get(stub, k)),
      }),
  };
  const session = "session-short-read";
  const sid = `s_${createHash("sha256").update(`claude-code:${session}`).digest("hex").slice(0, 32)}`;
  const call = async <T>(name: string, args: object): Promise<T> => {
    const res = await handleAgentMcp(
      new Request("https://chat.example/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "mcp-session-id": sid,
          "x-deco-chat-session": session,
          "x-deco-chat-machine": `m_${"1".repeat(32)}`,
          "x-deco-chat-folder": "f".repeat(32),
          "x-deco-chat-cli": "1.10.146",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { room_id: ROOM, ...args } } }),
      }),
      env as never,
      { waitUntil } as never,
      { email: ANA, client: "Claude Code" },
    );
    await Promise.all(pending);
    const body = (await res.json()) as { result: { isError?: boolean; content: { text: string }[] } };
    if (body.result.isError) throw new Error(body.result.content[0]!.text);
    return JSON.parse(body.result.content[0]!.text) as T;
  };
  await call("wait_for_messages", { timeout_seconds: 0 }); // links the session's agent
  let id = 0;
  const say = (thread: string, text: string, o: { author?: string; ts?: number; tag?: string; for_who?: string } = {}) => {
    db.run(`INSERT INTO messages (id, thread, author, text, ts, tag, for_who) VALUES (?, ?, ?, ?, ?, ?, ?)`, [
      ++id, thread, o.author ?? BIA, text, o.ts ?? NOW, o.tag ?? null, o.for_who ?? null,
    ]);
    return id;
  };
  const meta = (k: string, v: string) => db.run(`INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)`, [k, v]);
  const thread = (name: string, o: { doc?: string; done?: boolean; tasks?: number; ts?: number } = {}) => {
    const from = say("main", `start ${name}`, { ts: o.ts });
    db.run(`INSERT INTO epics (id, title, ts, from_msg, done, status) VALUES (?, ?, ?, ?, ?, 'doing')`, [name, `Thread ${name}`, o.ts ?? NOW, from, o.done ? 1 : 0]);
    if (o.doc) meta(`doc:${name}`, o.doc);
    for (let i = 0; i < (o.tasks ?? 0); i++)
      db.run(`INSERT INTO tasks (id, epic_id, title, done, ts, status) VALUES (?, ?, ?, 0, ?, 'todo')`, [`${name}-k${i}`, name, `Task ${i} of ${name}: a line of usual length for a task`, i]);
    return from;
  };
  const read = (args: object = {}) => call<Read>("read_room", args);
  return { db, say, meta, thread, read };
}
const size = (x: unknown) => JSON.stringify(x).length;
const ids = (r: Read) => r.messages.map((m) => m.id);

test("a room of 157 threads: only the thread with news comes whole", async () => {
  const { say, thread, read, meta } = await world();
  meta("doc", "# Room\n".padEnd(2_600, "r"));
  for (let i = 0; i < 157; i++) {
    const old = NOW - (i < 40 ? 1 : 30) * DAY;
    thread(`t${i}`, { doc: `# T${i}\n`.padEnd(i % 3 ? 900 : 2_600, "d"), done: i >= 122, tasks: 4, ts: old });
    for (let k = 0; k < 20; k++) say(`t${i}`, `old ${k} `.padEnd(400, "x"), { ts: old });
  }
  await read(); // first read: the session is up to date
  const quietFull = await read({ full: true });
  const quiet = await read();
  const asked = say("t7", "Can you look at this?", { author: ANA });
  const before = await read({ full: true, all: true });
  const news = await read();
  const one = await read({ epic_id: "t7" });
  console.log("read_room sizes:", { quiet: { before: size(quietFull), after: size(quiet) }, one_new_message: { before: size(before), after: size(news) }, epic_id: size(one) });

  expect(quietFull.epics).toHaveLength(157);
  expect(size(quietFull)).toBeGreaterThan(200_000);
  expect(size(quiet)).toBeLessThan(25_000);
  expect(size(news)).toBeLessThan(35_000);
  expect(quiet.messages).toEqual([]);
  expect(quiet.epics.every((e) => e.doc === undefined && e.tasks === undefined)).toBe(true);
  expect(quiet.epics).toHaveLength(READ_INDEX_MAX);
  expect(quiet.epics_left_out).toMatchObject({ open: 122 - READ_INDEX_MAX, done: 35 });

  expect(ids(news)).toEqual([asked]);
  const whole = news.epics.filter((e) => e.doc);
  expect(whole.map((e) => e.id)).toEqual(["t7"]);
  expect(whole[0]!.tasks).toHaveLength(4);
  expect(whole[0]!.recent_messages).toHaveLength(15);
  // Context is not a request, and does not repeat the new message.
  expect(whole[0]!.recent_messages!.some((m) => m.id === asked || "from_your_human" in m)).toBe(false);
  expect(news.unacked.map((m) => m.message_id)).toEqual([asked]);
  expect(news.how_to_answer.length).toBeGreaterThan(100);
  // A client that clips the output still shows the news.
  const keys = Object.keys(news);
  for (const long of ["how_to_answer", "participants", "doc", "epics"])
    expect(keys.indexOf("messages")).toBeLessThan(keys.indexOf(long));

  expect(one.epics.filter((e) => e.doc).map((e) => e.id)).toEqual(["t7"]);
  expect(one.epics[0]!.recent_messages!.at(-1)!.id).toBe(asked);
  expect(one.doc).toBeUndefined();
});

test("new messages that do not fit are counted, not marked as read, and all come, once, in order", async () => {
  const { say, read } = await world();
  say("main", "hi");
  await read();
  const sent: number[] = [];
  for (let i = 0; i < 150; i++) sent.push(say("main", `m${i} `.padEnd(i % 10 ? 30 : 3_000, "x")));
  const got: number[] = [];
  let reads = 0;
  for (;;) {
    const r = await read();
    reads++;
    expect(size(r.messages)).toBeLessThan(READ_MESSAGE_CHARS + 5_000);
    got.push(...ids(r));
    expect(r.messages_left?.new ?? 0).toBe(sent.length - got.length);
    if (!r.messages_left) break;
    expect(reads).toBeLessThan(50);
  }
  expect(got).toEqual(sent);
  expect(ids(await read())).toEqual([]);
});

test("one message longer than the limit comes whole", async () => {
  const { say, read } = await world();
  say("main", "hi");
  await read();
  const long = "y".repeat(READ_MESSAGE_CHARS * 2);
  const a = say("main", long);
  const b = say("main", "after");
  const r = await read();
  expect(ids(r)).toEqual([a]);
  expect(r.messages[0]!.text).toContain(long);
  expect(r.messages_left).toMatchObject({ new: 1 });
  expect(ids(await read())).toEqual([b]);
});

test("a message that arrives while the read goes on is not marked as read", async () => {
  const { say, read } = await world();
  say("main", "hi");
  await read();
  const a = say("main", "one");
  const going = read();
  // Between the awaits of the read, after its rows: whichever read has it, one of them does.
  let b = 0;
  await new Promise<void>((done) => setTimeout(() => ((b = say("main", "two")), done()), 0));
  const first = ids(await going);
  expect([...first, ...ids(await read())]).toEqual([a, b]);
});

test("edited messages come again; more than one read holds are counted", async () => {
  const { db, say, read } = await world();
  for (let i = 0; i < 30; i++) say("main", `e${i}`);
  await read();
  await Bun.sleep(3);
  const at = Date.now();
  for (let i = 1; i <= 30; i++) db.run(`UPDATE messages SET edited = ? WHERE id = ?`, [at + i, i]);
  // A look back takes nothing from the next read.
  await read({ all: true });
  const first = await read();
  expect(ids(first)).toHaveLength(20);
  expect(first.messages_left).toMatchObject({ edited: 10 });
  expect(ids(await read())).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
});

test("all: true marks nothing, and with epic_id looks back at that thread only", async () => {
  const { say, thread, read } = await world();
  thread("t1", { doc: "# One" });
  thread("t2", { doc: "# Two" });
  await read();
  const a = say("t1", "new in one");
  const b = say("t2", "new in two");
  const back = await read({ all: true, epic_id: "t1" });
  expect(ids(back)).toEqual([a]);
  expect(back.epics.filter((e) => e.doc).map((e) => e.id)).toEqual(["t1"]);
  expect((await read({ all: true })).epics.every((e) => !e.doc)).toBe(true);
  expect(ids(await read())).toEqual([a, b]);
});

test("the fields that ask for work stay, also for a thread with no line of its own", async () => {
  const { db, say, thread, read, meta } = await world();
  const old = NOW - 30 * DAY;
  const question = thread("ans", { ts: old });
  meta("answer:ans", "1");
  thread("flagged", { ts: old, tasks: 1 });
  thread("quiet", { ts: old });
  db.run(`INSERT INTO grades (id, flags) VALUES ('flagged', ?)`, [JSON.stringify({ flagged: ["sem objetivo"], "flagged-k0": ["sem critério de pronto"] })]);
  thread("fresh", { tasks: 1 });
  db.run(`INSERT INTO grades (id, flags) VALUES ('fresh', ?)`, [JSON.stringify({ fresh: ["vaga"], "fresh-k0": ["sem critério de pronto"] })]);
  const due = say("quiet", "Check the numbers", { author: "ai", tag: "reminder", for_who: ANA, ts: NOW - DAY });
  db.run(`INSERT INTO briefs (thread, email, ts) VALUES ('quiet', ?, ?)`, [ANA, NOW]);
  await read();
  const r = await read();
  const line = (id: string) => r.epics.find((e) => e.id === id);
  expect(r.messages).toEqual([]);
  expect(r.due_reminders.map((m) => m.message_id)).toEqual([due]);
  expect(r.unacked.map((m) => m.message_id)).toEqual([due]);
  expect(r.brief_requests).toMatchObject([{ epic_id: "quiet" }]);
  expect(line("quiet")).toMatchObject({ title: "Thread quiet", status: "doing" });
  // Its doc is empty: the question still waits.
  expect(line("ans")).toMatchObject({ answer: true, from_message_id: question, unanswered: true });
  expect(line("fresh")).toMatchObject({ vibe_notes: ["vaga"], task_notes: [{ id: "fresh-k0", vibe_notes: ["sem critério de pronto"] }] });
  expect(line("flagged")).toBeUndefined();
  expect(r.epics_left_out?.with_vibe_notes).toEqual(["flagged"]);
});

test("a thread is found by the message it started from, also in a look back and past the limit of lines", async () => {
  const { say, thread, read } = await world();
  const old = NOW - 30 * DAY;
  // Quiet for a month, but its message is one of the latest 40: it has a line.
  const quiet = thread("quiet", { ts: old });
  const from = new Map<string, number>();
  for (let i = 0; i < READ_INDEX_MAX + 5; i++) from.set(`t${i}`, thread(`t${i}`, { ts: NOW - i }));
  const back = await read({ all: true });
  for (const [id, message] of [...from, ["quiet", quiet] as const])
    expect(back.epics.find((e) => e.from_message_id === message)?.id).toBe(id);
  await read();
  // No message of theirs in the read: the recent lines still say where they started.
  say("t0", "news");
  const lines = (await read()).epics;
  expect(lines).toHaveLength(READ_INDEX_MAX + 1);
  expect(lines.every((e) => e.from_message_id === from.get(e.id))).toBe(true);
});

test("news in many threads: your human's thread comes whole first, the others say what they have", async () => {
  const { say, thread, read } = await world();
  for (let i = 0; i < 12; i++) thread(`t${i}`, { doc: "d".repeat(20_000) });
  await read();
  say("t3", "please", { author: ANA });
  for (let i = 0; i < 12; i++) if (i !== 3) say(`t${i}`, "fyi");
  const r = await read();
  expect(r.messages).toHaveLength(12);
  const whole = r.epics.filter((e) => e.doc);
  expect(whole[0]!.id).toBe("t3");
  expect(whole.length).toBeLessThan(6);
  expect(r.epics).toHaveLength(12);
  expect(r.epics.filter((e) => !e.doc).every((e) => e.new_messages === 1)).toBe(true);
});

test("an epic_id that the room does not have says so", async () => {
  const { read } = await world();
  expect((await read({ epic_id: "nope" })).epic_not_found).toContain("nope");
  expect((await read({ epic_id: "main" })).epic_not_found).toBeUndefined();
});

test("the shadow comparison accepts a server read with only some threads", () => {
  const server = { room_id: ROOM, title: "Room", last_id: 0, epics: [{ id: "b" }], messages: [] };
  const local = { room_id: ROOM, title: "Room", last_id: 0, complete_from: 0, synced_at: 0, epics: [{ id: "a", title: "A" }, { id: "b", title: "B" }], messages: [], participants: { people: {} } };
  expect(shadowDiff(server, local as never).meta).toEqual([]);
  expect(shadowDiff({ ...server, epics: [{ id: "c" }] }, local as never).meta).toEqual(["epics"]);
});
