// "Unread for you" (Gimenes, 04/12: notification = unread). A new message addressed to you
// (shared/threadForYou.ts unreadWaitTargets: it @mentions you, also from your own agent; it replies to a message you
// wrote; it is a person's message in a DM; a reminder for you) makes its conversation unread for you, with the push:
// thread_reads.ping_id in the room, and one u<conversation> row in D1, 1 per conversation however many messages, until
// you read it or it is done. Taking part in a thread, an older mention there or your agent's routine line is no
// reason (Viktor, 2026-12-16: notify only on an @mention). A task in review or your agent's question that arrives
// does the same, once. Not for its author, not for who looks at the conversation. D1 is written only when that
// changes. The actual Book over in-memory SQLite; D1 is a second bun:sqlite database.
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
  opts: { bookId?: string; before?: (room: Database) => void } = {},
) {
  const bookId = opts.bookId ?? "room01";
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  opts.before?.(room);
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
  for (const email of people) {
    const handle = email.split("@")[0]!;
    db.query(`INSERT INTO members (book_id, email) VALUES (?, ?)`).run(
      bookId,
      email,
    );
    db.query(
      `INSERT INTO users (email, name, handle, uid) VALUES (?, ?, ?, ?)`,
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
        uids: Object.fromEntries(people.map((e) => [uidOf(e), e])),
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

/** The D1 statements that wrote a u row (insert or delete). */
const uWrites = (log: string[]) =>
  log.filter((q) =>
    /INSERT INTO waits \(book_id, ref, email, thread, topic, author, text, ts, last_id\)|coalesce\(last_id, 0\) <=|ref LIKE 'u%'/.test(
      q,
    ),
  );
const ping = (f: ReturnType<typeof fixture>, email: string, thread: string) =>
  (
    f.room
      .query(`SELECT ping_id FROM thread_reads WHERE email = ? AND thread = ?`)
      .get(email, thread) as { ping_id: number | null } | null
  )?.ping_id ?? null;

test("a mention in a thread is one u wait for who it names, not for its author; more messages keep one", async () => {
  const f = fixture();
  const t = await f.thread("Lançar o app");
  await f.say(t, voce, "Vou cuidar do deploy.");
  expect(f.news()).toEqual([]); // your own message is no news to you
  await f.say(t, ana, "Já subiu?");
  expect(f.news()).toEqual([]); // you wrote in the thread, but it does not mention you: bold only
  const first = await f.say(t, ana, "@voce já subiu?");
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.log.length = 0;
  await f.say(t, ana, "@voce tá no ar, confere.");
  expect(f.news()).toEqual([`voce:u${t}`]); // 1 per thread, not per message
  // Its text is the first unread message ("since"), and the next one wrote nothing to D1.
  expect(f.row(voce, `u${t}`)).toMatchObject({
    author: ana,
    topic: "Lançar o app",
  });
  expect(f.row(voce, `u${t}`).text).toContain("já subiu?");
  expect(ping(f, voce, t)).toBe(first.id);
  expect(uWrites(f.log)).toEqual([]);
  // Its author's own message never makes one for them, not even when it names them (and writing reads the thread).
  await f.say(t, voce, "@voce @ana confirmado.");
  expect(f.news()).toEqual([`ana:u${t}`]);
});

test("only who a message mentions: not who wrote there, whose agent wrote there, or a wait in the thread", async () => {
  const f = fixture();
  const t = await f.thread("Pagamentos");
  await f.say(t, ana, "Começando.");
  await f.say(t, carla, "Olhei o log.", { kind: "agent" }); // Carla's agent
  expect(f.news()).toEqual([]); // Ana wrote there, and it is Carla's own agent: no mention, no number
  await f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 't9', ?, ?, '', '', 'revisar', 1)`,
    )
    .run(dani, t);
  f.book.roomHere("room01", ana, t, true); // Ana reads it
  await f.settle();
  const m = await f.say(t, ana, "Alguém viu o erro? @bia");
  // Only Bia, mentioned in it. Not Carla (her agent wrote there), and Dani's task in review counted once, when it
  // arrived: not on every message.
  expect(f.news()).toEqual([`bia:u${t}`]);
  // A later line that does not mention Bia is no news for her: her old mention does not follow her.
  f.db.query(`DELETE FROM waits WHERE ref LIKE 'u%'`).run();
  f.room.query(`UPDATE thread_reads SET ping_id = NULL`).run();
  f.book.react(m.id, `${voce}#agent`, "👀");
  await f.say(t, ana, "Corrigi.");
  expect(f.news()).toEqual([]);
});

test("your own agent notifies you only when it mentions you or replies to your message", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  const asked = await f.say(t, voce, "Pode subir?");
  await f.say(t, voce, "Subindo.", { kind: "agent" });
  expect(f.news()).toEqual([]); // a routine line of your agent: bold only
  await f.say(t, voce, "@voce subiu, confere.", { kind: "agent" });
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.book.readThread(voce, t);
  await f.settle();
  expect(f.news()).toEqual([]);
  await f.say(t, voce, "Feito.", { kind: "agent", replyTo: asked.id });
  expect(f.news()).toEqual([`voce:u${t}`]);
});

test("a reply to your message notifies you; a reply to an agent's message notifies nobody", async () => {
  const f = fixture();
  const t = await f.thread("Preço");
  const mine = await f.say(t, voce, "Qual o preço novo?");
  const agents = await f.say(t, bia, "Rodei o cálculo.", { kind: "agent" });
  await f.say(t, ana, "R$ 10.", { replyTo: mine.id });
  expect(f.news()).toEqual([`voce:u${t}`]);
  await f.say(t, carla, "Confere.", { replyTo: agents.id });
  expect(f.news()).toEqual([`voce:u${t}`]); // not Bia: it replies to her agent, not to her
  // In main too.
  const hi = await f.say("main", bia, "Alguém tem o link?");
  await f.say("main", dani, "Tá no doc.", { replyTo: hi.id });
  expect(f.news()).toEqual(["bia:umain", `voce:u${t}`]);
});

test("main: a mention counts; your agent's routine line and other lines are bold only", async () => {
  const f = fixture();
  await f.say("main", voce, "Bom dia");
  await f.say("main", ana, "Bom dia!");
  expect(f.news()).toEqual([]); // bold, not a number
  await f.say("main", ana, "@bia pode olhar o PR?");
  expect(f.news()).toEqual(["bia:umain"]);
  await f.say("main", carla, "Terminei o relatório.", { kind: "agent" });
  expect(f.news()).toEqual(["bia:umain"]);
  await f.say("main", carla, "@carla terminei o relatório.", {
    kind: "agent",
  });
  expect(f.news()).toEqual(["bia:umain", "carla:umain"]);
});

test("@room, @sala and @todos notify every member but the author, in main and in a thread, from an agent too", async () => {
  const f = fixture();
  await f.say("main", ana, "@room deploy às 18h.");
  expect(f.news()).toEqual(["bia:umain", "carla:umain", "dani:umain", "voce:umain"]);
  const t = await f.thread("Release");
  await f.say(t, bia, "@todos congelem o main.");
  expect(f.news().filter((n) => n.endsWith(`u${t}`))).toEqual([
    `ana:u${t}`,
    `carla:u${t}`,
    `dani:u${t}`,
    `voce:u${t}`,
  ]);
  const u = await f.thread("Avisos");
  await f.say(u, carla, "@sala o build quebrou.", { kind: "agent" }); // Carla's agent: Carla too
  expect(f.news().filter((n) => n.endsWith(`u${u}`))).toEqual([
    `ana:u${u}`,
    `bia:u${u}`,
    `carla:u${u}`,
    `dani:u${u}`,
    `voce:u${u}`,
  ]);
});

test("a mention link names who it links to, whatever its label", async () => {
  const f = fixture();
  await f.say("main", ana, `${link("person", uidOf(voce), "Outro Nome")} olha`);
  expect(f.news()).toEqual(["voce:umain"]);
});

test("a DM: a person's message counts for the other one; the other one's agent is bold only, unless it mentions you", async () => {
  const f = fixture({ bookId: "dm0123456789abcdef0123" });
  // A DM has two people.
  f.db.query(`DELETE FROM members WHERE email NOT IN (?, ?)`).run(voce, ana);
  await f.say("main", ana, "Oi, tudo bem?");
  expect(f.news()).toEqual(["voce:umain"]);
  f.book.roomHere("dm0123456789abcdef0123", voce, "main", true);
  await f.settle();
  expect(f.news()).toEqual([]);
  f.book.roomHere("dm0123456789abcdef0123", voce, "main", false);
  await f.settle();
  await f.say("main", ana, "Rodei os testes.", { kind: "agent" }); // Ana's agent
  expect(f.news()).toEqual([]); // not a number for you, nor for Ana (no mention)
  await f.say("main", ana, "@voce os testes passaram.", { kind: "agent" });
  expect(f.news()).toEqual(["voce:umain"]); // it mentions you: it counts
});

test("your own DM (Você): only your agent's done post or reply to you is news for the rail (books.last_news_id)", async () => {
  const bookId = "dm0123456789abcdef0124";
  const f = fixture({ bookId });
  // Your own DM has you alone (and your agents).
  f.db.query(`DELETE FROM members WHERE email != ?`).run(voce);
  const news = () =>
    (
      f.db.query(`SELECT last_news_id FROM books WHERE id = ?`).get(bookId) as {
        last_news_id: number | null;
      }
    ).last_news_id;
  const read = () =>
    (
      f.db
        .query(
          `SELECT last_id FROM human_reads WHERE email = ? AND book_id = ?`,
        )
        .get(voce, bookId) as { last_id: number } | null
    )?.last_id ?? 0;
  const asked = await f.say("main", voce, "Roda os testes?"); // you typed it: no news
  expect(news()).toBeNull();
  const line = await f.say("main", voce, "Rodando…", { kind: "agent" });
  expect(news()).toBeNull(); // a routine line of your agent: bold, not news
  expect(f.news()).toEqual([]); // and no number: it does not mention you
  await f.say("main", voce, "Sobre isso:", {
    kind: "agent",
    replyTo: line.id,
  });
  expect(news()).toBeNull(); // a reply to your agent's own line is not a reply to you
  const reply = await f.say("main", voce, "Passaram.", {
    kind: "agent",
    replyTo: asked.id,
  });
  expect(news()).toBe(reply.id); // a reply to your message
  expect(f.news()).toEqual(["voce:umain"]); // and a number
  const done = await f.say("main", voce, "Feito: PR aberto.", {
    kind: "agent",
    tag: "done",
  });
  expect(news()).toBe(done.id); // a done post
  await f.say("main", voce, "Mais um detalhe.", { kind: "agent" });
  expect(news()).toBe(done.id); // a routine line after it keeps the news where it was
  expect(read()).toBeLessThan(done.id); // still unread for you: Você is on the rail
  // You open it: read past the news, so the rail drops it.
  f.book.roomHere(bookId, voce, "main", true);
  await f.settle();
  expect(read()).toBeGreaterThanOrEqual(done.id);
});

test("a reminder is for its for_who only", async () => {
  const f = fixture();
  await f.say("main", "ai", "Lembrete: enviar o relatório", {
    tag: "reminder",
    forWho: bia,
  });
  expect(f.news()).toEqual(["bia:umain"]);
});

test("never in a done thread, never for who looks at the conversation", async () => {
  const f = fixture();
  const t = await f.thread("Onboarding");
  await f.say(t, voce, "Começo amanhã.");
  f.book.roomHere("room01", voce, t, true); // you look at the thread
  await f.settle();
  await f.say(t, ana, "@voce combinado.");
  expect(f.news()).toEqual([]);
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  f.book.setEpicStatus(t, "done");
  await f.settle();
  await f.say(t, ana, "@voce mais uma coisa.");
  expect(f.news()).toEqual([]);
});

test("reading the thread clears it; a heartbeat with nothing to clear writes nothing to D1", async () => {
  const f = fixture();
  const t = await f.thread("Design");
  await f.say(t, voce, "Mandei o Figma.");
  await f.say(t, ana, "@voce ficou ótimo.");
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.poked.length = 0;
  f.book.roomHere("room01", voce, t, true); // you open the thread
  await f.settle();
  expect(f.news()).toEqual([]);
  expect(ping(f, voce, t)).toBeNull();
  expect(f.poked).toContain(voce);
  f.log.length = 0;
  f.book.roomHere("room01", voce, t, true); // the next heartbeat
  await f.settle();
  expect(f.log.filter((q) => /DELETE FROM waits/.test(q))).toEqual([]);
});

test("an old read never takes a newer message; a delete after a newer insert keeps the row", async () => {
  const f = fixture();
  const t = await f.thread("Corrida");
  await f.say(t, voce, "Começo.");
  const old = await f.say(t, ana, "@voce primeira.");
  f.book.readThread(voce, t, old.id); // read up to it
  await f.settle();
  expect(f.news()).toEqual([]);
  await f.say(t, ana, "@voce segunda.");
  f.book.readThread(voce, t, old.id); // a late read of the older message
  await f.settle();
  expect(f.news()).toEqual([`voce:u${t}`]);
  // D1 out of order: a delete up to the old message does not take the row the newer one wrote.
  await f.book.clearUnreadWait(voce, t, old.id);
  expect(f.news()).toEqual([`voce:u${t}`]);
});

test("a read right after the message, before D1 answers, leaves no row: the room writes D1 in its own order", async () => {
  const f = fixture();
  const t = await f.thread("Ordem");
  await f.say(t, voce, "Começo.");
  const m = f.book.addMessage(t, ana, "@voce rápido."); // not settled: its D1 insert is still on the way
  await new Promise((r) => setTimeout(r, 0));
  f.book.readThread(voce, t, m.id);
  await f.settle();
  expect(f.news()).toEqual([]);
});

test("writing in the thread reads it: your reply clears your news", async () => {
  const f = fixture();
  const t = await f.thread("Infra");
  await f.say(t, voce, "Subi o banco.");
  await f.say(t, ana, "@voce qual região?");
  expect(f.news()).toEqual([`voce:u${t}`]);
  await f.say(t, voce, "@ana us-east.");
  expect(f.news()).toEqual([`ana:u${t}`]);
});

test("done clears the thread's news for everyone", async () => {
  const f = fixture();
  const t = await f.thread("Release");
  await f.say(t, voce, "Pronto pra subir.");
  await f.say(t, bia, "Valeu! @ana @voce");
  expect(f.news()).toEqual([`ana:u${t}`, `voce:u${t}`]);
  f.book.setEpicStatus(t, "done");
  await f.settle();
  expect(f.news()).toEqual([]);
  expect(ping(f, ana, t)).toBeNull();
});

test("a task that arrives in review makes the thread unread for its owner once, again after it comes back; e never does", async () => {
  const f = fixture();
  const t = f.book.createEpic(
    "Checkout",
    [{ title: "Botão", owner: dani }],
    people,
    "",
    undefined,
    { by: { author: ana } },
  );
  await f.settle();
  // An open thread of hers (e) waits on Dani: no reason for a number (D2), on a new message either.
  await f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', ?, ?, ?, '', 'ai', 'parada', 1)`,
    )
    .run(`e${t}`, dani, t);
  await f.say(t, ana, "Começando o botão.");
  expect(f.news()).toEqual([]);
  const review = (status: string) => {
    f.room
      .query(`UPDATE tasks SET status = ? WHERE epic_id = ?`)
      .run(status, t);
    f.book.epicsChanged();
  };
  review("review");
  await f.settle();
  expect(f.news()).toEqual([`dani:u${t}`]); // no new message: the task's arrival
  f.log.length = 0;
  f.book.epicsChanged(); // the board changes again, the task still in review
  await f.settle();
  expect(uWrites(f.log)).toEqual([]);
  f.book.roomHere("room01", dani, t, true);
  await f.settle();
  f.book.roomHere("room01", dani, t, false);
  await f.settle();
  expect(f.news()).toEqual([]);
  review("doing");
  await f.settle();
  review("review"); // back to review: it arrives again
  await f.settle();
  expect(f.news()).toEqual([`dani:u${t}`]);
});

