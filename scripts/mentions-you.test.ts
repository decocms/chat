// mentions_you is read by id from the raw text (shared/refs/resolve.ts mentionsPerson), never from the flat text. An
// older channel bot can have the @handle of a person (src/handles.ts: the backfill left it so until the one-off rename,
// scripts/handles-audit.ts). Flattened, a link to that bot (`[@dex](…/a/<id>)`) read as `@dex`, so the router and the
// agents' read_room told the person's agent that the message mentioned its human.
//   bun test scripts/mentions-you.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { mentionsPerson, type RefCtx } from "../shared/refs";

mock.module("cloudflare:workers", () => ({
  // One module for every file of a `bun test` run: the room tests need its ctx.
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
const { Book } = await import("../src/book");

const DEX = "dex@example.test",
  ANA = "ana@example.test",
  BOT = "bot-0123456789abcdef@channel.invalid",
  ROOM = "aaaaaaaaaaaa",
  ORIGIN = "https://chat.decocms.com";
const toBot = `[@dex](${ORIGIN}/a/a_0b07000000000000000000000000000b)`,
  toDex = `[@dex](${ORIGIN}/u/0de0000000000000000000000d)`;

const ctx: RefCtx = {
  members: [DEX, ANA],
  names: { [DEX]: "Dex", [ANA]: "Ana" },
  handles: { [DEX]: "dex", [ANA]: "ana" },
  uids: {
    "0de0000000000000000000000d": DEX,
    "0a0a00000000000000000000aa": ANA,
  },
  origin: ORIGIN,
  // The bot's seat from before the namespace: its name is the person's @handle.
  agents: [
    { agent_id: "a_0b07000000000000000000000000000b", owner: BOT, name: "dex" },
    {
      agent_id: "a_c1a0000000000000000000000000000c",
      owner: ANA,
      name: "claude",
    },
  ],
};

describe("mentionsPerson", () => {
  test("a link to a channel bot named like a person does not mention the person", () => {
    expect(mentionsPerson(`${toBot} roda o deploy`, ctx, DEX)).toBe(false);
  });
  test("a link to the person mentions them, whatever its label", () => {
    expect(mentionsPerson(`${toDex} pode revisar?`, ctx, DEX)).toBe(true);
    expect(
      mentionsPerson(
        `[@outro](${ORIGIN}/u/0de0000000000000000000000d) pode revisar?`,
        ctx,
        DEX,
      ),
    ).toBe(true);
  });
  test("a plain @dex, typed without the picker, is the person (resolveTag)", () => {
    expect(mentionsPerson("@dex pode revisar?", ctx, DEX)).toBe(true);
    expect(mentionsPerson("@Dex pode revisar?", ctx, DEX)).toBe(true);
  });
  test("an agent's full form is not its human", () => {
    expect(mentionsPerson("@ana-claude revisa", ctx, ANA)).toBe(false);
  });
  test("@room counts only when asked (a person's message)", () => {
    expect(mentionsPerson("@room deploy às 18h", ctx, DEX, true)).toBe(true);
    expect(mentionsPerson("@room deploy às 18h", ctx, DEX)).toBe(false);
  });
  test("a tag in code is no mention", () => {
    expect(mentionsPerson("roda `@dex` no terminal", ctx, DEX)).toBe(false);
  });
});

/** A Book over bun:sqlite, with the room's people and seats as the D1 reads give them. */
function room() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...args: (string | number | null)[]) {
      const reads = args.length || /^\s*(SELECT|PRAGMA)/i.test(query);
      // The schema is many statements in one call: only `run` takes them all.
      const rows = reads ? db.query(query).all(...args) : [];
      if (!reads) db.run(query);
      return { toArray: () => rows, one: () => rows[0] };
    },
  };
  const seats = ctx.agents.map((a) => ({
    id: `seat-${a.agent_id}`,
    email: a.owner,
    agent_id: a.agent_id,
    name: a.name,
    role: null,
    kind: a.owner === BOT ? "channel" : null,
    agent: null,
    on_: 1,
    online: 0,
    resumes: 0,
  }));
  // Only roomSeats (src/roomAgents.ts) reads D1 here: the people come from the methods below.
  const DB = {
    prepare: (q: string) => ({
      bind: () => ({
        all: async () => ({
          results: q.includes("FROM room_agents ra LEFT JOIN agents e")
            ? seats
            : [],
        }),
        first: async () => null,
      }),
    }),
  };
  const book = new Book({ storage: { sql } } as never, { DB } as never);
  Object.assign(book, {
    members: async () => ctx.members,
    names: async () => ctx.names,
    handles: async () => ctx.handles,
    uids: async () =>
      Object.fromEntries(Object.entries(ctx.uids!).map(([u, e]) => [e, u])),
    ownHandles: async () => [],
    ownerTag: async (email: string) => email.split("@")[0],
  });
  return { db, book };
}

test("routerInput: mentions_you by id from the raw text", async () => {
  const { db, book } = room();
  const lines: [string, string | null, string][] = [
    [ANA, null, `${toBot} roda o deploy`],
    [ANA, null, `${toDex} pode revisar o PR?`],
    [ANA, null, "@dex pode revisar o PR?"],
    [ANA, null, "@room deploy às 18h"],
    [ANA, "agent", "@room deploy às 18h"],
    [ANA, "agent", `${toBot} roda o deploy`],
    [DEX, null, "@dex anotado"],
  ];
  lines.forEach(([author, kind, text], i) =>
    db.run(
      `INSERT INTO messages (id, thread, author, kind, text, ts) VALUES (?, 'main', ?, ?, ?, ?)`,
      [i + 1, author, kind, text, i + 1],
    ),
  );
  const { messages } = await book.routerInput(ROOM, 0, DEX);
  expect(messages.map((m) => [m.text, m.mentions_you])).toEqual([
    // Flat, the bot's link reads as the person's @handle: the router still reads the same text.
    ["@dex roda o deploy", false],
    ["@dex pode revisar o PR?", true],
    ["@dex pode revisar o PR?", true],
    ["@room deploy às 18h", true],
    ["@room deploy às 18h", false],
    ["@dex roda o deploy", false],
    ["@dex anotado", false],
  ]);
});

test("agentRead (read_room, inbox): mentions_you by id from the raw text", async () => {
  const { db, book } = room();
  const lines: [string, string | null, string][] = [
    [ANA, null, `${toBot} roda o deploy`],
    [ANA, null, `${toDex} pode revisar o PR?`],
    [ANA, null, "@dex pode revisar o PR?"],
    [ANA, "agent", `${toBot} roda o deploy`],
  ];
  lines.forEach(([author, kind, text], i) =>
    db.run(
      `INSERT INTO messages (id, thread, author, kind, text, ts) VALUES (?, 'main', ?, ?, ?, ?)`,
      [i + 1, author, kind, text, i + 1],
    ),
  );
  const read = (await book.agentRead(ROOM, 0, DEX, { agents: [] })) as {
    messages: { text: string; mentions_you: boolean }[];
  };
  // The text comes wrapped as data (<untrusted_data from=…>), flat: the bot's link reads as `@dex`.
  expect(
    read.messages.map((m) => [
      m.text.includes("@dex roda o deploy"),
      m.mentions_you,
    ]),
  ).toEqual([
    [true, false],
    [false, true],
    [false, true],
    [true, false],
  ]);
});
