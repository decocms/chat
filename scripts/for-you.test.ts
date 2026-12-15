// The Inbox's threads (src/forYou.ts): D1 for_you holds every thread that is "for you" in the room's sense
// (shared/threadForYou.ts: you wrote or opened it, you were mentioned, your agent wrote or reacted, something waits on
// you there), with its head, written by the room. The actual Book over in-memory SQLite; D1 is a second bun:sqlite
// database (the harness of scripts/unread-waits.test.ts).
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { resolveRefs } from "../shared/refs";
import { link } from "../shared/inline/mention";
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
const { FOR_YOU_SCHEMA, FOR_YOU_READ_SQL, inboxThread } =
  await import("../src/forYou");
const { InboxThreadsResult } = await import("../shared/schemas");
const { inboxThreads, waitsFor } = await import("../src/rooms");
const voce = "voce@example.com",
  ana = "ana@example.com",
  bia = "bia@example.com",
  carla = "carla@example.com",
  dani = "dani@example.com";
const people = [voce, ana, bia, carla, dani];
/** A users.uid (26 hex) per person, for mention links `[@label](…/u/<uid>)`. */
const uidOf = (email: string) =>
  (people.indexOf(email) + 1).toString(16).padStart(26, "0");

function d1(db: Database, log: string[]) {
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => {
        log.push(query);
        return { meta: { changes: db.query(query).run(...params).changes } };
      },
      first: async () => db.query(query).get(...params) ?? null,
      all: async () => {
        log.push(query);
        return { results: db.query(query).all(...params) };
      },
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

function fixture(
  opts: {
    bookId?: string;
    before?: (room: Database) => void;
    /** A D1 another fixture made: two rooms, one D1. */
    db?: Database;
  } = {},
) {
  const bookId = opts.bookId ?? "room01";
  const room = new Database(":memory:"),
    db = opts.db ?? new Database(":memory:");
  opts.before?.(room);
  if (opts.db)
    db.query(`INSERT INTO books (id, title) VALUES (?, 'Outra')`).run(bookId);
  else
    db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, via TEXT, last_id INTEGER, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE books (id TEXT PRIMARY KEY, epics TEXT, title TEXT, owner TEXT, folder TEXT, summary TEXT, updated_at INTEGER,
      last_by TEXT, last_text TEXT, last_deleted INTEGER, last_agent INTEGER, last_agent_name TEXT, last_agent_agent_id TEXT, last_msg_id INTEGER,
      last_human_id INTEGER, last_agent_id INTEGER, last_news_id INTEGER);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, lang TEXT, uid TEXT);
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    INSERT INTO books (id, title) VALUES ('${bookId}', 'Produto');`);
  if (!opts.db) {
    for (const q of FOR_YOU_SCHEMA) db.exec(q);
    db.exec(`ALTER TABLE books ADD COLUMN deleted_at INTEGER`);
  }
  for (const email of people) {
    const handle = email.split("@")[0]!;
    db.query(`INSERT INTO members (book_id, email) VALUES (?, ?)`).run(
      bookId,
      email,
    );
    db.query(
      `INSERT OR IGNORE INTO users (email, name, handle, uid) VALUES (?, ?, ?, ?)`,
    ).run(email, handle, handle, uidOf(email));
  }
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
  const poked: string[] = [];
  const log: string[] = [];
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: d1(db, log),
      PEOPLE: {
        idFromName: (email: string) => email,
        get: (email: string) => ({
          fetch: async () => {
            poked.push(email);
            return new Response("ok");
          },
        }),
      },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {}, kickAll: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", bookId);
  // No agent seats here: who an @tag names, by the room's people alone.
  book.refsOf = async (text: string, author: string) =>
    resolveRefs(
      text,
      {
        members: people,
        names: {},
        handles: Object.fromEntries(people.map((e) => [e, e.split("@")[0]!])),
        agents: [],
      },
      author,
    );
  book.wakeAt = async () => {};
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      while (pending.length) await Promise.all(pending.splice(0));
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  /** The news waits, as `email:ref`. */
  const news = () =>
    (
      db
        .query(
          `SELECT email, ref FROM waits WHERE ref LIKE 'u%' ORDER BY email, ref`,
        )
        .all() as { email: string; ref: string }[]
    ).map((r) => `${r.email.split("@")[0]}:${r.ref}`);
  const row = (email: string, ref: string) =>
    db
      .query(`SELECT * FROM waits WHERE email = ? AND ref = ?`)
      .get(email, ref) as { text: string; author: string; topic: string };
  const say = async (
    thread: string,
    author: string,
    text: string,
    extra = {},
  ) => {
    const m = book.addMessage(thread, author, text, extra);
    await settle();
    return m;
  };
  const thread = async (title: string) => {
    const id = book.createEpic(title, []);
    await settle();
    return id;
  };
  return { book, db, room, news, row, say, thread, settle, poked, log };
}

type Row = {
  email: string;
  thread: string;
  why: string;
  topic: string;
  last_author: string | null;
  last_text: string | null;
  done: number;
  creator: string | null;
};
const rows = (f: ReturnType<typeof fixture>, thread?: string) =>
  (
    f.db
      .query(
        `SELECT * FROM for_you ${thread ? "WHERE thread = ?" : ""} ORDER BY thread, email`,
      )
      .all(...(thread ? [thread] : [])) as Row[]
  ).map((r) => ({ ...r, who: r.email.split("@")[0] }));
const who = (f: ReturnType<typeof fixture>, thread: string) =>
  Object.fromEntries(rows(f, thread).map((r) => [r.who, JSON.parse(r.why)]));
const inbox = (f: ReturnType<typeof fixture>, email: string) => {
  const read = (done: number) =>
    f.db.query(FOR_YOU_READ_SQL).all(email, done, 50) as Parameters<
      typeof inboxThread
    >[0][];
  return InboxThreadsResult.parse({
    threads: [...read(0), ...read(1)].map(inboxThread),
  }).threads;
};

test("a thread is for who wrote there, was mentioned, or whose agent wrote or reacted; nobody else", async () => {
  const f = fixture();
  const t = await f.thread("Pagamentos");
  await f.say(t, ana, "Começando.");
  await f.say(t, carla, "Olhei o log.", { kind: "agent" }); // Carla's agent
  const m = await f.say(
    t,
    ana,
    `Alguém viu o erro? ${link("person", uidOf(bia), "Bia")}`,
  );
  f.book.react(m.id, `${dani}#agent`, "👍"); // Dani's agent reacted
  await f.settle();
  expect(who(f, t)).toEqual({
    ana: ["wrote"],
    bia: ["mentioned"],
    carla: ["agent"],
    dani: ["agent"],
  });
  expect(who(f, t).voce).toBeUndefined(); // never took part
});