test("your agent's question (a) and its block (b) make the conversation unread for you once", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  await f.say(t, voce, "Pode subir.");
  const q = await f.say(t, ana, "Subindo.");
  f.book.roomHere("room01", voce, t, true);
  await f.settle();
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  expect(f.news()).toEqual([]);
  await f.book.askWait(voce, q.id, t, "❓ Seu Claude pergunta: qual região?");
  await f.settle();
  expect(f.news()).toEqual([`voce:u${t}`]);
  f.log.length = 0;
  await f.book.blockedWait(voce, q.id, "permissão");
  await f.settle();
  expect(uWrites(f.log)).toEqual([]); // already unread: nothing more
});

test("marking the room read reads every conversation and keeps what waits on you to act", async () => {
  const f = fixture();
  const t = await f.thread("Pagamentos");
  await f.say(t, voce, "Comecei.");
  await f.say(t, ana, "@voce boa.");
  await f.say("main", ana, "@voce olha isso");
  await f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 't9', ?, ?, '', '', 'revisar', 1), ('room01', 'm7', ?, 'main', '', ?, 'oi', 1)`,
    )
    .run(voce, t, voce, ana);
  await f.book.markRoomRead("room01", voce);
  await f.settle();
  expect(
    (
      f.db.query(`SELECT ref FROM waits WHERE email = ?`).all(voce) as {
        ref: string;
      }[]
    ).map((r) => r.ref),
  ).toEqual(["t9"]);
  expect(ping(f, voce, t)).toBeNull();
  expect(ping(f, voce, "main")).toBeNull();
  expect(f.book.unreadThreads(voce, "")).toEqual([]);
});

test("opening the room deletes the u rows the room has as read (a failed D1 delete, an older deploy)", async () => {
  const f = fixture();
  const t = await f.thread("Ops");
  await f.say(t, voce, "Comecei.");
  await f.say(t, ana, "@voce boa.");
  await f.db
    .query(
      `INSERT INTO waits (book_id, ref, email, thread, topic, author, text, ts) VALUES ('room01', 'ustale', ?, 'stale', '', ?, 'presa', 1)`,
    )
    .run(voce, ana);
  expect(f.news()).toEqual([`voce:u${t}`, "voce:ustale"].sort());
  f.book.roomHere("room01", voce, "main", true); // opens the room, in main
  await f.settle();
  expect(f.news()).toEqual([`voce:u${t}`]); // the stale one goes; the real one stays
});

test("a ✓ on what is unread for you reads it in the room: its next message is unread again", async () => {
  const f = fixture();
  const t = await f.thread("Inbox");
  await f.say(t, voce, "Começo.");
  await f.say(t, ana, "@voce primeira.");
  expect(f.news()).toEqual([`voce:u${t}`]);
  await f.book.readThreadFor("room01", voce, t);
  expect(f.news()).toEqual([]);
  expect(ping(f, voce, t)).toBeNull();
  await f.say(t, ana, "@voce segunda.");
  expect(f.news()).toEqual([`voce:u${t}`]);
});

/** The pushes the room sends (Book.notify), as `email:thread`, instead of sending them. */
function pushes(f: ReturnType<typeof fixture>) {
  const sent: string[] = [];
  f.book.notify = async (emails: string[], _title, _body, _msg, thread) => {
    for (const e of emails) sent.push(`${e.split("@")[0]}:${thread}`);
  };
  return sent;
}

test("a push goes when a message is addressed to you, never for a line that is not, never to who looks at it", async () => {
  const f = fixture();
  const sent = pushes(f);
  await f.say("main", ana, "Bom dia!"); // bold only: no push
  expect(sent).toEqual([]);
  await f.say("main", ana, "@bia pode olhar o PR?");
  await f.say("main", ana, "@bia e o outro também");
  expect(sent).toEqual(["bia:main", "bia:main"]); // each mention pushes, also while it is unread
  const t = await f.thread("Onboarding");
  await f.say(t, voce, "Começo amanhã.");
  f.book.roomHere("room01", voce, t, true); // you look at the thread
  await f.settle();
  await f.say(t, ana, "@voce combinado.");
  expect(sent).toEqual(["bia:main", "bia:main"]);
  // A line that does not mention you pushes nothing, also in a thread you took part in.
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  await f.say(t, ana, "Mais um detalhe.");
  expect(sent).toEqual(["bia:main", "bia:main"]);
});

/** The pushes, as `email:thread:first|again` (`unread` or `again` from pingUnread). */
function pushFlags(f: ReturnType<typeof fixture>) {
  const sent: string[] = [];
  f.book.notify = async (
    emails: string[],
    _t,
    _b,
    _m,
    thread,
    unread,
    again,
  ) => {
    for (const e of emails)
      sent.push(
        `${e.split("@")[0]}:${thread}:${unread ? "first" : again ? "again" : "?"}`,
      );
  };
  return sent;
}

test("a mention in a conversation that is already unread for you (a task in review) pushes again, with no unread", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  await f.say(t, ana, "Subindo.");
  const sent = pushFlags(f);
  // A task in review made it unread, with its push.
  await f.book.actionUnread(voce, t, "revisar", {
    title: "revisar",
    body: "",
    msg: 1,
  });
  await f.settle();
  expect(sent).toEqual([`voce:${t}:first`]);
  f.log.length = 0;
  await f.say(t, ana, "@voce pode revisar?");
  expect(sent).toEqual([`voce:${t}:first`, `voce:${t}:again`]);
  expect(f.news()).toEqual([`voce:u${t}`]); // still one u row
  expect(uWrites(f.log)).toEqual([]); // and no D1 write for it
});

test("two mentions are two pushes; a mention that also replies to you is one", async () => {
  const f = fixture();
  const sent = pushFlags(f);
  const mine = await f.say("main", voce, "Quem revisa?");
  await f.say("main", ana, "@voce eu, já já.");
  await f.say("main", ana, "@voce pronto.", { replyTo: mine.id });
  expect(sent).toEqual(["voce:main:first", "voce:main:again"]);
});

test("a reply to your message pushes again when the conversation is already unread for you", async () => {
  const f = fixture();
  const t = await f.thread("Preço");
  const mine = await f.say(t, voce, "Qual o preço novo?");
  const sent = pushFlags(f);
  await f.say(t, ana, "@voce olha a planilha.");
  await f.say(t, bia, "R$ 10.", { replyTo: mine.id });
  expect(sent).toEqual([`voce:${t}:first`, `voce:${t}:again`]);
  // A line that neither mentions you nor replies to you does not.
  await f.say(t, bia, "Atualizei a planilha.");
  expect(sent).toHaveLength(2);
});

test("@room in a conversation already unread pushes every member again but its author", async () => {
  const f = fixture();
  const sent = pushFlags(f);
  await f.say("main", ana, "@room deploy às 18h.");
  await f.say("main", ana, "@room adiado para 19h.");
  expect(sent.filter((s) => s.endsWith(":again")).sort()).toEqual([
    "bia:main:again",
    "carla:main:again",
    "dani:main:again",
    "voce:main:again",
  ]);
  expect(sent.some((s) => s.startsWith("ana:"))).toBe(false);
});

test("no second push after you read past the message or stopped following the thread", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  const sent = pushFlags(f);
  await f.say(t, ana, "@voce olha.");
  // Stopped following: a mention brings them back (restoreThreadFollowing), so test the plain gate in pingUnread.
  f.room
    .query(
      `INSERT INTO thread_dismissals (email, thread, marker, dismissed, synced) VALUES (?, ?, 1e9, 1, 1)`,
    )
    .run(voce, t);
  await f.book.pingUnread(
    [voce],
    t,
    1e8,
    { topic: "", author: ana, text: "x", ts: 1 },
    {
      push: { title: "t", body: "b", msg: 1e8 },
      again: [voce],
    },
  );
  await f.settle();
  expect(sent).toEqual([`voce:${t}:first`]);
  // Read past the message (a read that came before its push): nothing.
  f.room.query(`DELETE FROM thread_dismissals`).run();
  f.room
    .query(
      `UPDATE thread_reads SET last_id = 1e9 WHERE email = ? AND thread = ?`,
    )
    .run(voce, t);
  await f.book.pingUnread(
    [voce],
    t,
    1e8,
    { topic: "", author: ana, text: "x", ts: 1 },
    {
      push: { title: "t", body: "b", msg: 1e8 },
      again: [voce],
    },
  );
  await f.settle();
  expect(sent).toEqual([`voce:${t}:first`]);
});

test("a DM's plain line pushes only when it makes the DM unread; a mention there pushes again", async () => {
  const f = fixture({ bookId: "dm0123456789abcdef0123" });
  f.db.query(`DELETE FROM members WHERE email NOT IN (?, ?)`).run(voce, ana);
  const sent = pushFlags(f);
  await f.say("main", ana, "Oi!");
  await f.say("main", ana, "Tudo bem?");
  expect(sent).toEqual(["voce:main:first"]);
  await f.say("main", ana, "@voce responde quando puder.");
  expect(sent).toEqual(["voce:main:first", "voce:main:again"]);
});

test("the push of an unread conversation says unread, so the app's alert draws the red number with the chime", async () => {
  const f = fixture();
  const flags: (boolean | undefined)[] = [];
  f.book.notify = async (_emails, _title, _body, _msg, _thread, unread) => {
    flags.push(unread);
  };
  await f.say("main", ana, "@bia pode olhar o PR?");
  expect(flags).toEqual([true]);
});

test("a push for a DM from a person; an agent pushes only when it mentions you", async () => {
  const f = fixture({ bookId: "dm0123456789abcdef0123" });
  f.db.query(`DELETE FROM members WHERE email NOT IN (?, ?)`).run(voce, ana);
  const sent = pushes(f);
  await f.say("main", ana, "Rodei os testes.", { kind: "agent" });
  expect(sent).toEqual([]); // Ana's own agent, no mention: no push, for Ana either
  await f.say("main", ana, "@voce os testes passaram.", { kind: "agent" });
  expect(sent).toEqual(["voce:main"]);
  f.book.readThread(voce, "main");
  await f.settle();
  await f.say("main", ana, "Oi!");
  expect(sent).toEqual(["voce:main", "voce:main"]); // a person's DM
});

test("a call that starts in a room pushes every other member (not a message: no u row)", async () => {
  const f = fixture();
  const sent = pushes(f);
  (f.book as unknown as { callStarted: (email: string) => void }).callStarted(
    ana,
  );
  await f.settle();
  expect(sent.sort()).toEqual([
    "bia:main",
    "carla:main",
    "dani:main",
    "voce:main",
  ]);
  expect(f.news()).toEqual([]);
});

test("your agent's question pushes once, when it makes the conversation unread; its block after it does not", async () => {
  const f = fixture();
  const t = await f.thread("Deploy");
  await f.say(t, voce, "Pode subir.");
  const q = await f.say(t, ana, "Subindo.");
  f.book.roomHere("room01", voce, t, true);
  await f.settle();
  f.book.roomHere("room01", voce, "main", true);
  await f.settle();
  const sent = pushes(f);
  await f.book.askWait(voce, q.id, t, "❓ Seu Claude pergunta: qual região?");
  await f.settle();
  expect(sent).toEqual([`voce:${t}`]);
  await f.book.blockedWait(voce, q.id, "permissão");
  await f.settle();
  expect(sent).toEqual([`voce:${t}`]);
});

test("the room open's forYou reads every message of an open thread, not only the newest 5 it sends (Gimenes #9090)", async () => {
  const f = fixture();
  const mention = await f.thread("Celular");
  await f.say(mention, ana, "@voce olha isso");
  const wrote = await f.thread("Deploy");
  await f.say(wrote, voce, "Vou cuidar.");
  const agent = await f.thread("Agent");
  await f.say(agent, voce, "Olhei o código.", { kind: "agent" });
  const reacted = await f.thread("Reação");
  const m = await f.say(reacted, ana, "Pronto.");
  f.book.react(m.id, `${voce}#agent`, "👍");
  const other = await f.thread("Outro");
  await f.say(other, ana, "@bia olha");
  // An older message, stored before refs: its @tag by handle.
  const old = await f.thread("Antigo");
  const o = await f.say(old, ana, "@voce antes dos refs");
  f.room.query(`UPDATE messages SET refs = NULL WHERE id = ?`).run(o.id);
  const done = await f.thread("Feito");
  await f.say(done, ana, "@voce feito");
  f.room.query(`UPDATE epics SET done = 1 WHERE id = ?`).run(done);
  for (const t of [mention, wrote, agent, reacted, other, old])
    for (let i = 0; i < 6; i++) f.book.addMessage(t, carla, `mais ${i}`, {});
  await f.settle();
  const win = f.book.roomWindow(mention, voce);
  // The window holds none of the lines that make these threads yours (the newest 5 of each, 60 of the open one).
  expect(
    win.messages.some(
      (x) =>
        x.thread !== mention && (x.author === voce || x.text.includes("@voce")),
    ),
  ).toBe(false);
  expect(f.book.forYouThreads(voce, "voce", uidOf(voce))).toEqual({
    [mention]: ["mentioned"],
    [wrote]: ["wrote"],
    [agent]: ["agent"],
    [old]: ["mentioned"],
  });
  expect(f.book.forYouThreads(bia, "bia", uidOf(bia))).toEqual({
    [other]: ["mentioned"],
  });
});

