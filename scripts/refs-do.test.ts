// Refs plan, item 5: the room writes ids (written, not read yet). The actual Book over in-memory SQLite, with D1 as a
// second bun:sqlite database: a post stores its agent and its refs without a new rev, an ack, a claim and a receipt
// store their agent, and an edit resolves its refs again and sends them in msgEdit.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { CURRENT_REV_SQL } from "../src/bookChanges";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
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

const ME = "ana@test.local",
  OTHER = "bruna@test.local",
  ROOM = "room01";

const UID_ME = "aaaaaaaaaaaaaaaaaaaaaaaaaa",
  UID_OTHER = "bbbbbbbbbbbbbbbbbbbbbbbbbb";
const agentLink = (id: string, label: string) =>
  `[@${label}](https://chat.decocms.com/a/${id})`;
const personLink = (uid: string, label: string) =>
  `[@${label}](https://chat.decocms.com/u/${uid})`;
const textOf = (f: { room: Database }, id: number) =>
  (
    f.room.query(`SELECT text FROM messages WHERE id = ?`).get(id) as {
      text: string;
    }
  ).text;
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
    batch: async (sts: { run: () => Promise<unknown> }[]) =>
      Promise.all(sts.map((s) => s.run())),
  };
}

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, uid TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, last_agent INTEGER, last_agent_agent_id TEXT)`,
    `CREATE TABLE router_feedback (book_id TEXT, msg_id INTEGER, action TEXT, who TEXT, agent_id TEXT)`,
    `CREATE TABLE router_cases (book_id TEXT, msg_id INTEGER, email TEXT, agent_id TEXT)`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  entityColumns(db);
  db.run(`INSERT INTO books (id, title, owner) VALUES (?, 'Room', ?)`, [
    ROOM,
    ME,
  ]);
  db.run(`INSERT INTO members VALUES (?, ?), (?, ?)`, [ROOM, ME, ROOM, OTHER]);
  db.run(
    `INSERT INTO users VALUES (?, 'Ana', 'ana', '${UID_ME}'), (?, 'Bruna', 'bruna', '${UID_OTHER}')`,
    [ME, OTHER],
  );
  for (const [email, name] of [
    [ME, "claude"],
    [OTHER, "claude"],
  ]) {
    const conn = `s_${email[0]}`;
    db.run(
      `INSERT INTO agents (id, email, client, seen_at) VALUES (?, ?, 'claude-code', ?)`,
      [conn, email, Date.now()],
    );
    db.run(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', 1)`,
      [`r${email[0]}`, email, ROOM, conn, name],
    );
  }
  toEntities(db);
  const pending: Promise<unknown>[] = [];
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
    waitUntil: (p: Promise<unknown>) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = { DB: d1(db) } as unknown as ConstructorParameters<
    typeof Book
  >[1];
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env,
  );
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  const agentId = (email: string) =>
    (
      db
        .query(`SELECT agent_id FROM room_agents WHERE email = ?`)
        .get(email) as { agent_id: string }
    ).agent_id;
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  const rev = () => (room.query(CURRENT_REV_SQL).get() as { rev: number }).rev;
  const row = (id: number) =>
    room.query(`SELECT agent_id, refs FROM messages WHERE id = ?`).get(id) as {
      agent_id: string | null;
      refs: string | null;
    };
  return { book, room, db, agentId, settle, rev, row };
}

test("an agent's post is stored with its mentions as links (PR 2); no refs are written, rev does not move", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const posted = (await f.book.agentPost(
    ROOM,
    ME,
    "@bruna-claude e @bruna, olhem",
    "main",
    [],
    "",
    false,
    false,
    undefined,
    undefined,
    undefined,
    "s_a",
    undefined,
    "claude",
    "claude",
    false,
    false,
    a,
  )) as { id: number };
  const r0 = f.rev();
  await f.settle();
  expect(f.rev()).toBe(r0);
  const row = f.row(posted.id);
  expect(row.agent_id).toBe(a);
  expect(row.refs).toBeNull();
  expect(textOf(f, posted.id)).toBe(
    `${agentLink(f.agentId(OTHER), "bruna-claude")} e ${personLink(UID_OTHER, "bruna")}, olhem`,
  );
});

