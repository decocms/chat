// One namespace for @handles (src/handles.ts): a person's and a channel bot's are never the same key, reserved words are
// no one's, and a plain @tag names one thing by one rule (shared/refs/resolve.ts resolveTag), in linkText, in refs and
// for a channel bot's events. D1 is a bun:sqlite stand-in; a batch is one transaction, as in D1.
import { Database } from "bun:sqlite";
import { expect, spyOn, test } from "bun:test";
import { foldHandle, handleKey, reservedHandle } from "../shared/mention";
import { channelBotEmail } from "../shared/channelBot";
import { resolveRefs, resolveTag, agentTags } from "../shared/refs";
import { linkText } from "../shared/inline/link";
import { mentionLinks } from "../shared/inline/mention";
import { NAME_KEEP } from "../shared/agentNames";
import {
  handleHolder,
  HANDLES_BACKFILL,
  HANDLES_OWNER_INDEX,
  HANDLES_TABLE,
} from "../src/handles";
import { ensureHandle, setHandle } from "../src/profile";
import { mentioned } from "../src/mentionmail";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { fixture, install, person, room, other } from "./channel-bot-fixture";

const BOT = channelBotEmail("0123456789abcdef");

test("handleKey: case, accents, NFKC and `.` `_` `-` are one key; foldHandle reads full-width letters", () => {
  for (const same of [
    "dex.silva",
    "Dex_Silva",
    "dex--silva",
    "DËX-SILVA",
    "-dex-silva-",
  ])
    expect(handleKey(same)).toBe("dex-silva");
  expect(handleKey("ｄｅｘ")).toBe("dex");
  expect(foldHandle("ｄｅｘ")).toBe("dex");
  expect(foldHandle("Dëx")).toBe("dex");
  // foldHandle keeps the punctuation: a mention still resolves by it.
  expect(foldHandle("dex.silva")).toBe("dex.silva");
});

test("reserved: the room's tags, @vibe and its aliases, the agents' names and the product's words", () => {
  for (const word of [
    "room",
    "sala",
    "todos",
    "all",
    "everyone",
    "here",
    "chat",
    "vibe",
    "ai",
    "bot",
    "deco",
    "admin",
    "suporte",
    "support",
    "me",
    "eu",
    "claude",
    "codex-2",
    "agent",
    "Todos",
    "s.a.l.a",
  ])
    expect([word, reservedHandle(word)]).toEqual([word, word !== "s.a.l.a"]);
  for (const free of [
    "dex",
    "todos2",
    "salas",
    "claudette",
    "my-claude",
    "dex-bot",
  ])
    expect([free, reservedHandle(free)]).toEqual([free, false]);
});

// ---- one resolver ----

const ANA = "ana@x",
  DEX = "dex@x",
  TODOS = "t@x";
const people = {
  members: [ANA, DEX, TODOS],
  names: { [ANA]: "Ana", [DEX]: "Dex Silva", [TODOS]: "Todos" },
  handles: { [ANA]: "ana", [DEX]: "dex", [TODOS]: "todos" },
};
const uids = {
  [ANA]: "a".repeat(26),
  [DEX]: "d".repeat(26),
  [TODOS]: "e".repeat(26),
};
const seat = (agent_id: string, owner: string, name: string) => ({
  agent_id,
  owner,
  name,
});

test("@todos, @sala and @room call the room, never a person whose @handle is one of them", () => {
  const tags = agentTags([], people.handles);
  for (const tag of ["todos", "sala", "room"])
    expect(resolveTag(tag, people, tags)).toEqual({ room: true });
  const refs = resolveRefs("@todos olhem", { ...people, agents: [] }, ANA);
  expect(refs.room).toBe(true);
  expect(refs.people).toEqual([]);
  // linkText leaves it as text: it never becomes a link to the person named todos.
  const ctx = { ...people, uids, agents: [] };
  expect(linkText("@todos olhem", ctx)).toBe("@todos olhem");
  expect(linkText("@ana olha", ctx)).toContain("/u/" + uids[ANA]);
});

test("mention mail: @todos in an agent's line (no room call) reaches no one, not the person whose @handle is todos", () => {
  expect(
    mentioned(
      "@todos olhem",
      people.members,
      people.names,
      ANA,
      false,
      people.handles,
    ),
  ).toEqual([]);
  expect(
    mentioned(
      "@dex olha",
      people.members,
      people.names,
      ANA,
      false,
      people.handles,
    ),
  ).toEqual([DEX]);
});

