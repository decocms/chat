// A role belongs to the person who wrote its file (shared/roles.ts): another member's agents/<role>.md, with the same
// file name or the same role name, never changes, removes, wakes or silences it. Uploads go through the real storeFile
// (src/rooms.ts) into the real Book over in-memory SQLite, with D1 as a second bun:sqlite database.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { AGENT_NAMES_SCHEMA, ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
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
const { storeFile } = await import("../src/rooms");

type Param = string | number | null;
const ANA = "ana@test.local",
  BIA = "bia@test.local",
  ROOM = "room01",
  MAC = `m_${"a".repeat(32)}`;

function d1(db: Database) {
  const prepare = (query: string) => {
    const bound = (...params: Param[]) => ({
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
    batch: async (sts: { run: () => Promise<unknown> }[]) =>
      Promise.all(sts.map((s) => s.run())),
  };
}

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, router INTEGER, uid TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, roles TEXT)`,
    `INSERT INTO books VALUES ('${ROOM}', 'Sala', '${BIA}', NULL)`,
    AGENT_NAMES_SCHEMA,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  for (const email of [ANA, BIA]) {
    db.run(`INSERT INTO members VALUES (?, ?)`, [ROOM, email]);
    db.run(`INSERT INTO users (email, router) VALUES (?, 0)`, [email]);
  }
  entityColumns(db);
  db.run(`INSERT INTO machine_rooms VALUES (?, ?, 1)`, [MAC, ROOM]);
  const sql = {
    exec(query: string, ...params: Param[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return { toArray: () => [], one: () => ({}), rowsWritten: 0 };
      }
      const statement = room.query(text);
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : (statement.run(...params), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: 0,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const files = new Map<string, unknown>();
  let book: InstanceType<typeof Book>;
  const env = {
    DB: d1(db),
    FILES: {
      put: async (k: string, v: unknown) => void files.set(k, v),
      delete: async (k: string) => void files.delete(k),
    },
    UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    BOOK: {
      idFromName: (id: string) => id,
      get: () => ({
        fetch: (url: string, init?: RequestInit) =>
          book.fetch(new Request(url, init)),
        roleFile: (...a: Parameters<typeof book.roleFile>) =>
          book.roleFile(...a),
      }),
    },
  } as unknown as ConstructorParameters<typeof Book>[1];
  /** The Durable Object starts again over the same storage, as after a deploy. */
  const restart = () => {
    book = new Book(
      ctx as unknown as ConstructorParameters<typeof Book>[0],
      env,
    );
    // Another test file in the same run may have mocked DurableObject with a class that keeps no env.
    Object.assign(book, { env, ctx });
  };
  restart();
  book!.set("book_id", ROOM);
  /** Person `email` uploads agents/<file>.md. */
  const upload = (email: string, file: string, text: string) =>
    storeFile(
      env,
      ROOM,
      email,
      "text/markdown",
      new TextEncoder().encode(text).buffer as ArrayBuffer,
      `agents/${file}.md`,
    );
  let ts = Date.now() - 60_000;
  const post = (author: string, text: string, files: string | null = null) => {
    room
      .query(
        `INSERT INTO messages (thread, author, text, files, ts) VALUES ('main', ?, ?, ?, ?)`,
      )
      .run(author, text, files, ++ts);
    return (
      room.query(`SELECT max(id) AS id FROM messages`).get() as { id: number }
    ).id;
  };
  /** What `email`'s agent started with `--role <role>` (null: none) reads. */
  const read = (email: string, role: string | null) =>
    book.agentRead(ROOM, 0, email, { agents: [], role });
  const wakes = (since: number, email: string, role: string | null) =>
    book.roleWake(ROOM, since, email, role);
  const seat = (email: string, name: string) => {
    db.run(
      `INSERT INTO agents (id, email, client, machine_id, seen_at) VALUES (?, ?, 'claude-code', ?, ?)`,
      [`s_${name}`, email, MAC, Date.now()],
    );
    db.run(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', 1)`,
      [`id-${name}`, email, ROOM, `s_${name}`, name],
    );
    toEntities(db);
  };
  return {
    get book() {
      return book;
    },
    db,
    room,
    restart,
    upload,
    post,
    read,
    wakes,
    seat,
  };
}
const role = (name: string, body: string, keyword = "revisar") =>
  `---\nname: ${name}\ntriggers:\n  keywords: [${keyword}]\n---\n${body}`;

