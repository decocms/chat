// The room's mention mail queue (Book.sendDueMail): an alarm that comes before the queue is due leaves one for it.
// The actual Book over an in-memory SQLite (bun:sqlite) standing in for the Durable Object's storage; D1 is a fake.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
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
const { link } = await import("../shared/inline/mention");
const ana = "ana@example.test";
const bruno = "bruno@example.test";
const carla = "carla@example.test";
/** A users.uid (26 hex), the id in a person mention link `[@label](…/u/<uid>)`. */
const uid = (n: number) => n.toString(16).padStart(26, "0");

function cursor(rows: Record<string, unknown>[], written: number) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function fixture() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const statement = () => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    acceptWebSocket: () => {},
    getTags: () => [ana],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = {
    DB: { prepare: statement, batch: async () => [] },
    DOC_ROOMS: {
      idFromName: () => "doc",
      get: () => ({ setText: async () => {} }),
    },
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env as unknown as ConstructorParameters<typeof Book>[1],
  );
  // Another test file in the same run may have mocked cloudflare:workers without keeping ctx/env.
  Object.assign(book, {
    ctx,
    env: (book as unknown as { env?: object }).env ?? env,
  });
  book.set("book_id", "abcdef");
  const wakes: number[] = [];
  book.wakeAt = async (at: number) => {
    wakes.push(at);
  };
  book.members = async () => [ana, bruno, carla];
  book.names = async () => ({
    [ana]: "Ana",
    [bruno]: "Bruno",
    [carla]: "Carla",
  });
  book.handles = async () => ({
    [ana]: "ana",
    [bruno]: "bruno",
    [carla]: "carla",
  });
  book.uids = async () => ({ [ana]: uid(1), [bruno]: uid(2), [carla]: uid(3) });
  return { book, db, wakes };
}

test("an alarm before the mention mail is due wakes the room again at its due time", async () => {
  const { book, db, wakes } = fixture();
  const due = Date.now() + 60_000;
  db.query(`INSERT INTO mail_q (email, msg_id, due) VALUES (?, ?, ?)`).run(
    bruno,
    1,
    due,
  );
  await book.sendDueMail();
  expect(wakes).toEqual([due]);
  // Nothing waiting: no alarm.
  db.query(`DELETE FROM mail_q`).run();
  wakes.length = 0;
  await book.sendDueMail();
  expect(wakes).toEqual([]);
});

// Mentions as links: the link's uid says who it is; its label is a display name that may be anyone's handle.
const misleading = () => `${link("person", uid(2), "carla")} olha isso`; // Bruno's uid, labelled as Carla's handle

test("a mention link queues the mail for whose uid it is, not for whose handle its label reads", async () => {
  const { book, db } = fixture();
  await book.queueMentions({
    id: 7,
    ts: Date.now(),
    thread: "main",
    author: ana,
    text: misleading(),
  } as Parameters<typeof book.queueMentions>[0]);
  const to = db.query(`SELECT email FROM mail_q`).all() as { email: string }[];
  expect(to.map((r) => r.email)).toEqual([bruno]);
});

test("an older message's plain @tag still queues the mail", async () => {
  const { book, db } = fixture();
  await book.queueMentions({
    id: 8,
    ts: Date.now(),
    thread: "main",
    author: ana,
    text: "@carla olha isso",
  } as Parameters<typeof book.queueMentions>[0]);
  const to = db.query(`SELECT email FROM mail_q`).all() as { email: string }[];
  expect(to.map((r) => r.email)).toEqual([carla]);
});

test("findWaits: a person's mention link makes whose uid it is wait, not whose handle its label reads", async () => {
  const { book } = fixture();
  const saved: [number, string[]][] = [];
  book.saveWaits = async (id: number, emails: string[]) => {
    saved.push([id, emails]);
  };
  const old = Date.now() - 10 * 60e3;
  for (const [id, text] of [
    [1, misleading()],
    [2, "@carla e o deploy?"],
  ] as const)
    book.sql.exec(
      `INSERT INTO messages (id, thread, author, text, ts) VALUES (?, 'main', ?, ?, ?)`,
      id,
      ana,
      text,
      old,
    );
  book.set("waits_at_id", "0");
  // Jev (the judge) reads no ask into anyone: only the @tags and links decide who waits.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({ answers: {} })) as unknown as typeof fetch;
  try {
    await book.findWaits();
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(saved).toEqual([
    [1, [bruno]],
    [2, [carla]],
  ]);
});

test("preview_mention_email never mails another person's private line to its recipient", async () => {
  const { book } = fixture();
  const sent: { to: string; subject: string; text: string; html: string }[] =
    [];
  Object.assign((book as unknown as { env: object }).env, {
    EMAIL: { send: async (m: (typeof sent)[number]) => void sent.push(m) },
    SESSION_SECRET: "test-secret",
  });
  const insert = (id: number, text: string, privateTo: string | null) =>
    book.sql.exec(
      `INSERT INTO messages (id, thread, author, text, ts, private_to) VALUES (?, 'main', ?, ?, ?, ?)`,
      id,
      bruno,
      text,
      Date.now(),
      privateTo,
    );
  insert(1, "public line", null);
  insert(2, "private line for Carla only", carla);
  insert(3, "private line for Ana", ana);
  const mailed = () => sent.map((m) => m.text + m.html).join("\n");

  // A message id that is private to someone else is refused, and nothing is sent.
  const refused = await book.previewMentionMail("abcdef", ana, 2);
  expect(refused.ok).toBe(false);
  expect(sent).toEqual([]);

  // The default pick skips lines that are private to others.
  const picked = await book.previewMentionMail("abcdef", ana);
  expect(picked).toMatchObject({ ok: true, message_id: 3 });
  expect(mailed()).not.toContain("private line for Carla only");

  // A queued mention reads only the lines its recipient may see.
  sent.length = 0;
  await book.mentionMail("abcdef", ana, "Ana", [1, 2]);
  expect(mailed()).toContain("public line");
  expect(mailed()).not.toContain("private line for Carla only");
});
