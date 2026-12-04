// A thread's news (Gimenes): a new message in a thread that is for you (you wrote there, were mentioned, your agent
// wrote or reacted there, or something waits on you there: shared/threadForYou.ts) is one u<thread> wait for you, 1
// per thread however many messages, until you read the thread or it is done. Not for its author, not for who looks at
// the thread, never in main. The actual Book over in-memory SQLite; D1 is a second bun:sqlite database.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { resolveRefs } from "../shared/refs";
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
  ana = "ana@example.com",
  bia = "bia@example.com",
  carla = "carla@example.com",
  dani = "dani@example.com";
const people = [voce, ana, bia, carla, dani];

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

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, about TEXT, PRIMARY KEY (book_id, ref, email));
    CREATE TABLE books (id TEXT PRIMARY KEY, epics TEXT, title TEXT, owner TEXT, folder TEXT, summary TEXT, updated_at INTEGER,
      last_by TEXT, last_text TEXT, last_agent INTEGER, last_agent_name TEXT, last_agent_agent_id TEXT, last_msg_id INTEGER,
      last_human_id INTEGER, last_agent_id INTEGER);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT);
    CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER);
    CREATE TABLE human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id));
    CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id));
    INSERT INTO books (id, title) VALUES ('room01', 'Produto');`);
  for (const email of people) {
    const handle = email.split("@")[0]!;
    db.query(`INSERT INTO members (book_id, email) VALUES ('room01', ?)`).run(
      email,
    );
    db.query(`INSERT INTO users VALUES (?, ?, ?)`).run(email, handle, handle);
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
  book.set("book_id", "room01");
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
          `SELECT email, ref FROM waits WHERE ref LIKE 'u%' ORDER BY email`,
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
  return { book, db, news, row, say, thread, settle, poked, log };
}

test("a new message in a thread you wrote in is one u wait for you, not for its author; more messages keep one", async () => {
  const f = fixture();
  const t = await f.thread("Lançar o app");
  await f.say(t, voce, "Vou cuidar do deploy.");
  expect(f.news()).toEqual([]); // your own message is no news to you
  await f.say(t, ana, "Já subiu?");
  expect(f.news()).toEqual([`voce:u${t}`]);
  await f.say(t, ana, "Tá no ar, confere.");
  expect(f.news()).toEqual([`voce:u${t}`]); // 1 per thread, not per message
  expect(f.row(voce, `u${t}`)).toMatchObject({
    text: "Tá no ar, confere.",
    author: ana,
    topic: "Lançar o app",
  });
  expect(f.poked).toContain(voce);
  // Its author's own message never makes one for them, even after they took part.
  await f.say(t, voce, "Confirmado.");
  expect(f.news()).toEqual([`ana:u${t}`]);
});

test("for you: mentioned, your agent wrote or reacted, or something waits on you; a member who never took part gets none", async () => {
  const f = fixture();
  const t = await f.thread("Pagamentos");
  await f.say(t, ana, "Começando.");
  await f.say(t, carla, "Olhei o log.", { kind: "agent" }); // Carla's agent
  await f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 't9', ?, ?, '', '', 'revisar', 1)`,
    )
    .run(dani, t);
  const m = await f.say(t, ana, "Alguém viu o erro? @bia");
  expect(f.news()).toEqual([
    `bia:u${t}`, // mentioned in it
    `carla:u${t}`, // her agent wrote there
    `dani:u${t}`, // a task in review waits on her there
  ]);
  // A reaction of your agent makes the thread yours too.
  f.book.react(m.id, `${voce}#agent`, "👍");
  await f.say(t, ana, "Corrigi.");
  expect(f.news()).toContain(`voce:u${t}`);
});

test("never in main, never in a done thread, never for who looks at the thread", async () => {
  const f = fixture();
  await f.say("main", voce, "Bom dia");
  await f.say("main", ana, "Bom dia!");
  expect(f.news()).toEqual([]); // main: only its mentions count (m waits)
  const t = await f.thread("Onboarding");
  await f.say(t, voce, "Começo amanhã.");
  f.book.roomHere("room01", voce, t, true); // you look at the thread
  await f.settle();
  await f.say(t, ana, "Combinado.");
  expect(f.news()).toEqual([]);
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  f.book.setEpicStatus(t, "done");
  await f.settle();
  await f.say(t, ana, "Mais uma coisa.");
  expect(f.news()).toEqual([]);
});

test("reading the thread clears it; a heartbeat with nothing to clear writes nothing to D1", async () => {
  const f = fixture();
  const t = await f.thread("Design");
  await f.say(t, voce, "Mandei o Figma.");
  await f.say(t, ana, "Ficou ótimo.");
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.poked.length = 0;
  f.book.roomHere("room01", voce, t, true); // you open the thread
  await f.settle();
  expect(f.news()).toEqual([]);
  expect(f.poked).toContain(voce);
  f.log.length = 0;
  f.book.roomHere("room01", voce, t, true); // the next heartbeat
  await f.settle();
  expect(f.log.filter((q) => /DELETE FROM waits/.test(q))).toEqual([]);
});

test("writing in the thread reads it: your reply clears your news", async () => {
  const f = fixture();
  const t = await f.thread("Infra");
  await f.say(t, voce, "Subi o banco.");
  await f.say(t, ana, "Qual região?");
  expect(f.news()).toEqual([`voce:u${t}`]);
  await f.say(t, voce, "us-east.");
  expect(f.news()).toEqual([`ana:u${t}`]);
});

test("done clears the thread's news for everyone", async () => {
  const f = fixture();
  const t = await f.thread("Release");
  await f.say(t, voce, "Pronto pra subir.");
  await f.say(t, bia, "Valeu! @ana");
  expect(f.news()).toEqual([`ana:u${t}`, `voce:u${t}`]);
  f.book.setEpicStatus(t, "done");
  await f.settle();
  expect(f.news()).toEqual([]);
});