test("the head is the thread's newest public line, in every row, also a 'need' person's", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  await f.say(t, ana, "Vou subir.");
  // A task in review for Você: the thread is for them (need), though they never wrote there.
  await f.book.actionUnread(voce, t, "Revisar o deploy");
  await f.settle();
  await f.say(t, bia, "Subiu!");
  await f.say(t, ana, "Lembrete da Ana.", { forWho: ana });
  await f.settle();
  const all = rows(f, t);
  expect(all.map((r) => r.who).sort()).toEqual(["ana", "bia", "voce"]);
  for (const r of all) {
    expect(r.topic).toBe("Deploy");
    expect(r.last_author).toBe(bia); // a reminder for someone is never a head
    expect(r.last_text).toBe("Subiu!");
  }
  expect(who(f, t).voce).toEqual(["need"]);
});

test("across rooms: the read lists a person's threads from every room, open first, done after; archived rooms hide", async () => {
  const a = fixture({ bookId: "roomA0" });
  const t1 = await a.thread("Um");
  await a.say(t1, voce, "Oi");
  const t2 = await a.thread("Dois");
  await a.say(t2, voce, "Oi de novo");
  a.book.setEpicStatus(t2, "done");
  await a.settle();
  // A second room writes into the same D1 (one database for every room).
  const b = fixture({ bookId: "roomB0", db: a.db });
  const t3 = await b.thread("Três");
  await b.say(t3, ana, `${link("person", uidOf(voce), "Você")} olha`);
  await b.settle();
  const list = inbox(a, voce);
  expect(list.map((x) => [x.book_id, x.title, x.done])).toEqual([
    ["roomB0", "Três", false],
    ["roomA0", "Um", false],
    ["roomA0", "Dois", true],
  ]);
  expect(list[0]!.why).toEqual(["mentioned"]);
  expect(list[0]!.last).toMatchObject({ author: ana, author_name: "ana" });
  a.db
    .query(
      `UPDATE members SET archived_at = 1 WHERE book_id = 'roomB0' AND email = ?`,
    )
    .run(voce);
  expect(inbox(a, voce).map((x) => x.title)).toEqual(["Um", "Dois"]);
});