test("a person's exact @handle wins over a bot with the same name (old data); a bot's own @handle names it", () => {
  const agents = [
    seat("a_dex", BOT, "dex"),
    seat("a_ci", channelBotEmail("fedcba9876543210"), "ci-bot"),
  ];
  const ctx = { ...people, uids, agents };
  const refs = resolveRefs("@dex e @ci-bot", ctx, ANA);
  expect(refs.people.map((p) => p.email)).toEqual([DEX]);
  expect(refs.agents.map((a) => [a.agent_id, a.addresses])).toEqual([
    ["a_ci", false],
  ]);
  const stored = linkText("@dex e @ci-bot", ctx);
  expect(mentionLinks(stored).map((l) => [l.kind, l.id])).toEqual([
    ["person", uids[DEX]],
    ["agent", "a_ci"],
  ]);
});

test("an agent's full form wins over a person's looser tiers; a bot's @handle does not (it would take their @)", () => {
  // The person dex@x has the @handle dex-silva. A bot named "dex" is checked against handles only (src/handles.ts), so
  // `@dex` stays the person's by their email: the bot must not get the lines meant for them.
  const loose = {
    ...people,
    members: [...people.members, "ana-claude@y"],
    handles: {
      ...people.handles,
      [DEX]: "dex-silva",
      "ana-claude@y": "ac",
    },
  };
  const agents = [seat("a_dex", BOT, "dex"), seat("a_ana", ANA, "claude")];
  const dex = resolveRefs("@dex", { ...loose, agents }, ANA);
  expect(dex.people.map((p) => p.email)).toEqual([DEX]);
  expect(dex.agents).toEqual([]);
  expect(
    mentionLinks(
      linkText("@dex", {
        ...loose,
        uids: { ...uids, "ana-claude@y": "f".repeat(26) },
        agents,
      }),
    ).map((l) => [l.kind, l.id]),
  ).toEqual([["person", uids[DEX]]]);
  // The first name too: silva@x is "Dex Silva", with the @handle ds.
  const first = {
    members: [ANA, "silva@x"],
    names: { [ANA]: "Ana", "silva@x": "Dex Silva" },
    handles: { [ANA]: "ana", "silva@x": "ds" },
  };
  expect(resolveTag("dex", first, agentTags(agents, first.handles))).toEqual({
    person: "silva@x",
  });
  // With no member it matches, the bot's @handle names it.
  expect(
    resolveRefs("@dex", { ...people, members: [ANA], agents }, ANA).agents.map(
      (a) => a.agent_id,
    ),
  ).toEqual(["a_dex"]);
  // An agent's full form still wins over the email tier.
  expect(
    resolveRefs("@ana-claude", { ...loose, agents }, DEX).agents.map(
      (a) => a.agent_id,
    ),
  ).toEqual(["a_ana"]);
  // A bot's tag is never its synthetic full form's short name for anyone else: `@claude` names no agent.
  expect(resolveRefs("@claude", { ...loose, agents }, DEX).agents).toEqual([]);
});

// ---- D1 ----

function d1(sqlite: Database) {
  const prep = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind(...values: unknown[]) {
        args = values;
        return st;
      },
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => st.runNow(),
      runNow: () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  return {
    prepare: prep,
    batch: async (sts: { runNow(): unknown }[]) =>
      sqlite.transaction(() => sts.map((s) => s.runNow()))(),
  } as unknown as D1Database;
}
const ROOM = "roomaaaaaaaa";
function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT UNIQUE, created_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT)`,
    ...ROOM_AGENTS_SCHEMA,
    HANDLES_TABLE,
    HANDLES_OWNER_INDEX,
  ])
    sqlite.run(q);
  const user = (
    email: string,
    name: string | null,
    handle: string | null = null,
    at = 0,
  ) =>
    sqlite.run(
      `INSERT INTO users (email, name, handle, created_at) VALUES (?, ?, ?, ?)`,
      [email, name, handle, at],
    );
  const seatIn = (
    book: string,
    email: string,
    name: string,
    kind: string | null = "claude",
  ) =>
    sqlite.run(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [
        crypto.randomUUID(),
        email,
        book,
        `a_${crypto.randomUUID()}`,
        name,
        kind,
      ],
    );
  const keys = () =>
    sqlite.query(`SELECT key, kind, owner FROM handles ORDER BY key`).all();
  return { sqlite, db: d1(sqlite), user, seatIn, keys };
}

test("ensureHandle skips a bot's key, a reserved word and an agent's full form in the person's rooms", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO handles VALUES ('dex', 'dex', 'bot', ?, NULL, 0)`, [
    BOT,
  ]);
  w.user("d@x", "Dex", null);
  expect(await ensureHandle(w.db, "d@x", "Dex", null)).toBe("dex-2");
  w.user("t@x", "Todos", null);
  expect(await ensureHandle(w.db, "t@x", "Todos", null)).toBe("todos-2");
  // Check 3, which ensureHandle did not run before: ana's agent claude reads @ana-claude in the room.
  w.user(ANA, "Ana", "ana");
  w.user("ac@x", "Ana Claude", null);
  w.sqlite.run(`INSERT INTO members VALUES (?, ?), (?, ?)`, [
    ROOM,
    ANA,
    ROOM,
    "ac@x",
  ]);
  w.seatIn(ROOM, ANA, "claude");
  expect(await ensureHandle(w.db, "ac@x", "Ana Claude", null)).toBe(
    "ana-claude-2",
  );
  // Each one is in the namespace, with users.handle.
  expect(w.keys()).toEqual([
    { key: "ana-claude-2", kind: "person", owner: "ac@x" },
    { key: "dex", kind: "bot", owner: BOT },
    { key: "dex-2", kind: "person", owner: "d@x" },
    { key: "todos-2", kind: "person", owner: "t@x" },
  ]);
  expect(
    w.sqlite.query(`SELECT handle FROM users WHERE email = 'd@x'`).get(),
  ).toEqual({ handle: "dex-2" });
});