test("ack, claim and receipt store the agent id", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const m = f.book.addMessage("t1", ME, "alguém revisa?");
  await f.book.agentAckClaim(ROOM, "s_a", ME, "Claude", m.id, "doing", "", {
    name: "claude",
    kind: "claude",
    id: a,
  });
  expect(
    f.room.query(`SELECT agent_id FROM acks WHERE msg_id = ?`).get(m.id),
  ).toEqual({ agent_id: a });
  f.book.receipt({
    agent: "s_a",
    email: ME,
    who: "Claude",
    read: m.id,
    delivered: m.id,
    name: "claude",
    kind: "claude",
    agent_id: a,
  });
  expect(
    f.room.query(`SELECT agent_id FROM receipts WHERE agent = 's_a'`).get(),
  ).toEqual({ agent_id: a });
  // A later receipt without the id keeps it.
  f.book.receipt({
    agent: "s_a",
    email: ME,
    who: "Claude",
    read: m.id,
    delivered: m.id,
  });
  expect(
    f.room.query(`SELECT agent_id FROM receipts WHERE agent = 's_a'`).get(),
  ).toEqual({ agent_id: a });
});

test("an edit stores its text with links and drops the old refs (PR 3); msgEdit carries no refs", async () => {
  const f = fixture();
  const m = f.book.addMessage("main", ME, "oi @bruna");
  // An old message's refs (from before the links).
  f.room.run(`UPDATE messages SET refs = ? WHERE id = ?`, [
    JSON.stringify({
      people: [{ email: OTHER, start: 3, end: 9 }],
      agents: [],
      unresolved: [],
    }),
    m.id,
  ]);
  const sent: unknown[] = [];
  Object.assign(f.book, {
    broadcastAbout: (_id: number, data: unknown) => sent.push(data),
  });
  expect(
    await f.book.changeMessage(
      m.id,
      { email: ME, agent: false },
      "na verdade @ana-claude",
    ),
  ).toEqual({ ok: true });
  const linked = `na verdade ${agentLink(f.agentId(ME), "ana-claude")}`;
  expect(textOf(f, m.id)).toBe(linked);
  expect(f.row(m.id).refs).toBeNull();
  expect(sent).toEqual([
    { t: "msgEdit", id: m.id, text: linked, edited: expect.any(Number) },
  ]);
});

// ---- item 6: the wire ----
const privateReply = async (f: ReturnType<typeof fixture>) => {
  const ask = f.book.addMessage("main", ME, "❓ Seu Claude pergunta: posso?", {
    kind: "agent",
    choices: { options: ["sim", "não"], multi: false },
  });
  const reply = f.book.addMessage(
    "main",
    ME,
    await f.book.linkText("@bruna sim"),
    { replyTo: ask.id },
  );
  await f.settle();
  expect(
    f.room.query(`SELECT private_to FROM messages WHERE id = ?`).get(reply.id),
  ).toEqual({ private_to: ME });
  expect(f.row(reply.id).refs).toBeNull();
  return reply;
};

test("a post's text is linked before it is stored; an old client's picks are not needed", async () => {
  const f = fixture();
  const out = (await f.book.humanPost(
    ROOM,
    ME,
    "  @bruna-claude olha",
    "main",
    false,
    {
      mentions: {
        agents: [
          { agent_id: f.agentId(OTHER), start: 0, end: 13 },
          { agent_id: f.agentId(ME), start: 14, end: 18 },
        ],
      },
    },
  )) as { ok: true; id: number };
  await f.settle();
  // The trim comes first, then the link; the id comes from the room, not from the client.
  expect(textOf(f, out.id)).toBe(
    `${agentLink(f.agentId(OTHER), "bruna-claude")} olha`,
  );
  expect(f.row(out.id).refs).toBeNull();
});