test("done, reopen, kill, restore and delete keep the rows right", async () => {
  const f = fixture();
  const t = f.book.createEpic("Ciclo", [], [], "", undefined, {
    by: { author: voce },
  });
  await f.settle();
  await f.say(t, voce, "Começo");
  const done = () => rows(f, t).map((r) => r.done);
  f.book.setEpicStatus(t, "done");
  await f.settle();
  expect(done()).toEqual([1]);
  f.book.setEpicStatus(t, "todo");
  await f.settle();
  expect(done()).toEqual([0]);
  f.book.killThread(t, voce);
  await f.settle();
  expect(done()).toEqual([2]); // hidden from the read
  expect(inbox(f, voce)).toEqual([]);
  f.book.restoreThread(t, voce);
  await f.settle();
  expect(done()).toEqual([0]);
  f.book.deleteEpic(t);
  await f.settle();
  expect(rows(f, t)).toEqual([]); // no text of a deleted thread stays in D1
});

test("a deleted last line leaves the head; an edit that adds a mention adds the person", async () => {
  const f = fixture();
  const t = await f.thread("Edição");
  await f.say(t, voce, "Primeira");
  const second = await f.say(t, voce, "Segunda");
  expect(
    await f.book.changeMessage(second.id, { email: voce, agent: false }, null),
  ).toEqual({ ok: true });
  await f.settle();
  expect(rows(f, t)[0]!.last_text).toBe("Primeira");
  expect(rows(f, t).some((r) => r.last_text?.includes("Segunda"))).toBe(false);
  const first = await f.say(t, voce, "Terceira");
  expect(
    await f.book.changeMessage(
      first.id,
      { email: voce, agent: false },
      `${link("person", uidOf(carla), "Carla")} olha`,
    ),
  ).toEqual({ ok: true });
  await f.settle();
  expect(who(f, t).carla).toEqual(["mentioned"]);
});

test("a failing for_you write never stops the u wait (its own queue)", async () => {
  const f = fixture();
  f.db.exec(`DROP TABLE for_you`);
  const t = await f.thread("Falha");
  await f.say(t, voce, "Oi");
  await f.say(t, ana, "Oi!");
  expect(f.news()).toEqual([`voce:u${t}`]);
});

test("only a change writes: a message where nobody new is for it writes only the head, once per burst", async () => {
  const f = fixture();
  const t = await f.thread("Ruído");
  await f.say(t, voce, "Um");
  await f.say(t, ana, "Dois");
  await f.settle();
  f.log.length = 0;
  await f.say(t, ana, "Três");
  const writes = f.log.filter((q) => /for_you/.test(q));
  expect(writes.filter((q) => q.startsWith("INSERT"))).toEqual([]); // nobody new
  expect(writes.filter((q) => q.startsWith("UPDATE for_you")).length).toBe(1);
  // A board change that changes nothing in the thread (a task added elsewhere, a socket open) writes nothing.
  await f.settle();
  f.book.addTask(t, "Uma tarefa");
  await f.settle();
  f.log.length = 0;
  f.book.epicsChanged();
  await f.settle();
  expect(f.log.filter((q) => /for_you/.test(q))).toEqual([]);
});

test("the room open repairs a thread the projection missed; it writes nothing when they agree", async () => {
  const f = fixture();
  const t = await f.thread("Antiga");
  await f.say(t, voce, "Escrevi aqui");
  await f.settle();
  // As before the deploy: no row and no mirror.
  f.db.query(`DELETE FROM for_you`).run();
  f.room.exec(`DELETE FROM for_you_people; DELETE FROM for_you_heads;`);
  expect(f.book.forYouReconcile(voce, f.book.forYouThreads(voce))).toBe(1);
  await f.settle();
  expect(who(f, t)).toEqual({ voce: ["wrote"] });
  f.log.length = 0;
  expect(f.book.forYouReconcile(voce, f.book.forYouThreads(voce))).toBe(0);
  await f.settle();
  expect(f.log.filter((q) => /for_you/.test(q))).toEqual([]);
});

