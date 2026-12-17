// Broadcasts ("Comunicados", src/broadcasts.ts, shared/broadcast.ts): one message to many people, each in their own
// thread of their DM with the sender, with one task they own. The actual Books (the sender's smart Inbox and each DM)
// over in-memory SQLite; D1 is one bun:sqlite database with the real broadcast tables, shared by every Book.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { resolveRefs } from "../shared/refs";
import {
  BROADCAST_DAY_MAX,
  BROADCAST_MAX_PEOPLE,
  BROADCAST_NUDGE_MS,
  broadcastWait,
  broadcastWaitLine,
} from "../shared/broadcast";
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
  env: {},
}));
const { Book } = await import("../src/book");
const {
  BROADCAST_SCHEMA,
  QUIET_BROADCAST_DM_SQL,
  broadcastDetail,
  broadcastFanout,
  closeBroadcast,
  createBroadcast,
  nudgeBroadcast,
  reachable,
  resolveAudience,
} = await import("../src/broadcasts");
const { FOR_YOU_SCHEMA } = await import("../src/forYou");
const { ROOM_AGENTS_TABLE } = await import("../src/roomAgents");
const { canDm } = await import("../src/dm");

const sender = "voce@example.com";
type BookT = InstanceType<typeof Book>;

function d1(db: Database) {
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => ({
        meta: { changes: db.query(query).run(...params).changes },
      }),
      first: async () => db.query(query).get(...params) ?? null,
      all: async () => ({ results: db.query(query).all(...params) }),
    });
    return { bind: bound, ...bound() };
  };
  return {
    prepare,
    batch: async (statements: { run: () => Promise<unknown> }[]) => {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}

function roomSql(room: Database) {
  return {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return {
          toArray: () => [],
          one: () => ({}),
          rowsWritten: 0,
          [Symbol.iterator]: () => [][Symbol.iterator](),
        };
      }
      const statement = room.query(text);
      let written = 0;
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : ((written = statement.run(...params).changes), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: written,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
}

/** `n` colleagues of the sender (example.com), plus the people the cases need. */
function fixture(n = 3) {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, lang TEXT, uid TEXT, avatar INTEGER);
    CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER,
      dm TEXT, grp INTEGER, deleted_at INTEGER, epics TEXT, last_by TEXT, last_text TEXT, last_deleted INTEGER, last_agent INTEGER,
      last_agent_name TEXT, last_agent_agent_id TEXT, last_msg_id INTEGER, last_human_id INTEGER, last_agent_id INTEGER, last_news_id INTEGER);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email));
    CREATE TABLE friends (a TEXT, b TEXT, created_at INTEGER, msg TEXT, declined_at INTEGER, PRIMARY KEY (a, b));
    CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT, added_at INTEGER, verified_at INTEGER);
    CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT);
    CREATE TABLE room_agents ${ROOM_AGENTS_TABLE};