test("read_room: ids beside the names, and participants of the members only", async () => {
  const f = fixture();
  f.db.run(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('rx', 'ex@test.local', ?, 's_x', 'claude', 'claude', 1)`,
    [ROOM],
  );
  const a = f.agentId(ME);
  const m = f.book.addMessage(
    "main",
    ME,
    await f.book.linkText("@ana-claude faz isso"),
  );
  await f.settle();
  f.room.run(
    `INSERT INTO claims (msg_id, agent, email, name, ts, agent_id) VALUES (?, 's_a', ?, 'claude', ?, ?)`,
    [m.id, ME, Date.now(), a],
  );
  const out = await f.book.agentRead(ROOM, 0, ME, {
    agents: ["claude"],
    me: "claude",
  });
  const msg = out.messages.find((x) => x.id === m.id)!;
  expect(msg.to_agent).toBe("claude");
  expect(msg.to_agent_ids).toEqual([a]);
  expect(msg.claimed_by).toBe("@claude");
  expect(msg.claimed_by_id).toBe(a);
  // Its refs come from the link, read by id (no stored refs since PR 2).
  expect(msg.refs?.agents).toEqual([
    { agent_id: a, start: 0, end: "@ana-claude".length, addresses: true },
  ]);
  expect(Object.keys(out.participants.people).sort()).toEqual([ME, OTHER]);
  expect(out.participants.agents[f.agentId(OTHER)]).toEqual({
    name: "claude",
    owner: OTHER,
    full: "bruna-claude",
  });
  // An agent of someone who is not a member is not named.
  expect(out.participants.agents.s_x).toBeUndefined();
});

test("privacy: a private message's people stay out of read_room, search, msgEdit, mail and the replica", async () => {
  const f = fixture();
  const queued: unknown[] = [];
  Object.assign(f.book, {
    queueMentions: async (m: unknown) => void queued.push(m),
  });
  const reply = await privateReply(f);
  // Mail and push: a private message queues no mention.
  expect(queued).toEqual([]);
  // read_room (its owner is the only one who reads it).
  const read = await f.book.agentRead(ROOM, 0, ME, { agents: [] });
  expect(
    read.messages.find((x) => x.id === reply.id)?.refs?.people ?? [],
  ).toEqual([]);
  // search: no refs at all.
  const found = f.book.search(ROOM, "sim", 8, ME);
  expect(
    JSON.stringify(found.messages.find((x) => x.id === reply.id)),
  ).not.toContain(OTHER);
  // msgEdit.
  const sent: { refs?: { people: unknown[] } }[] = [];
  Object.assign(f.book, {
    broadcastAbout: (_id: number, data: (typeof sent)[number]) =>
      sent.push(data),
  });
  expect(
    await f.book.changeMessage(
      reply.id,
      { email: ME, agent: false },
      "@bruna não",
    ),
  ).toEqual({ ok: true });
  // No refs go out with an edit (PR 3); the stored text has the link, which only its owner reads.
  expect(sent[0]!.refs).toBeUndefined();
  expect(f.row(reply.id).refs).toBeNull();
});

// ---- item 8: dedupe and ownership by id ----
test("claims store the agent id; the same seat in a new session (renamed) keeps its claim; another agent does not", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const m = f.book.addMessage("t1", ME, "alguém revisa?");
  const ack = (
    conn: string,
    self: { name: string; kind: string; id?: string },
  ) =>
    f.book.agentAck(
      ROOM,
      conn,
      ME,
      "Claude",
      m.id,
      "doing",
      "",
      self,
      true,
    ) as { claimed?: boolean };
  expect(ack("s_a", { name: "claude", kind: "claude", id: a }).claimed).toBe(
    true,
  );
  expect(
    f.room
      .query(`SELECT agent, name, agent_id FROM claims WHERE msg_id = ?`)
      .get(m.id),
  ).toEqual({ agent: "s_a", name: "claude", agent_id: a });
  // Renamed and reconnected: a new session, a new name, the same agent.
  expect(ack("s_a2", { name: "revisor", kind: "claude", id: a }).claimed).toBe(
    true,
  );
  // Another agent of the same person, under the claim's old name: by id it is not the owner.
  expect(
    ack("s_b", { name: "claude", kind: "claude", id: "a_other" }).claimed,
  ).toBe(false);
});

test("ack dedupe: one ack per agent id; a row from before ids goes by name", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const m = f.book.addMessage("t1", ME, "faz isso");
  // A row from before ids (agent_id NULL), then the same seat with its id: the old row goes.
  f.room.run(
    `INSERT INTO acks (msg_id, agent, email, who, status, ts, name) VALUES (?, 's_old', ?, 'Claude', 'doing', 1, 'claude')`,
    [m.id, ME],
  );
  f.book.agentAck(ROOM, "s_a", ME, "Claude", m.id, "doing", "", {
    name: "claude",
    kind: "claude",
    id: a,
  });
  expect(
    f.room.query(`SELECT agent FROM acks WHERE msg_id = ?`).all(m.id),
  ).toEqual([{ agent: "s_a" }]);
  // Renamed, new session: still one ack (by id, though the name changed).
  f.book.agentAck(ROOM, "s_a2", ME, "Claude", m.id, "done", "", {
    name: "revisor",
    kind: "claude",
    id: a,
  });
  expect(
    f.room.query(`SELECT agent, name FROM acks WHERE msg_id = ?`).all(m.id),
  ).toEqual([{ agent: "s_a2", name: "revisor" }]);
  // Another agent that happens to have the old name keeps its own ack beside it.
  f.book.agentAck(ROOM, "s_b", ME, "Claude", m.id, "doing", "", {
    name: "revisor",
    kind: "claude",
    id: "a_other",
  });
  expect(
    f.room.query(`SELECT count(*) AS n FROM acks WHERE msg_id = ?`).get(m.id),
  ).toEqual({ n: 2 });
});

// ---- item 9: backfill ----
// ---- mentions as links, PR 1 (read side): nothing writes a link yet, every reader takes one ----

test("links: a mention link names its seated agent by id (a stale label too); quoted, it never addresses", async () => {
  const f = fixture();
  const mine = f.agentId(ME);
  const text = `${agentLink(mine, "old-name")} faz isso\n> ${agentLink(mine, "x")} citado\n${agentLink("a_nobody", "ghost")}`;
  const m = f.book.addMessage("main", ME, text);
  await f.settle();
  const read = await f.book.agentRead(ROOM, 0, ME, { agents: [] });
  const refs = read.messages.find((x) => x.id === m.id)!.refs!;
  // Its spans point into the flat text read_room hands (PR 3).
  const flat = read.messages.find((x) => x.id === m.id)!.text;
  expect(
    refs.agents.map((a) => [flat.slice(a.start, a.end), a.addresses]),
  ).toEqual([
    ["@ana-claude", true],
    ["@ana-claude", false],
  ]);
  // An id that is no seat here names no one.
  expect(JSON.stringify(refs)).not.toContain("a_nobody");
});

test("links: read_room reads a link as the agent's current @name, and plain text as it is", async () => {
  const f = fixture();
  const other = f.agentId(OTHER);
  const m = f.book.addMessage(
    "main",
    OTHER,
    `oi ${agentLink(other, "stale")}, veja`,
  );
  const plain = f.book.addMessage("main", OTHER, "oi @bruna-claude, veja");
  await f.settle();
  const out = await f.book.agentRead(ROOM, 0, ME, {
    agents: ["claude"],
    me: "claude",
  });
  const text = (id: number) => out.messages.find((x) => x.id === id)!.text;
  expect(text(m.id)).toContain("oi @bruna-claude, veja");
  expect(text(m.id)).not.toContain("https://");
  expect(text(m.id)).toBe(text(plain.id));
});

test("links: search ignores URLs and finds the label", async () => {
  const f = fixture();
  f.book.addMessage(
    "main",
    ME,
    `pergunta pra ${agentLink(f.agentId(OTHER), "bruna-claude")}`,
  );
  expect(f.book.search(ROOM, "decocms", 8, ME).messages).toEqual([]);
  const hit = f.book.search(ROOM, "bruna-claude", 8, ME).messages;
  expect(hit).toHaveLength(1);
  expect(hit[0]!.snippet).toBe("pergunta pra @bruna-claude");
});

test("the text limit counts the flat text: a link is never cut", async () => {
  const f = fixture();
  const link = agentLink(f.agentId(OTHER), "bruna-claude");
  const out = (await f.book.humanPost(
    ROOM,
    ME,
    `${"a".repeat(3980)} ${link}`,
    "main",
    false,
  )) as { ok: true; id: number };
  const text = (
    f.room.query(`SELECT text FROM messages WHERE id = ?`).get(out.id) as {
      text: string;
    }
  ).text;
  // 3980 + 1 + "@bruna-claude" (13) = 3994 flat: the whole link stays, though the stored text is longer than 4000.
  expect(text.endsWith(link)).toBe(true);
  expect(text.length).toBeGreaterThan(4000);
});

test("links: the router reads a message and its thread flat (same prompt as the plain text)", async () => {
  const f = fixture();
  const other = f.agentId(OTHER);
  f.book.addMessage("main", OTHER, `antes ${agentLink(other, "x")}`);
  f.book.addMessage(
    "main",
    OTHER,
    `pede pra ${agentLink(other, "stale")} revisar`,
  );
  await f.settle();
  const input = await f.book.routerInput(ROOM, 0, ME);
  const last = input.messages.at(-1)!;
  // By id, the current name (PR 2), never the stored label.
  expect(last.text).toBe("pede pra @bruna-claude revisar");
  expect(last.recent).toContain("antes @bruna-claude");
  expect(JSON.stringify(input)).not.toContain("chat.decocms.com/a/");
});

// ---- a renamed agent still knows its own messages (Gimenes #9182, thread fcbe53e7) ----

test("rename: the address, the claim and the wake go by agent id; to_agent and claimed_by say the current name", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  // Another live agent of the same person, to check that "not for you" still works.
  f.db.run(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('rc', ?, ?, 'a_rc', 'codex', 'codex', 1)`,
    [ME, ROOM],
  );
  const log = (id: number, seat: string, name: string) =>
    f.db.run(
      `INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'wake', ?, ?, 'at')`,
      [ROOM, id, ME, JSON.stringify([seat]), JSON.stringify([name])],
    );
  // Decided for the agent while it was @claude, and claimed by it under that name.
  const before = f.book.addMessage("main", ME, "@ana-claude sobe a #481");
  log(before.id, "ra", "claude");
  f.room.run(
    `INSERT INTO claims (msg_id, agent, email, name, ts, agent_id) VALUES (?, 's_a', ?, 'claude', ?, ?)`,
    [before.id, ME, Date.now(), a],
  );
  // Then its human renames it @boss.
  f.db.run(`UPDATE room_agents SET name = 'boss' WHERE id = 'ra'`);
  // The wake: the message decided before the rename still wakes it, and not the other agent.
  expect(
    await f.book.roleWake(ROOM, 0, ME, null, { name: "boss", id: a }),
  ).toBe(true);
  expect(
    await f.book.roleWake(ROOM, 0, ME, null, { name: "codex", id: "a_rc" }),
  ).toBe(false);
  // After the rename: one to it under the new name, one to the other agent, and one that the other agent claimed under
  // the name this agent has now (a claim's stored name is no proof of who took it).
  const after = f.book.addMessage("main", ME, "@ana-boss e agora?");
  log(after.id, "ra", "boss");
  const other = f.book.addMessage("main", ME, "@ana-codex roda os testes");
  log(other.id, "rc", "codex");
  const stolen = f.book.addMessage("main", ME, "alguém revisa?");
  log(stolen.id, "ra", "boss");
  f.room.run(
    `INSERT INTO claims (msg_id, agent, email, name, ts, agent_id) VALUES (?, 's_rc', ?, 'boss', ?, 'a_rc')`,
    [stolen.id, ME, Date.now()],
  );
  await f.settle();
  const out = await f.book.agentRead(ROOM, 0, ME, {
    agents: ["boss", "codex"],
    me: "boss",
    meId: a,
    address: true,
  });
  const msg = (id: number) => out.messages.find((x) => x.id === id)!;
  expect(msg(before.id).not_for_you).toBeUndefined();
  expect(msg(before.id).to_agent).toBe("boss");
  expect(msg(before.id).to_agent_ids).toEqual([a]);
  expect(msg(before.id).claimed_by).toBe("@boss");
  expect(msg(after.id).not_for_you).toBeUndefined();
  expect(msg(other.id).not_for_you).toBe(true);
  expect(msg(other.id).to_agent).toBe("codex");
  // Claimed by another agent: by id it is not this one's, though the claim's name is this one's name now.
  expect(msg(stolen.id).not_for_you).toBe(true);
  expect(msg(stolen.id).claimed_by).toBe("@codex");
});