test("the Inbox's open thread reads: it clears its u wait, reads what arrives, and pings no u for it", async () => {
  const f = fixture();
  const t = await f.thread("Leitura");
  await f.say(t, voce, "Escrevi");
  await f.say(t, ana, "Respondi");
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.book.roomHere("room01", voce, t, true, true, true); // a look that reads
  await f.settle();
  expect(f.news()).toEqual([]);
  await f.say(t, ana, "Mais uma");
  expect(f.news()).toEqual([]); // read as it arrives
  expect(rows(f, t).map((r) => r.who)).toContain("voce"); // the row stays
  // A plain look (peek, no reads) still reads nothing.
  f.book.roomHere("room01", voce, t, false, true);
  await f.settle();
  await f.say(t, ana, "E outra");
  expect(f.news()).toEqual([`voce:u${t}`]);
});

test("the Inbox reads its open thread when another tab has the room open", async () => {
  const f = fixture();
  const inbox = await f.thread("No Inbox");
  const untouched = await f.thread("Outra conversa");
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  for (const thread of [inbox, untouched]) {
    await f.say(thread, voce, "Escrevi");
    await f.say(thread, ana, "Respondi");
  }
  expect(f.news().sort()).toEqual(
    [`voce:u${inbox}`, `voce:u${untouched}`].sort(),
  );

  f.book.roomHere("room01", voce, inbox, true, true);
  await f.settle();
  expect(f.news().sort()).toEqual(
    [`voce:u${inbox}`, `voce:u${untouched}`].sort(),
  );

  const read = f.book.roomHere("room01", voce, inbox, true, true, true);
  await f.settle();
  expect(f.news()).toEqual([`voce:u${untouched}`]);
  expect(read.opened).toBe(false);
  expect(f.book.threadViewers("main")).toContain(voce);

  f.book.roomHere("room01", voce, inbox, false, true, true);
  expect(f.book.threadViewers("main")).toContain(voce);
});

test("a person who leaves the room leaves the mirror, so a rejoin is written again", async () => {
  const f = fixture();
  const t = await f.thread("Saída");
  await f.say(t, bia, "Oi");
  await f.settle();
  f.book.forYouMembers(people.filter((e) => e !== bia));
  f.db.query(`DELETE FROM for_you WHERE email = ?`).run(bia);
  await f.say(t, ana, "Tchau");
  await f.settle();
  expect(who(f, t).bia).toEqual(["wrote"]);
});

/** The Worker's view of D1 for inboxThreads: a batch of SELECTs answers their rows. */
function workerDb(db: Database) {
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
    batch: async (statements: { all: () => Promise<unknown> }[]) =>
      Promise.all(statements.map((s) => s.all())),
  };
}