test("the message a thread started from is the thread's: a mention or a line of yours there makes it for you (Gimenes #9477)", async () => {
  const f = fixture();
  const asked = await f.say("main", ana, "@voce olha isso aqui");
  const t = f.book.createEpic("Olhar isso", [], [], "", undefined, {
    from: asked.id,
    by: { author: ana },
  });
  const mine = await f.say("main", bia, "Vou fazer o deploy.");
  const w = f.book.createEpic("Deploy", [], [], "", undefined, {
    from: mine.id,
    by: { author: bia },
  });
  const other = await f.say("main", ana, "@carla sem você");
  const x = f.book.createEpic("Outro", [], [], "", undefined, {
    from: other.id,
    by: { author: ana },
  });
  await f.settle();
  expect(f.book.forYouThreads(voce, "voce", uidOf(voce))).toEqual({
    [t]: ["mentioned"],
  });
  expect(f.book.forYouThreads(bia, "bia", uidOf(bia))).toEqual({
    [w]: ["wrote"],
  });
  expect(f.book.forYouThreads(dani, "dani", uidOf(dani))[x]).toBeUndefined();
  // The thread stays in their Inbox, but a later line that does not mention them is no news for them.
  f.db.query(`DELETE FROM waits WHERE ref LIKE 'u%'`).run();
  f.room.query(`UPDATE thread_reads SET ping_id = NULL`).run();
  await f.say(t, carla, "Respondi lá.");
  await f.say(w, ana, "Subiu?");
  expect(f.news()).toEqual([]);
});

test("a mention link is a mention whatever its label, in an older message with no refs too (Gimenes #9477)", async () => {
  const f = fixture();
  const t = await f.thread("Celular");
  // Stored as the app sends it: a person link by uid with a display label, no refs.
  const m = await f.say(
    t,
    ana,
    `${link("person", uidOf(voce), "Você Silva")} olha isso`,
  );
  f.room.query(`UPDATE messages SET refs = NULL WHERE id = ?`).run(m.id);
  const other = await f.thread("Outro");
  const o = await f.say(
    other,
    ana,
    `${link("person", uidOf(bia), "Bia")} olha`,
  );
  f.room.query(`UPDATE messages SET refs = NULL WHERE id = ?`).run(o.id);
  await f.settle();
  expect(f.book.forYouThreads(voce, "voce", uidOf(voce))).toEqual({
    [t]: ["mentioned"],
  });
  // Read, then a later line in the thread that does not mention them is no news for who was mentioned earlier.
  f.db.query(`DELETE FROM waits`).run();
  f.room.query(`UPDATE thread_reads SET ping_id = NULL, last_id = 1e9`).run();
  await f.say(t, carla, "Alguém viu?");
  expect(f.news()).toEqual([]);
});