test("setHandle: one key for `.`, `_` and `-`, a bot's @handle, a reserved word; each 409 says only the kind", async () => {
  const w = world();
  w.user(ANA, "Ana", "ana");
  w.user(DEX, "Dex", "dex.silva");
  w.sqlite.run(
    `INSERT INTO handles VALUES ('dex-silva', 'dex.silva', 'person', ?, NULL, 0)`,
    [DEX],
  );
  w.sqlite.run(`INSERT INTO handles VALUES ('ci', 'ci', 'bot', ?, NULL, 0)`, [
    BOT,
  ]);
  expect(await setHandle(w.db, ANA, "Dex_Silva")).toEqual({
    error: "taken",
    taken_by: "person",
    handle: "dex_silva",
  });
  expect(await setHandle(w.db, ANA, "ci")).toEqual({
    error: "taken",
    taken_by: "bot",
    handle: "ci",
  });
  expect(await setHandle(w.db, ANA, "todos")).toEqual({
    error: "taken",
    taken_by: "reserved",
    handle: "todos",
  });
  expect(await setHandle(w.db, ANA, "ｃｉ２")).toEqual({ handle: "ci2" });
  // Your own key in another spelling is yours.
  expect(await setHandle(w.db, DEX, "dex_silva")).toEqual({
    handle: "dex_silva",
  });
});

test("a person's handle with no row (the backfill's loser on a shared key, an old isolate's write) still counts as taken", async () => {
  const w = world();
  w.user(ANA, "Ana", "ana");
  w.user("old@x", null, "dex.silva", 1);
  w.user(DEX, "Dex", "dex-silva", 2);
  w.sqlite.run(
    `INSERT INTO handles VALUES ('dex-silva', 'dex.silva', 'person', 'old@x', NULL, 0)`,
  );
  // The older account moves on and its hold ends: dex@x still has the key in users.handle.
  expect(await setHandle(w.db, "old@x", "dex-old")).toEqual({
    handle: "dex-old",
  });
  w.sqlite.run(`DELETE FROM handles WHERE kind = 'hold'`);
  expect(await setHandle(w.db, ANA, "dex_silva")).toEqual({
    error: "taken",
    taken_by: "person",
    handle: "dex_silva",
  });
  expect(await handleHolder(w.db, "dex-silva", BOT)).toBe("person");
  // Their own key is still free for them.
  expect(await handleHolder(w.db, "dex-silva", DEX)).toBeNull();
});

test("a changed handle is held for its person for NAME_KEEP: no one else takes it, they can take it back", async () => {
  const w = world();
  w.user(ANA, "Ana", null);
  w.user(DEX, "Dex", null);
  expect(await setHandle(w.db, ANA, "ana")).toEqual({ handle: "ana" });
  expect(await setHandle(w.db, ANA, "ana2")).toEqual({ handle: "ana2" });
  expect(await setHandle(w.db, DEX, "ana")).toEqual({
    error: "taken",
    taken_by: "person",
    handle: "ana",
  });
  expect(await setHandle(w.db, ANA, "ana")).toEqual({ handle: "ana" });
  expect(await setHandle(w.db, ANA, "ana3")).toEqual({ handle: "ana3" });
  const now = spyOn(Date, "now").mockReturnValue(Date.now() + NAME_KEEP + 1000);
  try {
    expect(await setHandle(w.db, DEX, "ana")).toEqual({ handle: "ana" });
  } finally {
    now.mockRestore();
  }
});