test("a thread that waits on you with no row (an older wait the room never projected) is in the Inbox, and its room writes the row", async () => {
  const f = fixture();
  const t = await f.thread("Canais no Studio");
  await f.say(t, voce, "Escrevi aqui");
  await f.say(t, ana, "Respondi");
  await f.settle();
  expect(f.news()).toEqual([`voce:u${t}`]);
  // As before the deploy: the u wait is there, the projection is not.
  f.db.query(`DELETE FROM for_you`).run();
  f.room.exec(`DELETE FROM for_you_people; DELETE FROM for_you_heads;`);
  // main and a DM are never Inbox rows (the rail's and the DM rows'), even with a u wait.
  f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 'umain', ?, 'main', '', ?, 'oi', 5)`,
    )
    .run(voce, ana);
  f.db.exec(`ALTER TABLE users ADD COLUMN for_you_v INTEGER`);
  f.db.query(`UPDATE users SET for_you_v = 1 WHERE email = ?`).run(voce); // the TEMPORARY fill ran
  const env = {
    DB: workerDb(f.db),
    BOOK: { idFromName: (id: string) => id, get: () => f.book },
  } as unknown as Parameters<typeof inboxThreads>[0];
  const first = await inboxThreads(env, voce);
  expect(first.threads.map((x) => [x.thread, x.why])).toEqual([[t, ["need"]]]);
  expect(first.threads[0]).toMatchObject({
    title: "Canais no Studio",
    room: "Produto",
    last: { author: ana, text: "Respondi" },
  });
  InboxThreadsResult.parse(first);
  // The repair: the room wrote its row (need), so the next read has the full row and no gap.
  await f.settle();
  expect(who(f, t)).toEqual({ voce: ["need"] });
  const second = await inboxThreads(env, voce);
  expect(second.threads.map((x) => x.thread)).toEqual([t]);
  expect(second.threads[0]!.creator).not.toBeNull(); // the head, not the wait's copy
});

test("pages: 10 open threads at a time with a cursor, every waiting thread on the first page, no done one; no ?limit= is the old whole list", async () => {
  const f = fixture();
  const waiting = await f.thread("Antiga com novidade");
  await f.say(waiting, voce, "Escrevi");
  await f.say(waiting, ana, "Respondi"); // a u wait for Você
  const done = await f.thread("Concluída");
  await f.say(done, voce, "Feito");
  f.book.setEpicStatus(done, "done");
  const newer: string[] = [];
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 2)); // distinct ts
    const t = await f.thread(`Nova ${i}`);
    await f.say(t, voce, `Linha ${i}`);
    newer.push(t);
  }
  await f.settle();
  f.db.exec(`ALTER TABLE users ADD COLUMN for_you_v INTEGER`);
  f.db.query(`UPDATE users SET for_you_v = 1 WHERE email = ?`).run(voce);
  const env = {
    DB: workerDb(f.db),
    BOOK: { idFromName: (id: string) => id, get: () => f.book },
  } as unknown as Parameters<typeof inboxThreads>[0];
  const first = await inboxThreads(env, voce, undefined, { limit: 10 });
  InboxThreadsResult.parse(first);
  const ids = first.threads.map((x) => x.thread);
  expect(ids.slice(0, 10)).toEqual([...newer].reverse().slice(0, 10));
  expect(ids).toContain(waiting); // older than the page, but it waits on you
  expect(ids).not.toContain(done);
  expect(first.next).toBeString();
  const second = await inboxThreads(env, voce, undefined, {
    limit: 10,
    cursor: first.next!,
  });
  const more = second.threads.map((x) => x.thread);
  expect(more).toEqual([newer[1], newer[0], waiting]);
  expect(second.next).toBeNull();
  // The old call (the native apps): open then done, no cursor.
  const whole = await inboxThreads(env, voce);
  expect(whole.next).toBeUndefined();
  expect(whole.threads.map((x) => x.thread)).toContain(done);
  expect(whole.threads).toHaveLength(14);
}, 60_000);

const at = (f: ReturnType<typeof fixture>, email: string, title: string) =>
  inbox(f, email).find((x) => x.title === title);
const waitRow = (
  f: ReturnType<typeof fixture>,
  ref: string,
  email: string,
  thread: string,
  text = "oi",
  ts = Date.now(),
) =>
  f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', ?, ?, ?, '', '', ?, ?)`,
    )
    .run(ref, email, thread, text, ts);

test("a ✓ is for one person: the thread is done in their Inbox, with nothing left asking; the room and the others do not change", async () => {
  const f = fixture();
  const t = await f.thread("Fatura");
  await f.say(t, voce, "Comecei");
  await f.say(t, ana, `${link("person", uidOf(voce), "Você")} viu?`);
  waitRow(f, "m77", voce, t);
  waitRow(f, "m77", ana, t);
  f.db
    .query(
      `INSERT INTO digest_items (email, book_id, msg_id, thread) VALUES (?, 'room01', 77, ?)`,
    )
    .run(voce, t);
  expect(f.news()).toContain(`voce:u${t}`);
  expect(await f.book.forYouMine("room01", voce, t, true)).toBe("ok");
  await f.settle();
  expect(at(f, voce, "Fatura")).toMatchObject({
    done: true,
    done_for_me: true,
  });
  expect(at(f, voce, "Fatura")!.status).not.toBe("done");
  expect(at(f, ana, "Fatura")).toMatchObject({ done: false });
  expect(at(f, ana, "Fatura")!.done_for_me).toBeUndefined();
  expect(f.book.epics().find((e) => e.id === t)!.done).toBeFalsy();
  expect(f.news()).not.toContain(`voce:u${t}`);
  expect(f.db.query(`SELECT email FROM waits WHERE ref = 'm77'`).all()).toEqual(
    [{ email: ana }],
  );
  expect(f.db.query(`SELECT * FROM digest_items`).all()).toEqual([]);
  // again: nothing more. Taken back: open.
  expect(await f.book.forYouMine("room01", voce, t, true)).toBe("ok");
  expect(await f.book.forYouMine("room01", voce, t, false)).toBe("ok");
  expect(at(f, voce, "Fatura")).toMatchObject({ done: false });
});