test("rename: a claim from before ids (no agent_id) still goes by name", async () => {
  const f = fixture();
  const a = f.agentId(ME);
  const m = f.book.addMessage("main", ME, "alguém revisa?");
  f.room.run(
    `INSERT INTO claims (msg_id, agent, email, name, ts) VALUES (?, 's_old', ?, 'revisor', ?)`,
    [m.id, ME, Date.now()],
  );
  const read = (me: string) =>
    f.book.agentRead(ROOM, 0, ME, { agents: [me], me, meId: a });
  const one = async (me: string) =>
    (await read(me)).messages.find((x) => x.id === m.id)!;
  expect((await one("claude")).not_for_you).toBe(true);
  expect((await one("claude")).claimed_by).toBe("@revisor");
  expect((await one("revisor")).not_for_you).toBeUndefined();
});

// ---- an agent owns a task (Gui, threads 8b5d4a26 and 310eefe1) ----
function taskFixture() {
  const f = fixture();
  Object.assign((f.book as unknown as { env: object }).env, {
    DOC_ROOMS: {
      idFromName: () => "doc",
      get: () => ({ setText: async () => {} }),
    },
  });
  f.db.run(`ALTER TABLE users ADD COLUMN lang TEXT`);
  f.db.run(
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, last_id INTEGER, PRIMARY KEY (book_id, ref, email))`,
  );
  f.db.run(`CREATE TABLE thread_hooks (agent_id TEXT, name TEXT)`);
  // Ana's second agent.
  f.db.run(
    `INSERT INTO agents (id, email, client, seen_at) VALUES ('a_codex', ?, 'codex', ?)`,
    [ME, Date.now()],
  );
  f.db.run(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('rc', ?, ?, 'a_codex', 'codex', 'codex', 1)`,
    [ME, ROOM],
  );
  const claude = (
    f.db
      .query(
        `SELECT agent_id FROM room_agents WHERE email = ? AND name = 'claude'`,
      )
      .get(ME) as { agent_id: string }
  ).agent_id;
  const epic = f.book.createEpic("Layout", [], [ME, OTHER], "");
  const add = async (
    email: string,
    title: string,
    owner: string,
    agent?: { id: string; name: string; kind: string },
  ) =>
    (await f.book.agentEdit(
      ROOM,
      email,
      "add_task",
      { epic_id: epic, title, owner },
      undefined,
      agent,
    )) as { ok: boolean; error?: string; task_id: string };
  const task = (id: string) =>
    f.room
      .query(`SELECT owner, agent, agent_from, status FROM tasks WHERE id = ?`)
      .get(id) as Record<string, string | null>;
  const lines = () =>
    f.room
      .query(
        `SELECT id, author, kind, agent_id, text FROM messages WHERE thread = ? ORDER BY id`,
      )
      .all(epic) as {
      id: number;
      author: string;
      kind: string | null;
      agent_id: string | null;
      text: string;
    }[];
  const asks = () =>
    f.db.query(`SELECT ref, email FROM waits WHERE ref LIKE 'm%'`).all() as {
      ref: string;
      email: string;
    }[];
  const read = async (me: string, email: string, name: string) => {
    const out = await f.book.agentRead(ROOM, 0, email, {
      agents: [name],
      me: name,
      meId: me,
      address: true,
    });
    return {
      tasks: out.epics.find((e) => e.id === epic)!.tasks as Record<
        string,
        unknown
      >[],
      messages: out.messages.filter((m) => m.epic_id === epic),
    };
  };
  return { ...f, claude, epic, add, task, lines, asks, read };
}

