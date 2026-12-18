// Automatic chat posts are off; user-scheduled reminders have their own switch (src/vibePosts.ts). The actual
// Book over in-memory SQLite; D1 is a second bun:sqlite database with the rows the Book reads.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STALE_THREAD_MS } from "../shared/threadWait";
import { CALL_NOTE_TAG } from "../shared/call";
import {
  notificationFrom,
  notificationTitle,
} from "../shared/notificationTitle";
import {
  VIBE_POST_KINDS,
  VIBE_POSTS,
  VIBE_POSTS_ALWAYS,
  VIBE_REMINDERS,
  vibeMayPost,
} from "../src/vibePosts";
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
const voce = "voce@example.com",
  ana = "ana@example.com";

function d1(
  db: Database,
  onAlertsRead?: () => void | Promise<void>,
  beforeBatch?: () => void | Promise<void>,
) {
  // A table this test does not make (agents, sessions…) reads as empty: these tests are about the room's messages.
  const rows = (query: string, params: (string | number | null)[]) => {
    try {
      return db.query(query).all(...params);
    } catch (e) {
      if (/no such table/.test(String(e))) return [];
      throw e;
    }
  };
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => ({
        meta: { changes: db.query(query).run(...params).changes },
      }),
      first: async () => rows(query, params)[0] ?? null,
      all: async () => {
        const result = rows(query, params);
        if (query.includes("FROM json_each(?) owner")) await onAlertsRead?.();
        return { results: result };
      },
    });
    return { bind: bound, ...bound() };
  };
  return {
    prepare,
    batch: async (statements: { run: () => Promise<unknown> }[]) => {
      await beforeBatch?.();
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}

function fixture(
  onAlertsRead?: () => void | Promise<void>,
  beforeBatch?: () => void | Promise<void>,
) {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE books (id TEXT PRIMARY KEY, epics TEXT, title TEXT, owner TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, vibe_stale_alerts INTEGER);
    CREATE TABLE notification_settings (email TEXT PRIMARY KEY, level TEXT NOT NULL);
    CREATE TABLE access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0);
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    INSERT INTO books (id, title, owner) VALUES ('room01', 'Produto', '${voce}');
    INSERT INTO members VALUES ('room01', '${voce}'), ('room01', '${ana}');
    INSERT INTO users (email, name, handle) VALUES ('${voce}', 'Você Silva', 'voce'), ('${ana}', 'Ana Souza', 'ana');`);
  const sql = {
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
  const pending: Promise<unknown>[] = [];
  const alarms: number[] = [];
  const ctx = {
    storage: {
      sql,
      getAlarm: async () => null,
      setAlarm: async (at: number) => void alarms.push(at),
    },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: d1(db, onAlertsRead, beforeBatch),
      PEOPLE: {
        idFromName: (email: string) => email,
        get: () => ({ fetch: async () => new Response("ok") }),
      },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {}, kickAll: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "room01");
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  const said = () =>
    room
      .query(
        `SELECT thread, author, text, tag FROM messages WHERE author = 'ai' ORDER BY id`,
      )
      .all() as { thread: string; author: string; text: string; tag: string }[];
  const thread = async (title: string, owner: string) => {
    // Made by its owner: a thread made by nobody starts from a line by "ai" (Book.threadOrigin), not a post.
    const id = book.createEpic(title, ["fazer"], [owner]);
    await book.setEpicOwner(id, owner);
    await settle();
    return id;
  };
  const age = (id: string, ms: number) => {
    room.query(`UPDATE epics SET ts = ts - ? WHERE id = ?`).run(ms, id);
    room.query(`UPDATE messages SET ts = ts - ? WHERE thread = ?`).run(ms, id);
  };
  const reminder = (id: string, nextAt: number) =>
    room
      .query(
        `INSERT INTO reminders (id, name, thread, text, cron, tz, owner, next_at, enabled) VALUES (?, ?, 'main', 'Post the daily numbers.', '0 8 * * *', 'America/Sao_Paulo', ?, ?, 1)`,
      )
      .run(id, id, voce, nextAt);
  const nextAt = (id: string) =>
    (
      room.query(`SELECT next_at FROM reminders WHERE id = ?`).get(id) as {
        next_at: number | null;
      }
    ).next_at;
  return {
    book,
    room,
    db,
    said,
    thread,
    age,
    settle,
    alarms,
    reminder,
    nextAt,
  };
}

// inbox_brief: chat's summary of the day, only in a person's own smart Inbox (Pamela, 2026-12-17).
const ALWAYS = new Set(["join_request", "move", "inbox_brief", "thread_dismiss"]);

test("automatic posts stay off independently of user-scheduled reminders", () => {
  expect(VIBE_POSTS).toBe(false);
  expect([...VIBE_POSTS_ALWAYS]).toEqual([
    "join_request",
    "move",
    "inbox_brief",
    "thread_dismiss",
  ]);
  expect(VIBE_REMINDERS).toBe(true);
  for (const kind of VIBE_POST_KINDS) {
    expect(vibeMayPost(kind)).toBe(ALWAYS.has(kind) || kind === "reminder");
    expect(vibeMayPost(kind, true, false)).toBe(
      kind !== "reminder" && kind !== "stale_nudge",
    );
    expect(vibeMayPost(kind, false, false)).toBe(ALWAYS.has(kind));
    expect(vibeMayPost(kind, true, true)).toBe(kind !== "stale_nudge");
    expect(vibeMayPost(kind, false, false, false, true)).toBe(
      ALWAYS.has(kind) || kind === "done_guess",
    );
    expect(vibeMayPost(kind, false, false, true)).toBe(
      ALWAYS.has(kind) || kind === "stale_nudge",
    );
  }
});

test("vibeSay allows explicit actions, the Inbox summary and scheduled reminders by default", () => {
  const f = fixture();
  expect(f.book.vibePosts).toBe(false);
  for (const kind of VIBE_POST_KINDS) {
    const m = f.book.vibeSay(kind, "main", `a ${kind} line`);
    expect(m === null).toBe(!ALWAYS.has(kind) && kind !== "reminder");
  }
  expect(f.said().map((m) => m.text)).toEqual([
    "a join_request line",
    "a reminder line",
    "a move line",
    "a inbox_brief line",
    "a thread_dismiss line",
  ]);
});

test("only vibeSay, callNote and channelSend write a message with author ai in the Book", () => {
  const src = readFileSync(join(import.meta.dir, "../src/book.ts"), "utf8");
  // addMessage(<thread>, "ai", …) or addMessage(<thread>, x ?? "ai", …): the author is the second argument.
  const writes = [
    ...src.matchAll(/addMessage\(\s*[^,()]+,\s*(?:[^,()]*\?\?\s*)?"ai"\s*,/g),
  ];
  // channelSend is the admin's send to a person's own chat channel (src/chatChannel.ts): never an automatic post.
  expect(writes).toHaveLength(3);
  // Each is in the body of one of the three writers: the nearest method head above it.
  const owners = writes.map((w) => {
    const head = [
      ...src.slice(0, w.index).matchAll(/\n  (?:private )?(?:async )?(\w+)\(/g),
    ].pop();
    return head?.[1];
  });
  expect(owners.sort()).toEqual(["callNote", "channelSend", "vibeSay"]);
});

test("presence lines: no join or listen line, and no stop is held for later", async () => {
  const f = fixture();
  await f.book.presenceLine("room01", { t: "join", email: ana });
  await f.book.presenceLine("room01", {
    t: "listen",
    email: ana,
    agent: "claude",
    on: true,
  });
  await f.book.presenceLine("room01", {
    t: "listen",
    email: ana,
    agent: "claude",
    on: false,
  });
  expect(f.said()).toEqual([]);
  expect(f.book.get("presence_offs") ?? "").toBe("");
  expect(f.alarms).toEqual([]);
  f.book.vibePosts = true;
  await f.book.presenceLine("room01", { t: "join", email: ana });
  expect(f.said().map((m) => m.tag)).toEqual(["presence"]);
});

test("stale thread nudges leave no message or mark with the preference off", async () => {
  const f = fixture();
  const id = await f.thread("Migração", voce);
  f.age(id, STALE_THREAD_MS + 60_000);
  expect(await f.book.nudgeStale()).toBe(0);
  await f.settle();
  expect(f.said()).toEqual([]);
  expect(f.book.get(`stale_nudge:${id}`) ?? null).toBeNull();
  expect(f.book.get("stale_pass_at") ?? null).toBeNull();
  // Even with the global posts switch on, the owner has to opt in.
  f.book.vibePosts = true;
  await f.book.nudgeStale();
  expect(f.said()).toEqual([]);
});

test("only an opted-in owner sees a private notice and an urgent Inbox wait", async () => {
  const f = fixture();
  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(voce);
  const optedIn = await f.thread("Migração", voce);
  const silent = await f.thread("Another thread", ana);
  f.age(optedIn, STALE_THREAD_MS + 60_000);
  f.age(silent, STALE_THREAD_MS + 60_000);

  expect(f.book.unreadThreads(ana, "main")).toEqual([]);
  expect(f.book.unreadThreads(voce, "main")).toEqual([]);
  await f.book.nudgeStale();
  await f.book.nudgeStale();
  expect(f.said().map((m) => m.thread)).toEqual([optedIn]);
  expect(
    f.book.messages(optedIn, 500, ana).filter((m) => m.author === "ai"),
  ).toEqual([]);
  expect(
    f.book.messages(optedIn, 500, voce).find((m) => m.author === "ai")?.quiet,
  ).toBe(true);
  expect(f.book.unreadThreads(ana, "main")).toEqual([]);
  expect(f.book.unreadThreads(voce, "main")).toEqual([]);
  const waitAuthor = (id: string) =>
    f.db.query("SELECT email, author FROM waits WHERE thread = ?").all(id);
  expect(waitAuthor(optedIn)).toEqual([{ email: voce, author: "ai" }]);
  expect(waitAuthor(silent)).toEqual([{ email: ana, author: "" }]);

  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 0 WHERE email = ?")
    .run(voce);
  await f.book.syncStaleAlertPreference(voce);
  expect(waitAuthor(optedIn)).toEqual([{ email: voce, author: "" }]);
  await f.book.nudgeStale(Date.now() + STALE_THREAD_MS);
  expect(f.said().map((m) => m.thread)).toEqual([optedIn]);

  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(voce);
  await f.book.syncStaleAlertPreference(voce);
  await f.book.nudgeStale(Date.now() + STALE_THREAD_MS);
  expect(f.said().map((m) => m.thread)).toEqual([optedIn]);

  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 0 WHERE email = ?")
    .run(voce);
  await f.book.syncStaleAlertPreference(voce);
  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(ana);
  await f.book.syncStaleAlertPreference(ana);
  expect(f.alarms.at(-1)).toBeGreaterThan(Date.now());
  await f.book.nudgeStale(Date.now() + STALE_THREAD_MS);
  await f.book.setEpicOwner(silent, voce);
  await f.settle();
  expect(waitAuthor(silent)).toEqual([{ email: voce, author: "" }]);
  expect(
    f.book.messages(silent, 500, voce).filter((m) => m.author === "ai"),
  ).toEqual([]);
});

test("a reply during the preference lookup cancels this stale notice", async () => {
  let reply = () => {};
  const f = fixture(() => reply());
  const id = await f.thread("Migração", voce);
  f.age(id, STALE_THREAD_MS + 60_000);
  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(voce);
  reply = () => void f.book.addMessage(id, voce, "Retomei o trabalho.");

  const now = Date.now();
  expect(await f.book.nudgeStale(now)).toBeGreaterThanOrEqual(
    now + STALE_THREAD_MS,
  );
  expect(f.said()).toEqual([]);
  expect(f.book.get(`stale_nudge:${id}`) ?? null).toBeNull();
  expect(f.book.get("stale_pass_at") ?? null).toBeNull();
  await f.settle();
});

test("opting out invalidates a pass that read the previous preference", async () => {
  const f = fixture(async () => {
    f.db
      .prepare("UPDATE users SET vibe_stale_alerts = 0 WHERE email = ?")
      .run(voce);
    await f.book.syncStaleAlertPreference(voce);
  });
  const id = await f.thread("Migração", voce);
  f.age(id, STALE_THREAD_MS + 60_000);
  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(voce);

  const now = Date.now();
  expect(await f.book.nudgeStale(now)).toBe(now + 1_000);
  expect(f.said()).toEqual([]);
  expect(f.book.get(`stale_nudge:${id}`) ?? null).toBeNull();
  await f.settle();
});

test("an in-flight alert write cannot restore the Inbox highlight after opt-out", async () => {
  const batchStarted = Promise.withResolvers<void>();
  const letBatchFinish = Promise.withResolvers<void>();
  let delayNextBatch = false;
  const f = fixture(undefined, async () => {
    if (!delayNextBatch) return;
    delayNextBatch = false;
    batchStarted.resolve();
    await letBatchFinish.promise;
  });
  const id = await f.thread("Migração", voce);
  f.age(id, STALE_THREAD_MS + 60_000);
  const setPreference = f.db.prepare(
    "UPDATE users SET vibe_stale_alerts = ? WHERE email = ?",
  );
  setPreference.run(1, voce);

  delayNextBatch = true;
  const pass = f.book.nudgeStale();
  await batchStarted.promise;
  setPreference.run(0, voce);
  const revoke = f.book.syncStaleAlertPreference(voce);
  // Give the revocation a chance to reach D1 while the old alert write is still in flight.
  await new Promise((resolve) => setTimeout(resolve, 0));
  letBatchFinish.resolve();
  await Promise.all([pass, revoke]);
  const wait = f.db
    .query("SELECT author FROM waits WHERE thread = ? AND email = ?")
    .get(id, voce);
  expect(wait).toEqual({ author: "" });
  await f.settle();
});

test("a reply to a stale thread ready for review dismisses its wait", async () => {
  const f = fixture();
  const id = await f.thread("Migração", voce);
  f.room
    .prepare("UPDATE tasks SET done = 1, status = 'done' WHERE epic_id = ?")
    .run(id);
  f.book.epicsChanged();
  await f.settle();
  f.age(id, STALE_THREAD_MS + 60_000);
  f.db
    .prepare("UPDATE users SET vibe_stale_alerts = 1 WHERE email = ?")
    .run(voce);
  await f.book.nudgeStale();
  const wait = () =>
    f.db
      .query("SELECT author, text FROM waits WHERE ref = ? AND email = ?")
      .get(`e${id}`, voce);
  expect(wait()).toEqual({ author: "ai", text: "review|1/1" });

  f.book.addMessage(id, voce, "Revisei.");
  await f.settle();
  expect(wait()).toBeNull();
});

test("answer nudges: an empty answer thread gets no reminder line", async () => {
  const f = fixture();
  const id = await f.thread("Uma pergunta", voce);
  f.book.set(`answer:${id}`, "1");
  f.book.set(`doc:${id}`, ""); // nobody answered yet (answerPending)
  f.age(id, 11 * 60_000);
  expect(f.book.nudgeUnanswered()).toBe(0);
  expect(f.said()).toEqual([]);
  expect(f.book.get(`answer_nudge:${id}`) ?? null).toBeNull();
  f.book.vibePosts = true;
  f.book.nudgeUnanswered();
  expect(f.said().map((m) => m.tag)).toEqual(["reminder"]);
});

test("report_issue echo: no issue line in the room", () => {
  const f = fixture();
  f.book.issuePost("room01", "**wrong_result** · model · someone", "what");
  expect(f.said()).toEqual([]);
  f.book.vibePosts = true;
  f.book.issuePost("room01", "**wrong_result** · model · someone", "what");
  expect(f.said().map((m) => m.tag)).toEqual(["issue"]);
});

test("the router's done guess still marks done, without its chat line", () => {
  const f = fixture();
  expect(f.book.vibeSay("done_guess", "main", "✓ marked")).toBeNull();
  expect(f.said()).toEqual([]);
});

test("calls still post while the switch is off, as the call's own lines (tag recorder), not as chat", async () => {
  const f = fixture();
  expect(f.book.vibePosts).toBe(false);
  await f.book.callRecorded("room01", {
    url: "https://recording.example/r/1",
    minutes: 3,
    people: ["Ana"],
    transcript: "",
    withheld: false,
    file: null,
  });
  f.book.callRecordNotice("room01", 40);
  f.book.callRecordFailed("room01", "start");
  expect(
    await f.book.callTranscript("room01", [
      { name: "Somebody", text: "a line nobody in the call said" },
    ]),
  ).toBe(1);
  await f.settle();
  const lines = f.said();
  expect(lines.map((m) => m.tag)).toEqual([
    CALL_NOTE_TAG,
    CALL_NOTE_TAG,
    CALL_NOTE_TAG,
    CALL_NOTE_TAG,
  ]);
  expect(lines[0]!.text).toContain("https://recording.example/r/1");
  expect(lines[1]!.text).toContain("40");
  expect(lines[3]!.text).toBe("**Somebody**: a line nobody in the call said");
  // An agent reads them as the call's, not chat's.
  const read = await f.book.agentRead("room01", 0, voce);
  const fromOf = (needle: string) =>
    read.messages.find((m) => m.text.includes(needle))?.from;
  expect(fromOf("recording.example")).toBe("call");
  expect(fromOf("nobody in the call said")).toBe("call");
  expect(read.messages.some((m) => m.from === "chat")).toBe(false);
  // The call's track event still goes out.
  expect(
    f.db.query(`SELECT name FROM events WHERE name = 'call_recorded'`).all(),
  ).toHaveLength(1);
});

test("a call line's notification is titled Call, not chat", () => {
  const call = { author: "ai", kind: null, tag: CALL_NOTE_TAG };
  expect(notificationFrom(call)).toBe("call");
  expect(
    notificationTitle({ from: "call", name: "ai", room: "Produto", en: true }),
  ).toBe("Call · Produto");
  expect(notificationFrom({ author: "ai", kind: null })).toBe("vibe");
});

test("reminders: a due reminder does not fire, its row stays as it was, and no alarm is set for it", async () => {
  const f = fixture();
  const due = Date.now() - 60_000;
  f.reminder("daily", due);
  f.book.vibeReminders = false;
  await f.book.fireReminders();
  expect(f.said()).toEqual([]);
  expect(f.nextAt("daily")).toBe(due);
  expect(f.book.reminders()).toHaveLength(1);
  expect(f.alarms).toEqual([]);
});

test("reminders after the switch is on again: runs missed while off are skipped, not posted in a burst", async () => {
  const f = fixture();
  const now = Date.now();
  f.reminder("weekly", now - 9 * 864e5);
  f.reminder("daily", now - 3 * 864e5);
  f.reminder("hourly", now - 2 * 3600_000);
  expect(f.book.vibePosts).toBe(false);
  await f.book.fireReminders();
  expect(f.said()).toEqual([]);
  for (const id of ["weekly", "daily", "hourly"])
    expect(f.nextAt(id)!).toBeGreaterThan(now);
  // The next alarm is the next real run, and that run posts once.
  expect(f.alarms.length).toBeGreaterThan(0);
  f.room
    .query(`UPDATE reminders SET next_at = ? WHERE id = 'daily'`)
    .run(Date.now() - 60_000);
  await f.book.fireReminders();
  expect(f.said().map((m) => m.tag)).toEqual(["reminder"]);
});

test("a due enabled reminder fires once for its owner, while disabled reminders stay off", async () => {
  const f = fixture();
  const now = Date.now();
  f.reminder("daily", now - 60_000);
  f.reminder("disabled", now - 60_000);
  f.room.query("UPDATE reminders SET enabled = 0 WHERE id = 'disabled'").run();
  await f.book.fireReminders();
  await f.book.fireReminders();
  expect(f.said().map((m) => m.tag)).toEqual(["reminder"]);
  const msg = f.room
    .query("SELECT for_who FROM messages WHERE tag = 'reminder'")
    .get();
  expect(msg).toEqual({ for_who: voce });
  expect(f.nextAt("daily")!).toBeGreaterThan(now);
  expect(f.nextAt("disabled")).toBe(now - 60_000);
  expect(f.book.vibePosts).toBe(false);
});

test("join request: the line still posts while the switch is off", async () => {
  const f = fixture();
  f.db
    .query(
      `INSERT INTO access_requests (book_id, email, ts) VALUES ('room01', 'new@example.com', 1)`,
    )
    .run();
  const res = await f.book.fetch(
    new Request("https://book/access-requested?book=room01", {
      method: "POST",
      body: JSON.stringify({ who: "new@example.com", name: "New Person" }),
    }),
  );
  expect(res.status).toBe(200);
  const lines = f.said();
  expect(lines).toHaveLength(1);
  expect(lines[0]!.text).toContain("pediu pra entrar nesta sala");
  // The People panel's list comes from D1, not from the line.
  expect((await f.book.requests()).map((r) => r.email)).toEqual([
    "new@example.com",
  ]);
});
