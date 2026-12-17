// @mention someone of your company who is not in the room (src/mentionInvite.ts): a room open to the company lets them
// in, so the mention reaches them; a room that is not open invites them; nobody else is ever brought in. D1 is a
// bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import {
  mentionInvites,
  type MentionInvitePorts,
} from "../src/mentionInvite";
import { mentioned } from "../src/mentionmail";

function d1(sqlite: Database) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          args = values;
          return statement;
        },
        async first() {
          return sqlite.query(sql).get(...(args as never[])) ?? null;
        },
        async all() {
          return { results: sqlite.query(sql).all(...(args as never[])) };
        },
        async run() {
          const r = sqlite.query(sql).run(...(args as never[]));
          return { meta: { changes: r.changes } };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
}

const ROOM = "aaaaaaaaaaaa";
const DM = "dm0123456789abcdef0123";

function world(org: string | null = "acme.com.br") {
  const sqlite = new Database(":memory:");
  sqlite.run(ORG_DOMAINS_SCHEMA);
  sqlite.run(
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  );
  sqlite.run(
    `CREATE TABLE books (id TEXT PRIMARY KEY, dm TEXT, org TEXT, archived_at INTEGER, archived_by TEXT)`,
  );
  sqlite.run(
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  );
  sqlite.run(
    `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER, PRIMARY KEY (book_id, email))`,
  );
  for (const [email, name, handle] of [
    ["ana@acme.com.br", "Ana Souza", "ana"],
    ["bruna@acme.com.br", "Bruna Lima", "bruna"],
    ["caio@outra.com", "Caio", "caio"],
    ["dani@gmail.com", "Dani", "dani"],
  ])
    sqlite.run(`INSERT INTO users VALUES (?, ?, ?)`, [email, name, handle]);
  sqlite.run(`INSERT INTO books (id, dm, org) VALUES (?, NULL, ?)`, [
    ROOM,
    org,
  ]);
  sqlite.run(`INSERT INTO books (id, dm, org) VALUES (?, 'x', NULL)`, [DM]);
  sqlite.run(`INSERT INTO members VALUES (?, 'ana@acme.com.br')`, [ROOM]);
  sqlite.run(`INSERT INTO members VALUES (?, 'ana@acme.com.br')`, [DM]);
  const events: string[] = [];
  const ports: MentionInvitePorts = {
    db: d1(sqlite),
    join: async (email) => {
      sqlite.run(`INSERT OR IGNORE INTO members VALUES (?, ?)`, [ROOM, email]);
    },
    invite: async (email) => {
      sqlite.run(
        `INSERT INTO invites (book_id, email, inviter, created_at) VALUES (?, ?, 'ana@acme.com.br', 1)
         ON CONFLICT (book_id, email) DO UPDATE SET declined_at = NULL`,
        [ROOM, email],
      );
    },
    track: (name, email) => {
      events.push(`${name}:${email}`);
    },
  };
  const members = (room = ROOM) =>
    sqlite
      .query(`SELECT email FROM members WHERE book_id = ? ORDER BY email`)
      .all(room)
      .map((r) => (r as { email: string }).email);
  const invited = () =>
    sqlite
      .query(
        `SELECT email FROM invites WHERE book_id = ? AND declined_at IS NULL`,
      )
      .all(ROOM)
      .map((r) => (r as { email: string }).email);
  const send = (
    text: string,
    asked: string[],
    o: { author?: string; room?: string } = {},
  ) =>
    mentionInvites(ports, {
      roomId: o.room ?? ROOM,
      author: o.author ?? "ana@acme.com.br",
      text,
      members: members(o.room ?? ROOM),
      names: { "ana@acme.com.br": "Ana Souza" },
      handles: { "ana@acme.com.br": "ana" },
      asked,
    });
  return { sqlite, events, members, invited, send };
}

test("a room open to the company: the mentioned colleague joins, and the mention reaches them", async () => {
  const w = world();
  const done = await w.send("@bruna pode olhar isso?", ["bruna@acme.com.br"]);
  expect(done).toEqual({ joined: ["bruna@acme.com.br"], invited: [] });
  expect(w.members()).toEqual(["ana@acme.com.br", "bruna@acme.com.br"]);
  expect(w.events).toEqual(["mention_joined:bruna@acme.com.br"]);
  // The message is stored after the join: the room's own mention rule (waits, alerts, emails) now names her.
  expect(
    mentioned(
      "@bruna pode olhar isso?",
      w.members(),
      { "bruna@acme.com.br": "Bruna Lima" },
      "ana@acme.com.br",
      false,
      { "bruna@acme.com.br": "bruna" },
    ),
  ).toEqual(["bruna@acme.com.br"]);
});

test("a room not open to the company: the colleague is invited (waits for their yes), not added", async () => {
  const w = world(null);
  const done = await w.send("@bruna olha", ["bruna@acme.com.br"]);
  expect(done).toEqual({ joined: [], invited: ["bruna@acme.com.br"] });
  expect(w.members()).toEqual(["ana@acme.com.br"]);
  expect(w.invited()).toEqual(["bruna@acme.com.br"]);
  expect(w.events).toEqual(["mention_invited:bruna@acme.com.br"]);
});

test("a room open to another domain is not open to you: invite path", async () => {
  const w = world("outra.com");
  expect(await w.send("@bruna", ["bruna@acme.com.br"])).toEqual({
    joined: [],
    invited: ["bruna@acme.com.br"],
  });
});

test("a person outside the company is never brought in", async () => {
  const w = world();
  expect(await w.send("@caio oi", ["caio@outra.com"])).toEqual({
    joined: [],
    invited: [],
  });
  expect(w.members()).toEqual(["ana@acme.com.br"]);
  expect(w.invited()).toEqual([]);
});

test("a free email provider has no company: nothing, both ways", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO members VALUES (?, 'dani@gmail.com')`, [ROOM]);
  expect(
    await w.send("@bruna", ["bruna@acme.com.br"], { author: "dani@gmail.com" }),
  ).toEqual({ joined: [], invited: [] });
});

test("only a member can bring someone in", async () => {
  const w = world();
  w.sqlite.run(`INSERT INTO users VALUES ('eva@acme.com.br', 'Eva', 'eva')`);
  expect(
    await w.send("@bruna", ["bruna@acme.com.br"], { author: "eva@acme.com.br" }),
  ).toEqual({ joined: [], invited: [] });
});

test("the text must name them, and they need an account", async () => {
  const w = world();
  expect(await w.send("sem menção", ["bruna@acme.com.br"])).toEqual({
    joined: [],
    invited: [],
  });
  expect(await w.send("@fulano", ["fulano@acme.com.br"])).toEqual({
    joined: [],
    invited: [],
  });
  expect(w.members()).toEqual(["ana@acme.com.br"]);
});

test("never in a DM", async () => {
  const w = world();
  expect(
    await w.send("@bruna", ["bruna@acme.com.br"], { room: DM }),
  ).toEqual({ joined: [], invited: [] });
});

test("an invite turned down this week is not sent again", async () => {
  const w = world(null);
  w.sqlite.run(
    `INSERT INTO invites VALUES (?, 'bruna@acme.com.br', 'ana@acme.com.br', 1, ?)`,
    [ROOM, Date.now() - 60_000],
  );
  expect(await w.send("@bruna", ["bruna@acme.com.br"])).toEqual({
    joined: [],
    invited: [],
  });
});