test("a task given by the agent's own side is an instruction; the agent is mentioned and sees it as its own", async () => {
  const f = taskFixture();
  const { task_id } = await f.add(ME, "Fazer o layout @bruna", "@ana-codex", {
    id: f.claude,
    name: "claude",
    kind: "claude",
  });
  await f.settle();
  expect(f.task(task_id)).toMatchObject({
    owner: ME,
    agent: "a_codex",
    agent_from: null,
  });
  const [line, ...more] = f.lines();
  expect(more).toEqual([]);
  expect(line).toMatchObject({ author: ME, kind: "agent", agent_id: f.claude });
  expect(line!.text).toContain(agentLink("a_codex", "ana-codex"));
  // The title's own @ mentions nobody.
  expect(line!.text).not.toContain(UID_OTHER);
  expect(f.asks()).toEqual([]);
  const seen = await f.read("a_codex", ME, "codex");
  expect(seen.messages[0]).toMatchObject({ from_your_human: true });
  expect(seen.tasks[0]).toMatchObject({ agent: "@ana-codex", yours: true });
  // The other agent of the same person reads whose it is.
  expect(
    (await f.read(f.claude, ME, "claude")).tasks[0]!.yours,
  ).toBeUndefined();
});

test("a task given by another person is a request to the agent's person, never an instruction to the agent", async () => {
  const f = taskFixture();
  const bruna = f.agentId(OTHER);
  const { task_id } = await f.add(OTHER, "Apagar o banco", "a_codex", {
    id: bruna,
    name: "claude",
    kind: "claude",
  });
  await f.settle();
  expect(f.task(task_id)).toMatchObject({
    owner: ME,
    agent: "a_codex",
    agent_from: OTHER,
  });
  const seen = await f.read("a_codex", ME, "codex");
  expect(seen.messages[0]).toMatchObject({ from_your_human: false });
  expect(seen.tasks[0]).toMatchObject({ needs_ok_of_owner: true });
  expect(seen.tasks[0]!.yours).toBeUndefined();
  expect(String(seen.tasks[0]!.asked_by)).toContain(OTHER);
  // It waits on Ana, in her Inbox, and nothing nudges her agent to do it.
  expect(f.asks()).toEqual([{ ref: `m${f.lines()[0]!.id}`, email: ME }]);
  expect((await f.book.inboxTasks(ROOM, ME)).map((t) => t.task_id)).toEqual([
    task_id,
  ]);
  // Bruna can't lift the mark: not by giving it again, not by moving it.
  expect(
    await f.book.agentEdit(ROOM, OTHER, "update_task", {
      task_id,
      owner: "a_codex",
    }),
  ).toMatchObject({ ok: true });
  f.book.agentTask(ROOM, task_id, "doing", OTHER, bruna);
  expect(f.task(task_id).agent_from).toBe(OTHER);
  expect(f.lines()).toHaveLength(1);
  // Ana gives it: her OK, said to the agent as her own instruction.
  await f.book.assignTask(task_id, "a_codex", undefined, { email: ME });
  expect(f.task(task_id).agent_from).toBeNull();
  const after = await f.read("a_codex", ME, "codex");
  expect(after.messages.at(-1)).toMatchObject({ from_your_human: true });
  expect(after.tasks[0]).toMatchObject({ yours: true });
});