test("another member's upload of the same file name leaves a person's role as it was", async () => {
  const f = fixture();
  await f.upload(ANA, "reviewer", role("reviewer", "ANA'S ROLE"));
  await f.upload(BIA, "reviewer", role("reviewer", "BIA'S ROLE"));
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("ANA'S ROLE");
  // The same name by two people: each agent gets its own human's.
  expect((await f.read(BIA, "reviewer")).role?.context).toBe("BIA'S ROLE");
  // A file with no role in it (a sandbox's CLAUDE.md) removes nothing of another person's.
  await f.upload(BIA, "reviewer", "# Notas");
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("ANA'S ROLE");
  expect((await f.read(BIA, "reviewer")).role).toBeUndefined();
});

test("another member's upload of the same role name in another file leaves a person's role as it was", async () => {
  const f = fixture();
  await f.upload(ANA, "reviewer", role("reviewer", "ANA'S ROLE"));
  await f.upload(BIA, "other", role("reviewer", "BIA'S ROLE"));
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("ANA'S ROLE");
});

test("a role that only another member wrote gives an agent no context, and read_room says why", async () => {
  const f = fixture();
  await f.upload(BIA, "reviewer", role("reviewer", "BIA'S ROLE"));
  const id = f.post(ANA, "@reviewer olha isso");
  const out = await f.read(ANA, "reviewer");
  expect(out.role).toBeUndefined();
  expect(out.roles).toBeUndefined();
  expect(out.role_note).toContain("agents/reviewer.md");
  expect(JSON.stringify(out)).not.toContain("BIA'S ROLE");
  expect(out.messages.find((m) => m.id === id)?.for_your_role).toBeUndefined();
  // Without --role there is nothing to say.
  expect((await f.read(ANA, null)).role_note).toBeUndefined();
});

test("a person changes and removes their own role; a deleted message's file leaves both roles", async () => {
  const f = fixture();
  await f.upload(ANA, "reviewer", role("reviewer", "v1"));
  const bia = await f.upload(BIA, "reviewer", role("reviewer", "BIA'S ROLE"));
  const file = await f.upload(ANA, "reviewer", role("reviewer", "v2"));
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("v2");
  // The room owner (BIA) deletes ANA's message with the role file: it leaves the Files tab, ANA keeps her role.
  const msg = f.post(ANA, "meu papel", JSON.stringify([file]));
  expect(
    await f.book.changeMessage(msg, { email: BIA, agent: false }, null),
  ).toMatchObject({ ok: true });
  expect(f.book.files().map((x) => x.id)).toContain(bia.id);
  expect(f.book.files().map((x) => x.id)).not.toContain(file.id);
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("v2");
  // The same role name in a new file of hers replaces it; the file without a role removes it. BIA's stays.
  await f.upload(ANA, "rev2", role("reviewer", "v3"));
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("v3");
  await f.upload(ANA, "rev2", "# sem papel");
  expect((await f.read(ANA, "reviewer")).role).toBeUndefined();
  expect((await f.read(BIA, "reviewer")).role?.context).toBe("BIA'S ROLE");
});

