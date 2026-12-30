// "Sala privada" (shared/privateRoom.ts): the rules that run on D1 alone. A mention never brings anyone in, the room
// never opens to a company or an organization, an access request finds nothing, a session with no seat of its own is
// off (no seat inherited from its machine), and the owner's confirmation matches the room's name.
// scripts/private-room-check.ts has the same through the routes and the agents' tools, against `bun run dev`.
//   bun test scripts/private-room.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { confirmsRoomName, isPrivateRoom, privateNotice, PRIVATE_REDACT_TRIGGERS } from "../shared/privateRoom";
import { presenceText } from "../shared/presenceLine";
import { openToMe, requestAccess, type MyOrgs } from "../src/orgRooms";
import { offIn } from "../src/delivery";

// src/mentionInvite.ts reaches the Worker's modules (src/person.ts): the same stub as the other room tests.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
const { mentionInvites } = await import("../src/mentionInvite");
const { privateMail } = await import("../src/mentionmail");

const SCHEMA = [
  `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, org TEXT, org_id TEXT, org_open INTEGER, dm TEXT,
     deleted_at INTEGER, private INTEGER)`,
  `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER,
     PRIMARY KEY (book_id, email))`,
  `CREATE TABLE access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0,
     PRIMARY KEY (book_id, email))`,
  `CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT,
     added_at INTEGER, verified_at INTEGER)`,
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, machine_id TEXT, managed INTEGER,
     started_at INTEGER, conn_id TEXT)`,
  `CREATE TABLE room_agents (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, machine_id TEXT, agent_id TEXT, name TEXT,
     kind TEXT, on_ INTEGER, removed_at INTEGER)`,
];

function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: db.query(sql).run(...(args as never[])).changes } }),
  });
  return { prepare: (sql: string) => statement(sql) } as unknown as D1Database;
}

const ANA = "ana@acme.com",
  BIA = "bia@acme.com",
  CAIO = "caio@acme.com";
const myOrgs: MyOrgs = async () => [{ id: "org1", name: "Acme" }];

/** "priv": a Sala privada of Ana that is also marked open to acme.com and to org1 (a row that should never exist: the
 *  routes refuse it, and the rules must still hold). "open": the same room, not private. */
function seeded() {
  const raw = new Database(":memory:");
  for (const q of SCHEMA) raw.run(q);
  raw.run(`INSERT INTO books (id, title, owner, org, org_id, org_open, private) VALUES
    ('priv', 'RH · Salários', ?1, 'acme.com', 'org1', 1, 1), ('open', 'Produto', ?1, 'acme.com', 'org1', 1, NULL)`, [ANA]);
  raw.run(`INSERT INTO members VALUES ('priv', ?1), ('open', ?1)`, [ANA]);
  raw.run(`INSERT INTO users (email, name, handle) VALUES (?1, 'Ana', 'ana'), (?2, 'Bia', 'bia'), (?3, 'Caio', 'caio')`, [ANA, BIA, CAIO]);
  return { raw, db: d1(raw) };
}

describe("Sala privada", () => {
  test("isPrivateRoom reads the flag", async () => {
    const { db } = seeded();
    expect(await isPrivateRoom(db, "priv")).toBe(true);
    expect(await isPrivateRoom(db, "open")).toBe(false);
    expect(await isPrivateRoom(db, "nope")).toBe(false);
  });

  test("an @mention of a colleague never joins or invites them", async () => {
    const { raw, db } = seeded();
    const ports = (room: string) => ({
      db,
      join: async (who: string) => void raw.run(`INSERT INTO members VALUES (?, ?)`, [room, who]),
      invite: async (who: string) => void raw.run(`INSERT INTO invites (book_id, email, inviter) VALUES (?, ?, ?)`, [room, who, ANA]),
      track: () => {},
    });
    const ask = (room: string) => ({
      roomId: room,
      author: ANA,
      text: "@Bia olha isso",
      members: [ANA],
      names: { [ANA]: "Ana" },
      handles: { [ANA]: "ana" },
      asked: [BIA],
    });
    expect(await mentionInvites(ports("priv"), ask("priv"))).toEqual({ joined: [], invited: [] });
    expect(raw.query(`SELECT count(*) AS n FROM members WHERE book_id = 'priv'`).get()).toEqual({ n: 1 });
    // The same mention in the ordinary room open to acme.com lets her in: the rule above is the private room's own.
    expect((await mentionInvites(ports("open"), ask("open"))).joined).toEqual([BIA]);
  });

  test("never open to the company's domain or the organization, and an access request finds nothing", async () => {
    const { raw, db } = seeded();
    expect(await openToMe(db, "priv", BIA, myOrgs)).toBe(false);
    expect(await openToMe(db, "open", BIA, myOrgs)).toBe(true);
    let joined = false;
    const out = await requestAccess(
      {
        db,
        isMember: async () => false,
        join: async () => void (joined = true),
        allowAsk: async () => true,
        told: async () => {},
        track: () => {},
      },
      "priv",
      CAIO,
      myOrgs,
    );
    expect(out).toBe("not_found");
    expect(joined).toBe(false);
    expect(raw.query(`SELECT count(*) AS n FROM access_requests`).get()).toEqual({ n: 0 });
  });

  test("a session with no seat of its own is off: the seat of its machine is not inherited", async () => {
    const { raw, db } = seeded();
    raw.run(`INSERT INTO members VALUES ('open', ?1), ('priv', ?1)`, [BIA]);
    // Bia's runner agent is on in both rooms, on machine M. A session opened by hand on M has no seat of its own.
    raw.run(`INSERT INTO agents (id, email, client, machine_id, conn_id) VALUES ('a_run', ?1, 'claude', 'M', 's_run'), ('s_hand', ?1, 'claude', 'M', NULL)`, [BIA]);
    raw.run(`INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_) VALUES
      ('r1', ?1, 'open', 'M', 'a_run', 'claude', 'claude', 1), ('r2', ?1, 'priv', 'M', 'a_run', 'claude', 'claude', 1)`, [BIA]);
    expect(await offIn(db, "s_hand", "open")).toBeNull();
    expect(await offIn(db, "s_hand", "priv")).not.toBeNull();
    // The runner's own agent (its own seat, switched on) reads the private room.
    expect(await offIn(db, "s_run", "priv")).toBeNull();
  });

  test("the owner's confirmation is the room's name: case, accents and spaces aside", () => {
    expect(confirmsRoomName("rh · salarios", "RH · Salários")).toBe(true);
    expect(confirmsRoomName("  RH  ·  Salários ", "RH · Salários")).toBe(true);
    expect(confirmsRoomName("RH", "RH · Salários")).toBe(false);
    expect(confirmsRoomName("", "")).toBe(false);
  });

  test("the join line names who invited", () => {
    const name = (email: string) => email.split("@")[0]!;
    expect(presenceText({ t: "join", email: BIA, by: ANA }, name, false)).toBe("bia entrou na sala a convite de ana.");
    expect(presenceText({ t: "join", email: BIA, by: ANA }, name, true)).toBe("bia joined the room, invited by ana.");
    expect(presenceText({ t: "join", email: BIA }, name, false)).toBe("bia entrou na sala.");
  });

  test("the shared tables keep no text of a private room, whichever code writes them", () => {
    const db = new Database(":memory:");
    for (const q of [
      `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, private INTEGER, last_by TEXT, last_text TEXT, summary TEXT)`,
      `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (book_id, ref, email))`,
      `CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id))`,
      `CREATE TABLE for_you (book_id TEXT, thread TEXT, email TEXT, topic TEXT, last_text TEXT, PRIMARY KEY (book_id, thread, email))`,
      `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, text TEXT, PRIMARY KEY (book_id, msg_id, email))`,
      `CREATE TABLE router_cases (book_id TEXT, msg_id INTEGER, email TEXT, text TEXT, recent TEXT, memory TEXT, PRIMARY KEY (book_id, msg_id, email))`,
      `CREATE TABLE router_feedback (book_id TEXT, msg_id INTEGER, text TEXT, recent TEXT, memory TEXT, note TEXT)`,
      `CREATE TABLE upload_links (token TEXT PRIMARY KEY, book_id TEXT, message TEXT)`,
      `CREATE TABLE agent_issues (id INTEGER PRIMARY KEY, book_id TEXT, what TEXT NOT NULL)`,
      ...PRIVATE_REDACT_TRIGGERS,
    ])
      db.run(q);
    const W = "zebralimao";
    db.run(`INSERT INTO books (id, title, private) VALUES ('p', 'RH', 1), ('o', 'Geral', NULL)`);
    for (const b of ["p", "o"]) {
      db.run(`INSERT INTO waits VALUES (?, 'm1', 'a', 'main', 'sala principal', 'bia', ?, 1)`, [b, W]);
      db.run(`INSERT OR REPLACE INTO waits VALUES (?, 'm2', 'a', 'main', 't', 'bia', ?, 1)`, [b, W]);
      db.run(`INSERT INTO waits VALUES (?, 'e1', 'a', 'e1', 't', '', 'doing|1/3', 1)`, [b]);
      db.run(`INSERT OR IGNORE INTO digest_items VALUES ('a', ?, 1, 'main', 'Bia', ?, 1)`, [b, W]);
      db.run(`INSERT INTO for_you VALUES (?, 'e1', 'a', 'Folha', ?)`, [b, W]);
      db.run(`INSERT INTO router_log VALUES (?, 1, 'a', ?) ON CONFLICT DO NOTHING`, [b, W]);
      db.run(`INSERT INTO router_cases VALUES (?, 1, 'a', ?, ?, ?)`, [b, W, W, W]);
      db.run(`INSERT INTO router_feedback VALUES (?, 1, ?, ?, ?, 'nota')`, [b, W, W, W]);
      db.run(`INSERT INTO upload_links VALUES (?, ?, ?)`, [`t${b}`, b, W]);
      db.run(`INSERT INTO agent_issues (book_id, what) VALUES (?, ?)`, [b, W]);
      db.run(`UPDATE books SET last_by = 'bia', last_text = ?, summary = ? WHERE id = ?`, [W, W, b]);
      // An upsert's update path, as Book.forYouHead and the waits do.
      db.run(`INSERT INTO for_you VALUES (?, 'e1', 'a', 'Folha', ?) ON CONFLICT DO UPDATE SET last_text = excluded.last_text`, [b, `${W} 2`]);
    }
    const rows = (table: string, book: string) =>
      JSON.stringify(db.query(`SELECT * FROM ${table} WHERE ${table === "books" ? "id" : "book_id"} = ?`).all(book));
    for (const t of ["books", "waits", "digest_items", "for_you", "router_log", "router_cases", "router_feedback", "upload_links", "agent_issues"]) {
      expect(rows(t, "p")).not.toContain(W);
      expect(rows(t, "o")).toContain(W);
    }
    // What stays: the references, the titles, a thread wait's marker, the person who wrote last.
    expect(db.query(`SELECT text FROM waits WHERE book_id = 'p' AND ref = 'e1'`).get()).toEqual({ text: "doing|1/3" });
    expect(db.query(`SELECT topic FROM for_you WHERE book_id = 'p'`).get()).toEqual({ topic: "Folha" });
    expect(db.query(`SELECT last_by, last_text FROM books WHERE id = 'p'`).get()).toEqual({ last_by: "bia", last_text: null });
  });

  test("a private room's push and email say only one line", () => {
    expect(privateNotice(false)).toBe("Nova mensagem em uma sala privada");
    expect(privateNotice(true)).toBe("New message in a private room");
    const m = privateMail(false, "https://chat.decocms.com/b/abc", "https://chat.decocms.com/mail/off");
    expect(m.subject).toBe("Nova mensagem em uma sala privada");
    expect(m.text).toContain("https://chat.decocms.com/b/abc");
    expect(m.html).toContain("Nova mensagem em uma sala privada");
  });
});