test("a person gives a task in the app: the same rule, by who they are", async () => {
  const f = taskFixture();
  const id = f.book.addTask(f.epic, "Publicar")!;
  await f.book.assignTask(id, f.agentId(OTHER), undefined, { email: ME });
  await f.settle();
  expect(f.task(id)).toMatchObject({ owner: OTHER, agent_from: ME });
  expect(f.lines()[0]).toMatchObject({ author: ME, kind: null });
  expect(f.asks().map((a) => a.email)).toEqual([OTHER]);
  // A client that knows no agents sends the person along with a new due date: the agent stays. The person alone takes it.
  const [by, agent] = [{ email: OTHER }, f.agentId(OTHER)];
  await f.book.assignTask(id, OTHER, "sexta", by);
  expect(f.task(id).agent).toBe(agent);
  await f.book.assignTask(id, OTHER, undefined, by);
  expect(f.task(id)).toMatchObject({ owner: OTHER, agent: null });
});

test("an agent that takes a task writes no line; an unknown, off or absent agent is refused by name", async () => {
  const f = taskFixture();
  const self = { id: f.claude, name: "claude", kind: "claude" };
  const { task_id } = await f.add(ME, "Meu", f.claude, self);
  expect(f.task(task_id)).toMatchObject({ agent: f.claude });
  expect(f.lines()).toEqual([]);
  expect((await f.add(ME, "X", "@ana-gemini", self)).error).toContain(
    "@ana-codex",
  );
  expect((await f.add(ME, "X", "a_nope", self)).ok).toBe(false);
  expect((await f.add(ME, "X", "fora@test.local", self)).ok).toBe(false);
  f.db.run(`UPDATE room_agents SET on_ = 0 WHERE agent_id = 'a_codex'`);
  expect((await f.add(ME, "X", "@ana-codex", self)).error).toContain("is off");
  f.db.run(`DELETE FROM members WHERE email = ?`, [OTHER]);
  expect((await f.add(ME, "X", "@bruna-claude", self)).ok).toBe(false);
});