test("backfill: people first, the older account keeps a shared key; a bot whose key a person has gets no row", () => {
  const w = world();
  w.user("old@x", null, "dex.silva", 1);
  w.user("new@x", null, "dex-silva", 2);
  w.user("p@x", null, "slack", 3);
  const BOT2 = channelBotEmail("fedcba9876543210");
  w.seatIn("r1", BOT, "slack", "channel");
  w.seatIn("r1", BOT2, "ci", "channel");
  w.seatIn("r2", BOT2, "ci", "channel");
  w.seatIn("r3", BOT2, "deploy", "channel");
  for (const q of HANDLES_BACKFILL) w.sqlite.run(q);
  // Idempotent: a second run changes nothing.
  for (const q of HANDLES_BACKFILL) w.sqlite.run(q);
  expect(w.keys()).toEqual([
    { key: "ci", kind: "bot", owner: BOT2 }, // the name it has in most rooms
    { key: "dex-silva", kind: "person", owner: "old@x" },
    { key: "slack", kind: "person", owner: "p@x" },
  ]);
});

// ---- bots ----

test("person × bot: the person keeps @dex and the bot is @dex-bot; a person with no handle yet counts by their email", async () => {
  const f = fixture();
  f.d1
    .query(
      `INSERT INTO users (email, handle, name) VALUES ('dex@example.test', 'dex', 'Dex')`,
    )
    .run();
  f.d1
    .query(
      `INSERT INTO handles VALUES ('dex', 'dex', 'person', 'dex@example.test', NULL, 0)`,
    )
    .run();
  const bot = await install(f, "Dex");
  expect([bot.name, bot.asked]).toEqual(["dex-bot", "dex"]);
  // No handle yet: their email's local part is theirs.
  f.d1
    .query(
      `INSERT INTO users (email, handle, name) VALUES ('lia@example.test', NULL, NULL)`,
    )
    .run();
  const lia = await install(f, "Lia");
  expect([lia.name, lia.asked]).toEqual(["lia-bot", "lia"]);
});

test("a bot named like a room member's email (their @handle is another) takes `-bot`: the member keeps that @", async () => {
  const f = fixture();
  f.d1
    .query(
      `INSERT INTO users (email, handle, name) VALUES ('kai@example.test', 'kai-silva', 'Kai Silva')`,
    )
    .run();
  f.d1
    .query(
      `INSERT INTO handles VALUES ('kai-silva', 'kai-silva', 'person', 'kai@example.test', NULL, 0)`,
    )
    .run();
  f.d1
    .query(`INSERT INTO members (book_id, email) VALUES (?, ?)`)
    .run(room, "kai@example.test");
  const bot = await install(f, "Kai");
  expect([bot.name, bot.asked]).toEqual(["kai-bot", "kai"]);
});

test("bot × bot: the first keeps the name, the second gets 409 with a free `-bot` name", async () => {
  const f = fixture();
  await install(f, "Slack");
  expect(
    await f.ops.install(room, {
      name: "Slack",
      url: "https://hooks.example.com/b",
    }),
  ).toEqual({
    error: "handle_taken",
    status: 409,
    taken_by: "bot",
    handle: "slack",
    suggestion: "slack-bot",
  });
  expect((await install(f, "slack-bot")).name).toBe("slack-bot");
});

test("a bot is never named like an agent's full form in its room", async () => {
  const f = fixture();
  f.d1
    .query(`INSERT INTO members (book_id, email) VALUES (?, ?)`)
    .run(room, person);
  f.d1.query(`UPDATE users SET handle = 'maria' WHERE email = ?`).run(person);
  f.d1
    .query(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('ra1', ?, ?, 'a_m', 'claude', 'claude', 1)`,
    )
    .run(person, room);
  expect(
    await f.ops.install(room, {
      name: "Maria Claude",
      url: "https://hooks.example.com/",
    }),
  ).toMatchObject({
    status: 409,
    taken_by: "agent",
    handle: "maria-claude",
  });
});

test("a bot's @handle is one for every room: another room keeps it whatever name is typed, the last uninstall frees it", async () => {
  const f = fixture();
  const b = await install(f, "Slack");
  f.d1
    .query(`INSERT INTO members (book_id, email) VALUES (?, ?)`)
    .run(room, person);
  f.d1
    .query(`INSERT INTO members (book_id, email) VALUES (?, ?)`)
    .run(other, person);
  f.d1
    .query(`INSERT INTO books (id, title) VALUES (?, 'A'), (?, 'B')`)
    .run(room, other);
  const again = await f.ops.install(other, {
    name: "Outro nome",
    bot_id: b.id,
    from_room: room,
  });
  if ("error" in again) throw Error(again.error);
  expect(again.name).toBe("slack");
  for (const r of [room, other])
    expect(await f.ops.uninstall(r, b.id)).toEqual({ ok: true });
  expect(
    f.d1.query(`SELECT count(*) AS n FROM handles WHERE kind = 'bot'`).get(),
  ).toEqual({ n: 0 });
  expect((await install(f, "Slack")).name).toBe("slack");
});