test("done for you: a line that is not for you keeps it, also with its new head; what waits on you brings it back", async () => {
  const f = fixture();
  const t = await f.thread("Obra");
  await f.say(t, ana, "Vou ver.");
  await f.book.actionUnread(voce, t, "Revisar"); // Você is in it by a wait only
  await f.settle();
  const done = async () => {
    expect(await f.book.forYouMine("room01", voce, t, true)).toBe("ok");
    expect(at(f, voce, "Obra")).toMatchObject({ done_for_me: true });
  };
  await done();
  await f.say(t, ana, "Ainda vendo.");
  f.book.renameEpic(t, "Obra nova");
  await f.settle();
  expect(at(f, voce, "Obra nova")).toMatchObject({
    done_for_me: true,
    last: { text: "Ainda vendo." },
  });
  f.book.renameEpic(t, "Obra");
  await f.settle();
  // a mention of you
  await f.say(t, ana, "@voce e aí?");
  expect(at(f, voce, "Obra")).toMatchObject({ done: false });
  expect(f.news()).toContain(`voce:u${t}`);
  // an action (your agent's question, your task in review), also while you look at the thread: no u wait then
  await done();
  f.book.threadViewers = () => [voce];
  await f.book.actionUnread(voce, t, "Revisar de novo");
  await f.settle();
  expect(f.news()).not.toContain(`voce:u${t}`);
  expect(at(f, voce, "Obra")).toMatchObject({ done: false });
});

test("a ✓ never hides an agent's question or a task in review; an old question is gone already", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  await f.say(t, voce, "Bora");
  for (const ref of ["a5", "b6", "t7"]) {
    waitRow(f, ref, voce, t);
    expect(await f.book.forYouMine("room01", voce, t, true)).toBe("action");
    expect(at(f, voce, "Deploy")).toMatchObject({ done: false });
    f.db.query(`DELETE FROM waits WHERE ref = ?`).run(ref);
  }
  waitRow(f, "t8", ana, t); // another person's
  waitRow(f, "a9", voce, t, "⏸", Date.now() - 16 * 60e3);
  expect(await f.book.forYouMine("room01", voce, t, true)).toBe("ok");
});

test("done for you: the offer to close the thread is no longer asked, and the thread stays open", async () => {
  const f = fixture();
  f.db.exec(`ALTER TABLE books ADD COLUMN dm INTEGER`);
  const t = await f.thread("Pronta");
  await f.say(t, voce, "Tudo certo");
  const asked = async () =>
    (
      await waitsFor(workerDb(f.db) as Parameters<typeof waitsFor>[0], voce)
    ).filter((w) => w.ref === `e${t}`).length;
  f.db.query(`DELETE FROM waits`).run();
  waitRow(f, `e${t}`, voce, t, "review|2/2");
  expect(await asked()).toBe(1);
  expect(await f.book.forYouMine("room01", voce, t, true)).toBe("ok");
  expect(await asked()).toBe(0);
  await f.book.forYouMine("room01", voce, t, false);
  expect(await asked()).toBe(1);
});

test("done for everyone replaces done for you; a done, killed or unknown thread takes no ✓", async () => {
  const f = fixture();
  const t = f.book.createEpic("Ciclo", [], [], "", undefined, {
    by: { author: voce },
  });
  await f.settle();
  await f.say(t, voce, "Oi");
  await f.book.forYouMine("room01", voce, t, true);
  f.book.setEpicStatus(t, "done");
  await f.settle();
  expect(at(f, voce, "Ciclo")!.done).toBe(true);
  expect(at(f, voce, "Ciclo")!.done_for_me).toBeUndefined();
  expect(await f.book.forYouMine("room01", voce, t, true)).toBe("unknown");
  f.book.setEpicStatus(t, "todo");
  f.book.killThread(t, voce);
  await f.settle();
  for (const id of [t, "main", "nope"])
    expect(await f.book.forYouMine("room01", voce, id, true)).toBe("unknown");
});

test("a ✓ that D1 refuses fails, and the thread stays", async () => {
  const f = fixture();
  const t = await f.thread("Cai");
  await f.say(t, voce, "Oi");
  f.db.exec(`DROP TABLE digest_items`);
  await expect(f.book.forYouMine("room01", voce, t, true)).rejects.toThrow();
  await f.settle();
  expect(at(f, voce, "Cai")).toMatchObject({ done: false });
});