test("the Inbox: not while the agent works, back in review and when the agent is off or removed", async () => {
  const f = taskFixture();
  const { task_id } = await f.add(ME, "Fazer", "@ana-codex");
  const inbox = async () => (await f.book.inboxTasks(ROOM, ME)).length;
  f.book.agentTask(ROOM, task_id, "doing", ME, "a_codex");
  expect(await inbox()).toBe(0);
  f.book.agentTask(ROOM, task_id, "review", ME, "a_codex");
  expect(await inbox()).toBe(1);
  // A review waits on the person, never only on the agent.
  expect(
    f.book
      .reviewTasks(f.book.epics(), f.book.roomTasks())
      .map((w) => [w.task, w.owner]),
  ).toEqual([[task_id, ME]]);
  f.book.agentTask(ROOM, task_id, "doing", ME, "a_codex");
  for (const off of [
    `UPDATE room_agents SET on_ = 0 WHERE agent_id = 'a_codex'`,
    `UPDATE room_agents SET on_ = 1, removed_at = 1 WHERE agent_id = 'a_codex'`,
  ]) {
    f.db.run(off);
    expect(await inbox()).toBe(1);
    const [t] = (await f.read(f.claude, ME, "claude")).tasks;
    expect(String(t!.owner)).toContain(ME);
    expect(t!.agent).toBeUndefined();
  }
});

test("start_thread's tasks and an unowned task moved by an agent belong to that agent", async () => {
  const f = taskFixture();
  const out = (await f.book.agentEpic(
    ROOM,
    ME,
    "Home nova",
    "goal",
    ["Fazer"],
    "Claude",
    undefined,
    "s_a",
    false,
    false,
    undefined,
    f.claude,
  )) as { tasks: { id: string }[] };
  expect(f.task(out.tasks[0]!.id)).toMatchObject({
    owner: ME,
    agent: f.claude,
  });
  const loose = f.book.addTask(f.epic, "Solta")!;
  f.book.agentTask(ROOM, loose, "doing", ME, "a_codex");
  expect(f.task(loose)).toMatchObject({ owner: ME, agent: "a_codex" });
});