test("another person's role neither wakes nor silences an agent", async () => {
  const f = fixture();
  f.seat(ANA, "claude");
  await f.upload(ANA, "reviewer", role("reviewer", "ANA'S ROLE"));
  await f.upload(BIA, "reviewer", role("reviewer", "BIA'S ROLE", "deploy"));
  await f.upload(BIA, "qa", role("qa", "BIA'S QA", "deploy"));
  // ANA's role wakes by ANA's keywords, never by BIA's.
  expect(await f.wakes(f.post(ANA, "faz o deploy") - 1, ANA, "reviewer")).toBe(
    false,
  );
  expect(await f.wakes(f.post(ANA, "pode revisar?") - 1, ANA, "reviewer")).toBe(
    true,
  );
  // ANA has no role `qa`: her agent without a role still gets her message that names it, and the one that names her
  // own role is left to that role.
  expect(await f.wakes(f.post(ANA, "@qa testa isso") - 1, ANA, null)).toBe(
    true,
  );
  expect(await f.wakes(f.post(ANA, "@reviewer olha") - 1, ANA, null)).toBe(
    false,
  );
  // `@ana-qa` is no agent of hers (BIA's role is not her handle), so the message goes to her live agents.
  const named = f.post(ANA, "@ana-qa testa");
  const row = f.room
    .query(`SELECT * FROM messages WHERE id = ?`)
    .get(named) as Parameters<InstanceType<typeof Book>["addrInput"]>[1];
  expect((await f.book.addresses(ROOM, ANA, [row])).get(named)).toMatchObject({
    names: ["claude"],
    by: "any",
  });
});

test("a member with no role is woken as in a room without roles", async () => {
  const f = fixture();
  f.seat(ANA, "claude");
  await f.upload(BIA, "reviewer", role("reviewer", "BIA'S ROLE"));
  // Her only agent: every message wakes it, also a line for nobody, as when the listener does not ask the room.
  const id = f.post(BIA, "entrou na sala");
  f.room.run(`UPDATE messages SET tag = 'presence' WHERE id = ?`, [id]);
  const me = { name: "claude", id: "a_idclaude" };
  expect(
    await f.book.roleWake(ROOM, id - 1, ANA, null, { ...me, alone: true }),
  ).toBe(true);
  expect(await f.book.roleWake(ROOM, id - 1, ANA, null, me)).toBe(false);
  // The post-time wake: ANA gets her targeted plan, BIA (who wrote a role) the plain one that wakes all.
  f.seat(BIA, "codex");
  const row = (n: number) =>
    f.room.query(`SELECT * FROM messages WHERE id = ?`).get(n) as Parameters<
      InstanceType<typeof Book>["addrInput"]
    >[1];
  const plan = await f.book.wakePlan(ROOM, row(f.post(ANA, "@ana-claude oi")), [
    ANA,
    BIA,
  ]);
  expect(plan.get(ANA)).toEqual({ to: ["a_idclaude"] });
  expect(plan.has(BIA)).toBe(false);
});

test("roles stored before they had an author go to the author of the newest file of that name, or to nobody", async () => {
  const f = fixture();
  await f.upload(ANA, "reviewer", role("reviewer", "ANA'S ROLE"));
  await f.upload(BIA, "qa", role("qa", "OLD QA"));
  const last = await f.upload(ANA, "qa", role("qa", "ANA'S QA"));
  // What a room kept before: one list, no author. `ghost` has no file row.
  const old = (name: string, context: string) => ({
    name,
    display_name: name,
    mentions: true,
    keywords: [],
    model: null,
    context,
    file: `agents/${name}.md`,
  });
  f.book.set(
    "roles",
    JSON.stringify([
      old("reviewer", "ANA'S ROLE"),
      old("qa", "ANA'S QA"),
      old("ghost", "GHOST"),
    ]),
  );
  // A deleted file still says who wrote the text.
  f.room.run(`UPDATE files SET deleted = 1 WHERE id = ?`, [last.id]);
  f.restart();
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("ANA'S ROLE");
  expect((await f.read(ANA, "qa")).role?.context).toBe("ANA'S QA");
  expect((await f.read(BIA, "qa")).role).toBeUndefined();
  for (const who of [ANA, BIA, ""])
    expect((await f.read(who, "ghost")).role).toBeUndefined();
  // An upload after that never takes an old role over, nor the one nobody owns.
  await f.upload(BIA, "reviewer", "# Notas");
  await f.upload(BIA, "ghost", "# Notas");
  f.restart();
  expect((await f.read(ANA, "reviewer")).role?.context).toBe("ANA'S ROLE");
  expect((await f.read(BIA, "ghost")).role).toBeUndefined();
});