`);
  for (const q of [...BROADCAST_SCHEMA, ...FOR_YOU_SCHEMA]) db.exec(q);
  const people: string[] = [];
  const user = (email: string, name = email.split("@")[0]!) => {
    db.query(
      `INSERT OR IGNORE INTO users (email, name, handle, uid) VALUES (?, ?, ?, ?)`,
    ).run(email, name, email.split("@")[0]!, null);
    if (!people.includes(email)) people.push(email);
  };
  user(sender, "Você Silva");
  const colleagues = Array.from(
    { length: n },
    (_, i) => `p${String(i).padStart(3, "0")}@example.com`,
  );
  for (const e of colleagues) user(e);

  const books = new Map<string, BookT>();
  const rooms = new Map<string, Database>();
  const pending: Promise<unknown>[] = [];
  const pushes: { to: string[]; book: string; thread: string }[] = [];
  const env = {
    DB: d1(db),
    SESSION_SECRET: "test-secret",
    BOOK: {
      idFromName: (id: string) => id,
      get: (id: string) => book(id),
    },
    PEOPLE: {
      idFromName: (email: string) => email,
      get: () => ({ fetch: async () => new Response("ok") }),
    },
    DOC_ROOMS: {
      idFromName: () => "doc",
      get: () => ({ setText: async () => {}, kickAll: async () => {} }),
    },
  };
  function book(id: string): BookT {
    const known = books.get(id);
    if (known) return known;
    const room = new Database(":memory:");
    const ctx = {
      storage: {
        sql: roomSql(room),
        getAlarm: async () => null,
        setAlarm: async () => {},
      },
      waitUntil: (p: unknown) =>
        void pending.push(Promise.resolve(p).catch(() => {})),
      getWebSockets: () => [],
      getTags: () => [],
      blockConcurrencyWhile: (fn: () => unknown) => fn(),
    };
    const b = new Book(
      ctx as unknown as ConstructorParameters<typeof Book>[0],
      env as unknown as ConstructorParameters<typeof Book>[1],
    );
    b.set("book_id", id);
    b.wakeAt = async () => {};
    // No agents here: nobody to wake.
    b.wakePlan = async () => new Map();
    Object.assign(b, { wakeStudioAgents: async () => {} });
    b.notify = async (
      to: string[],
      _t: unknown,
      _b: string,
      _m: number,
      thread: string,
    ) => {
      pushes.push({ to, book: id, thread });
    };
    // Who an @tag names, by the room's people alone (no agent seats here).
    b.refsOf = async (text: string, author: string) =>
      resolveRefs(
        text,
        {
          members: people,
          names: {},
          handles: Object.fromEntries(people.map((e) => [e, e.split("@")[0]!])),
          agents: [],
          uids: {},
        },
        author,
      );
    books.set(id, b);
    rooms.set(id, room);
    return b;
  }
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      while (pending.length) await Promise.all(pending.splice(0));
      await new Promise((r) => setTimeout(r, 2));
    }
  };
  /** The sender's smart Inbox room, as openSmartInbox would make it. */
  const trackerId = "si" + "1".repeat(20);
  db.query(`INSERT INTO books (id, title, owner) VALUES (?, 'Inbox', ?)`).run(
    trackerId,
    sender,
  );
  db.query(`INSERT INTO members (book_id, email) VALUES (?, ?)`).run(
    trackerId,
    sender,
  );
  let clientN = 0;
  const send = async (
    audience: Parameters<typeof createBroadcast>[2]["audience"],
    extra: Partial<Parameters<typeof createBroadcast>[2]> = {},
    now = Date.now(),
  ) => {
    const out = await createBroadcast(
      env as never,
      sender,
      {
        client_id: `client-${++clientN}`,
        title: "Ligar o 2FA",
        body: "Todo mundo liga o 2FA até sexta.",
        mode: "done",
        due: "2026-12-19",
        audience,
        ...extra,
      },
      {
        tracker: async () => trackerId,
        kick: (t, b) =>
          book(t).broadcastKick(t, { ...b, owner: sender, en: false }),
      },
      now,
    );
    await settle();
    return out;
  };
  /** The smart Inbox's alarm, until nothing waits. */
  const deliver = async () => {
    for (let i = 0; i < 30; i++) {
      const more = await broadcastFanout(env as never, trackerId);
      await settle();
      if (!more) return;
    }
  };
  const recipients = (id: string) =>
    db
      .query(
        `SELECT * FROM broadcast_recipients WHERE broadcast_id = ? ORDER BY email`,
      )
      .all(id) as {
      email: string;
      state: string;
      error: string | null;
      book_id: string | null;
      thread: string | null;
      task_id: string | null;
      read_at: number | null;
      replied_at: number | null;
      last_reply: string | null;
      done_at: number | null;
      nudged_at: number | null;
      dm_quiet: number | null;
    }[];
  const waits = (email: string, like = "%") =>
    db
      .query(
        `SELECT ref, book_id, thread, author, text FROM waits WHERE email = ? AND ref LIKE ? ORDER BY ref`,
      )
      .all(email, like) as {
      ref: string;
      book_id: string;
      thread: string;
      author: string;
      text: string;
    }[];
  const forYou = (email: string) =>
    db
      .query(`SELECT book_id, thread FROM for_you WHERE email = ?`)
      .all(email) as { book_id: string; thread: string }[];
  /** The DM rooms /api/me lists for `email` (only the broadcast's rule of its query). */
  const dmList = (email: string) =>
    (
      db
        .query(
          `SELECT b.id FROM books b JOIN members m ON m.book_id = b.id
           WHERE m.email = ? AND b.dm IS NOT NULL AND b.last_msg_id IS NOT NULL AND NOT ${QUIET_BROADCAST_DM_SQL}`,
        )
        .all(email) as { id: string }[]
    ).map((r) => r.id);
  const room = (id: string) => rooms.get(id)!;
  return {
    db,
    env,
    book,
    room,
    user,
    colleagues,
    send,
    deliver,
    settle,
    recipients,
    waits,
    forYou,
    dmList,
    pushes,
    trackerId,
  };
}

test("the list: the DM rule decides, and each one left out says why", async () => {
  const f = fixture(2);
  const [colleague] = f.colleagues;
  f.user("ana@other.test", "Ana"); // shares a room with the sender
  f.user("bia@other.test", "Bia"); // a connection (both said yes)
  f.user("caio@other.test", "Caio"); // only asked to connect: a request, not a connection
  f.user("dani@other.test", "Dani"); // nothing in common
  f.db.exec(`INSERT INTO books (id, title) VALUES ('room01', 'Produto');
    INSERT INTO members (book_id, email) VALUES ('room01', '${sender}'), ('room01', 'ana@other.test');
    INSERT INTO friends (a, b) VALUES ('${sender}', 'bia@other.test'), ('bia@other.test', '${sender}'), ('caio@other.test', '${sender}');`);
  const r = await resolveAudience(f.env.DB as never, sender, {
    people: [
      colleague!,
      "ana@other.test",
      "BIA@other.test ",
      "caio@other.test",
      "dani@other.test",
      "nobody@other.test",
      "hook-1@webhook.invalid",
      sender,
      f.colleagues[1]!,
      "not an email",
    ],
    exclude: [f.colleagues[1]!],
  });
  if ("error" in r) throw new Error(r.error);
  expect(r.recipients.map((p) => p.email).sort()).toEqual(
    [colleague!, "ana@other.test", "bia@other.test"].sort(),
  );
  expect(
    Object.fromEntries(r.excluded.map((p) => [p.email, p.reason])),
  ).toEqual({
    "caio@other.test": "out_of_reach",
    "dani@other.test": "out_of_reach",
    "nobody@other.test": "no_account",
    "hook-1@webhook.invalid": "bot",
    [sender]: "self",
    [f.colleagues[1]!]: "removed",
  });
  // The batch rule is canDm's, person by person.
  const all = [
    colleague!,
    "ana@other.test",
    "bia@other.test",
    "caio@other.test",
    "dani@other.test",
  ];
  const reach = await reachable(f.env.DB as never, sender, all);
  for (const e of all)
    expect(reach.has(e)).toBe(await canDm(f.env.DB as never, sender, e));
});

test("a domain must be the sender's company's, and a room one they are in", async () => {
  const f = fixture(2);
  f.user("ana@sister.test");
  f.db
    .exec(`INSERT INTO org_domains (alias, canonical, token, verified_at) VALUES ('sister.test', 'example.com', 't', 1);
    INSERT INTO books (id, title) VALUES ('room01', 'Produto'), ('room02', 'Outra');
    INSERT INTO books (id, title, dm) VALUES ('dm${"a".repeat(20)}', 'DM', 'x');
    INSERT INTO members (book_id, email) VALUES ('room01', '${sender}'), ('room02', 'p000@example.com');`);
  // The company's own domains: the canonical one and its verified alias. The sender is never in it.
  const own = await resolveAudience(f.env.DB as never, sender, {
    domains: ["example.com", "@sister.test"],
  });
  if ("error" in own) throw new Error(own.error);
  expect(own.recipients.map((p) => p.email).sort()).toEqual(
    ["ana@sister.test", ...f.colleagues].sort(),
  );
  expect(own.excluded.map((p) => p.reason)).toEqual(["self"]);
  for (const domain of ["other.test", "gmail.com"])
    expect(
      await resolveAudience(f.env.DB as never, sender, { domains: [domain] }),
    ).toEqual({ error: "bad_domain", items: [domain] });
  for (const id of ["room02", `dm${"a".repeat(20)}`, "si" + "1".repeat(20)])
    expect(
      await resolveAudience(f.env.DB as never, sender, { rooms: [id] }),
    ).toEqual({ error: "bad_room", items: [id] });
});

test("caps: at most 200 people, and 10 broadcasts in 24 hours", async () => {
  const f = fixture(BROADCAST_MAX_PEOPLE + 1);
  // Nobody to send to, or a secret, is refused before anything is written.
  expect(await f.send({ people: ["nobody@other.test"] })).toEqual({
    error: "empty",
  });
  expect(await f.send({ domains: ["example.com"] })).toEqual({ error: "over" });
  expect(f.db.query(`SELECT count(*) AS n FROM broadcasts`).get()).toEqual({
    n: 0,
  });
  const now = Date.now();
  const one = { people: [f.colleagues[0]!] };
  for (let i = 0; i < BROADCAST_DAY_MAX; i++)
    expect(await f.send(one, {}, now - 1000 * i)).toMatchObject({
      repeat: false,
    });
  expect(await f.send(one, {}, now)).toEqual({ error: "daily" });
  // 24 hours after the first, one more goes.
  expect(
    await f.send(
      one,
      {},
      now + 24 * 3600_000 - 1000 * (BROADCAST_DAY_MAX - 1) + 1,
    ),
  ).toMatchObject({ repeat: false });
});

test("one send: a retry with the same client_id sends nothing new, and a delivery runs once per person", async () => {
  const f = fixture(2);
  const audience = { people: f.colleagues };
  const first = await f.send(audience, { client_id: "same-client-id" });
  const again = await f.send(audience, { client_id: "same-client-id" });
  if ("error" in first) throw new Error(first.error);
  expect(again).toEqual({ id: first.id, total: 2, repeat: true });
  expect(f.db.query(`SELECT count(*) AS n FROM broadcasts`).get()).toEqual({
    n: 1,
  });
  await f.deliver();
  const rows = f.recipients(first.id);
  expect(rows.map((r) => r.state)).toEqual(["sent", "sent"]);
  // The DM room is asked again (a lost answer): the same thread, no second line.
  const r0 = rows[0]!;
  const dm = f.book(r0.book_id!);
  const before = f
    .room(r0.book_id!)
    .query(`SELECT count(*) AS n FROM messages`)
    .get();
  const out = await dm.broadcastDeliver(r0.book_id!, {
    id: first.id,
    sender,
    recipient: r0.email,
    title: "Ligar o 2FA",
    body: "x",
    mode: "done",
    due: null,
    total: 2,
    tracker: f.trackerId,
    en: false,
  });
  expect(out.thread).toBe(r0.thread!);
  expect(
    f.room(r0.book_id!).query(`SELECT count(*) AS n FROM messages`).get(),
  ).toEqual(before);
  // Each person: their own DM with the sender, one line in main, one thread with one task they own, no thread owner.
  for (const r of rows) {
    const room = f.room(r.book_id!);
    expect(
      room.query(`SELECT owner FROM epics WHERE id = ?`).get(r.thread!),
    ).toEqual({ owner: null });
    expect(
      room
        .query(`SELECT owner, due FROM tasks WHERE epic_id = ?`)
        .all(r.thread!),
    ).toEqual([{ owner: r.email, due: "2026-12-19" }]);
    expect(
      f.db
        .query(`SELECT email FROM members WHERE book_id = ? ORDER BY email`)
        .all(r.book_id!),
    ).toEqual(
      [{ email: r.email }, { email: sender }].sort((a, b) =>
        a.email.localeCompare(b.email),
      ),
    );
    // The first line alerts once (a person's line in a DM), and queues no mention mail.
    expect(
      f.pushes.filter((p) => p.book === r.book_id && p.to.includes(r.email)),
    ).toHaveLength(1);
    expect(room.query(`SELECT count(*) AS n FROM mail_q`).get()).toEqual({
      n: 0,
    });
  }
  // The broadcast's own thread in the sender's smart Inbox.
  const detail = await broadcastDetail(f.env.DB as never, sender, first.id);
  expect(detail?.broadcast.tracker?.book_id).toBe(f.trackerId);
  expect(detail?.broadcast.sent_at).toBeNumber();
  expect(detail?.recipients.map((r) => r.status)).toEqual([
    "pending",
    "pending",
  ]);
  expect(
    await broadcastDetail(f.env.DB as never, "other@example.com", first.id),
  ).toBeNull();
});

test("the list is frozen at send: a colleague who signs up later gets nothing", async () => {
  const f = fixture(2);
  const sent = await f.send({ domains: ["example.com"] });
  if ("error" in sent) throw new Error(sent.error);
  f.user("late@example.com");
  await f.deliver();
  expect(f.recipients(sent.id).map((r) => r.email)).toEqual(f.colleagues);
  expect(f.waits("late@example.com")).toEqual([]);
});

test("the wait (c) stays when read and goes only when it is done", async () => {
  const f = fixture(1);
  const [ana] = f.colleagues;
  const sent = await f.send({ people: [ana!] });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const r = f.recipients(sent.id)[0]!;
  const dm = f.book(r.book_id!);
  const cRef = `c${r.task_id}`;
  expect(f.waits(ana!, "c%")).toEqual([
    {
      ref: cRef,
      book_id: r.book_id!,
      thread: r.thread!,
      author: sender,
      text: "done|2026-12-19",
    },
  ]);
  expect(f.waits(ana!, "u%").map((w) => w.ref)).toEqual(["umain"]);
  const line = broadcastWait(f.waits(ana!, "c%")[0]!);
  expect(line).toEqual({ mode: "done", due: "2026-12-19" });
  expect(broadcastWaitLine(line!, "Você", false)).toBe(
    "Comunicado de Você: marcar como feito até 2026-12-19",
  );
  // She reads the DM and opens the thread: read, but still waiting on her.
  const origin = f
    .room(r.book_id!)
    .query(`SELECT max(id) AS id FROM messages`)
    .get() as { id: number };
  await dm.markRead([ana!], origin.id);
  dm.readThread(ana!, "main", origin.id);
  dm.readThread(ana!, r.thread!);
  await f.settle();
  expect(f.waits(ana!, "u%")).toEqual([]);
  expect(f.waits(ana!, "c%").map((w) => w.ref)).toEqual([cRef]);
  expect(f.recipients(sent.id)[0]!.read_at).toBeNumber();
  expect(f.recipients(sent.id)[0]!.done_at).toBeNull();
  // The task done: the wait goes, done_at is set.
  dm.setTask(r.task_id!, true);
  await f.settle();
  expect(f.waits(ana!, "c%")).toEqual([]);
  expect(f.recipients(sent.id)[0]!.done_at).toBeNumber();
  // Open again: it waits again.
  dm.setTask(r.task_id!, false);
  await f.settle();
  expect(f.waits(ana!, "c%").map((w) => w.ref)).toEqual([cRef]);
  expect(f.recipients(sent.id)[0]!.done_at).toBeNull();
  // ✓ in her Inbox: the same as "Marcar como feito" (the thread and its task are done).
  expect(dm.broadcastCheck(r.book_id!, sender, r.task_id!)).toBe(false); // not the sender's
  expect(dm.broadcastCheck(r.book_id!, ana!, r.task_id!)).toBe(true);
  await f.settle();
  expect(f.waits(ana!, "c%")).toEqual([]);
  expect(f.recipients(sent.id)[0]!.done_at).toBeNumber();
});

test("closing a broadcast takes the pending waits, and the room never writes them again", async () => {
  const f = fixture(2);
  const sent = await f.send({ people: f.colleagues });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const [a, b] = f.recipients(sent.id);
  f.book(a!.book_id!).setTask(a!.task_id!, true);
  await f.settle();
  expect(await closeBroadcast(f.env as never, sender, sent.id)).toBe("ok");
  expect(await closeBroadcast(f.env as never, sender, sent.id)).toBe("closed");
  expect(await closeBroadcast(f.env as never, "x@example.com", sent.id)).toBe(
    "not_found",
  );
  expect(f.waits(b!.email, "c%")).toEqual([]);
  // A later change of the board in that DM does not bring it back.
  f.book(b!.book_id!).renameEpic(b!.thread!, "Outro título");
  await f.settle();
  expect(f.waits(b!.email, "c%")).toEqual([]);
  expect(
    await nudgeBroadcast(f.env as never, sender, sent.id, async () => {}),
  ).toEqual({
    error: "closed",
  });
});

test("a nudge: an @mention in each pending thread, at most once in 24 hours, with no mention mail", async () => {
  const f = fixture(2);
  const sent = await f.send({ people: f.colleagues });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const [done, late] = f.recipients(sent.id);
  f.book(done!.book_id!).setTask(done!.task_id!, true);
  // She read it all: the reminder is what alerts her again.
  const lateDm = f.book(late!.book_id!);
  await lateDm.markRead([late!.email], 1e9);
  lateDm.readThread(late!.email, "main", 1e9);
  await f.settle();
  f.pushes.length = 0;
  const now = Date.now();
  let kicked = 0;
  const kick = async () => void kicked++;
  expect(
    await nudgeBroadcast(f.env as never, sender, sent.id, kick, now),
  ).toEqual({
    nudged: 1,
    next_at: now + BROADCAST_NUDGE_MS,
  });
  expect(kicked).toBe(1);
  await f.deliver();
  const lines = f
    .room(late!.book_id!)
    .query(`SELECT author, text FROM messages WHERE thread = ? ORDER BY id`)
    .all(late!.thread!) as { author: string; text: string }[];
  expect(lines.at(-1)?.author).toBe(sender);
  expect(lines.at(-1)?.text).toContain("lembrete: Ligar o 2FA");
  expect(f.waits(late!.email, "u%").map((w) => w.thread)).toEqual([
    late!.thread!,
  ]);
  expect(f.pushes.filter((p) => p.to.includes(late!.email))).toHaveLength(1);
  expect(
    f.room(late!.book_id!).query(`SELECT count(*) AS n FROM mail_q`).get(),
  ).toEqual({ n: 0 });
  // Nothing for who is done.
  expect(
    f
      .room(done!.book_id!)
      .query(`SELECT count(*) AS n FROM messages WHERE thread = ?`)
      .get(done!.thread!),
  ).toEqual({ n: 0 });
  expect(
    f.recipients(sent.id).find((r) => r.email === late!.email)?.nudged_at,
  ).toBeNumber();
  // Again within 24 hours: refused, with when it works again.
  expect(
    await nudgeBroadcast(f.env as never, sender, sent.id, kick, now + 3600_000),
  ).toEqual({
    error: "too_soon",
    next_at: now + BROADCAST_NUDGE_MS,
  });
  expect(
    await nudgeBroadcast(
      f.env as never,
      sender,
      sent.id,
      kick,
      now + BROADCAST_NUDGE_MS,
    ),
  ).toMatchObject({ nudged: 1 });
  // Her thread is still unread from the first reminder: an @mention alerts again (#1377).
  await f.deliver();
  expect(f.pushes.filter((p) => p.to.includes(late!.email))).toHaveLength(2);
  // Nobody pending: nothing, and the 24 hours do not start.
  f.book(late!.book_id!).setTask(late!.task_id!, true);
  await f.settle();
  const quiet = await f.send({ people: [f.colleagues[0]!] });
  if ("error" in quiet) throw new Error(quiet.error);
  await f.deliver();
  const q = f.recipients(quiet.id)[0]!;
  f.book(q.book_id!).setTask(q.task_id!, true);
  await f.settle();
  expect(await nudgeBroadcast(f.env as never, sender, quiet.id, kick)).toEqual({
    nudged: 0,
    next_at: null,
  });
  expect(
    f.db.query(`SELECT nudged_at FROM broadcasts WHERE id = ?`).get(quiet.id),
  ).toEqual({ nudged_at: null });
});

test("replies are private: each recipient talks only with the sender", async () => {
  const f = fixture(2);
  const sent = await f.send({ people: f.colleagues });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const [a, b] = f.recipients(sent.id);
  expect(a!.book_id).not.toBe(b!.book_id);
  f.pushes.length = 0;
  f.book(a!.book_id!).addMessage(
    a!.thread!,
    a!.email,
    "Onde fica o passo a passo?",
  );
  await f.settle();
  // Only the sender hears it; the other recipient's DM has nothing of it.
  expect(f.pushes.map((p) => p.to)).toEqual([[sender]]);
  expect(
    f
      .room(b!.book_id!)
      .query(
        `SELECT count(*) AS n FROM messages WHERE text LIKE '%passo a passo%'`,
      )
      .get(),
  ).toEqual({ n: 0 });
  expect(f.waits(b!.email).filter((w) => w.book_id === a!.book_id)).toEqual([]);
  const row = f.recipients(sent.id).find((r) => r.email === a!.email)!;
  expect(row.replied_at).toBeNumber();
  expect(row.last_reply).toBe("Onde fica o passo a passo?");
});

test("the sender's Inbox and DM list stay quiet until a recipient replies", async () => {
  const f = fixture(3);
  const [ana, bia, caio] = f.colleagues;
  // An older conversation with Caio: his DM was already in the sender's list, and stays.
  const older = await (
    await import("../src/dm")
  ).openDmWith(f.env as never, sender, caio!);
  f.book(older!).addMessage("main", sender, "Oi Caio");
  await f.settle();
  const sent = await f.send({ people: [ana!, bia!, caio!] });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const rows = f.recipients(sent.id);
  const of = (email: string) => rows.find((r) => r.email === email)!;
  expect(rows.map((r) => [r.email, r.dm_quiet])).toEqual([
    [ana!, 1],
    [bia!, 1],
    [caio!, null],
  ]);
  expect(f.forYou(sender)).toEqual([]);
  expect(f.dmList(sender)).toEqual([older!]);
  // Each recipient has the thread in their Inbox, and the DM in their list.
  for (const r of rows) {
    expect(f.forYou(r.email)).toEqual([
      { book_id: r.book_id!, thread: r.thread! },
    ]);
    expect(f.dmList(r.email)).toEqual([r.book_id!]);
  }
  // The sender's own reminder does not wake the DMs up.
  await nudgeBroadcast(f.env as never, sender, sent.id, async () => {});
  await f.deliver();
  expect(f.forYou(sender)).toEqual([]);
  expect(f.dmList(sender)).toEqual([older!]);
  // Ana replies: her DM and her thread are there now, Bia's are not.
  f.book(of(ana!).book_id!).addMessage(of(ana!).thread!, ana!, "Feito já?");
  await f.settle();
  expect(f.forYou(sender)).toEqual([
    { book_id: of(ana!).book_id!, thread: of(ana!).thread! },
  ]);
  expect(f.dmList(sender).sort()).toEqual([older!, of(ana!).book_id!].sort());
  // Bia writes in the DM's main (not a reply in the thread): the DM shows, the thread stays out of the Inbox.
  f.book(of(bia!).book_id!).addMessage("main", bia!, "oi");
  await f.settle();
  expect(f.dmList(sender)).toContain(of(bia!).book_id!);
  expect(f.forYou(sender).map((r) => r.thread)).toEqual([of(ana!).thread!]);
});

test("more than 20 people: replies do not alert the sender one by one, they are grouped in the smart Inbox", async () => {
  const f = fixture(21);
  const sent = await f.send({ domains: ["example.com"] });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const [a, b] = f.recipients(sent.id);
  f.pushes.length = 0;
  f.book(a!.book_id!).addMessage(a!.thread!, a!.email, "Dúvida");
  await f.settle();
  // No u wait and no push in the DM for the sender; one line for them in the broadcast's thread.
  expect(f.waits(sender, "u%").filter((w) => w.book_id === a!.book_id)).toEqual(
    [],
  );
  const tracker = f.room(f.trackerId);
  const thread = (
    f.db
      .query(`SELECT tracker_thread FROM broadcasts WHERE id = ?`)
      .get(sent.id) as {
      tracker_thread: string;
    }
  ).tracker_thread;
  const notes = () =>
    tracker
      .query(`SELECT text, for_who FROM messages WHERE thread = ? ORDER BY id`)
      .all(thread) as { text: string; for_who: string }[];
  expect(notes()).toEqual([{ text: "1 resposta nova: p000", for_who: sender }]);
  expect(f.pushes.map((p) => [p.book, p.to])).toEqual([
    [f.trackerId, [sender]],
  ]);
  // A second reply while that line is unread: the same line changes, no new alert.
  f.book(b!.book_id!).addMessage(b!.thread!, b!.email, "Outra dúvida");
  await f.settle();
  expect(notes().map((n) => n.text)).toEqual(["2 respostas novas: p000, p001"]);
  expect(f.pushes).toHaveLength(1);
  // Read: the next reply makes a new line.
  f.book(f.trackerId).readThread(sender, thread);
  f.book(a!.book_id!).addMessage(a!.thread!, a!.email, "Mais uma");
  await f.settle();
  expect(notes().map((n) => n.text)).toEqual([
    "2 respostas novas: p000, p001",
    "1 resposta nova: p000",
  ]);
});

test("the recipient's agent cannot mark it done or remove it", async () => {
  const f = fixture(1);
  const sent = await f.send({ people: f.colleagues });
  if ("error" in sent) throw new Error(sent.error);
  await f.deliver();
  const r = f.recipients(sent.id)[0]!;
  const dm = f.book(r.book_id!);
  expect(dm.agentTask(r.book_id!, r.task_id!, "done", r.email)).toMatchObject({
    ok: false,
  });
  expect(dm.agentTask(r.book_id!, r.task_id!, "doing", r.email)).toMatchObject({
    ok: true,
  });
  for (const [op, a] of [
    ["update_thread", { epic_id: r.thread, status: "done" }],
    ["update_thread", { epic_id: r.thread, done: true }],
    ["delete_thread", { epic_id: r.thread }],
    ["delete_task", { task_id: r.task_id }],
    ["update_task", { task_id: r.task_id, owner: "" }],
  ] as const)
    expect(await dm.agentEdit(r.book_id!, r.email, op, { ...a })).toMatchObject(
      { ok: false },
    );
  await f.settle();
  expect(f.waits(r.email, "c%")).toHaveLength(1);
  expect(f.recipients(sent.id)[0]!.done_at).toBeNull();
});
