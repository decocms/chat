// D1's heaviest reads after the 2026-12-21 incident (D1 overloaded): an agent session's "was my agent removed?" check
// (src/agentEntity.ts REMOVED_IN_SQL) and the people of your company by email domain (src/orgDomains.ts USER_DOMAIN).
// Each read its candidates by an index that matched far more rows than it returned.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ENTITY_ALTERS, AGENTS_CONN_INDEX, AGENTS_NONCE_INDEX, REMOVED_IN_SQL } from "../src/agentEntity";
import { AGENTS_KILLING_INDEX, KILL_SQL, SET_AGENTS_MACHINE_SQL } from "../src/desiredState";
import { USER_DOMAIN, USERS_DOMAIN_INDEX } from "../src/orgDomains";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";

// The columns that the reads use, as src/index.ts makes them. No ANALYZE: like D1, the planner has no statistics.
const AGENTS = [
  `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT)`,
  `CREATE INDEX agents_email ON agents (email)`,
  ...AGENT_ENTITY_ALTERS,
  AGENTS_CONN_INDEX,
  AGENTS_NONCE_INDEX,
  AGENTS_KILLING_INDEX,
  ...ROOM_AGENTS_SCHEMA,
];

const plan = (db: Database, sql: string, ...binds: (string | null)[]) =>
  db
    .query<{ detail: string }, (string | null)[]>(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...binds)
    .map((r) => r.detail)
    .join("\n");

/** a@x.com has 2,000 old sessions (production: up to ~4.4k for one person), each with an agent in room R that was
 *  removed. Session "c1" ran agent "e1" in R, removed; session "c2" runs agent "e2" in R, live; token nonce "n3" is
 *  agent "e3"'s, removed, whose session is gone. */
function agents() {
  const db = new Database(":memory:");
  for (const q of AGENTS) db.run(q);
  const agent = db.prepare(
    `INSERT INTO agents (id, email, client, book_id, state, conn_id, nonce, name) VALUES (?, 'a@x.com', 'claude-code', 'R', ?, ?, ?, ?)`,
  );
  const seat = db.prepare(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, removed_at) VALUES (?, 'a@x.com', 'R', ?, ?, ?)`,
  );
  for (let i = 0; i < 2000; i++) {
    agent.run(`old${i}`, "removed", `s${i}`, null, null);
    seat.run(`ra_old${i}`, `old${i}`, `old${i}`, 1);
  }
  agent.run("e1", "removed", "c1", null, "first");
  seat.run("ra1", "e1", "ana", 1);
  agent.run("e2", "live", "c2", null, "second");
  seat.run("ra2", "e2", "bia", null);
  agent.run("e3", "removed", null, "n3", "third");
  seat.run("ra3", "e3", "caio", 1);
  return db;
}

const removedIn = (db: Database, email: string, conn: string, nonce: string | null) =>
  db.query<{ name: string | null }, (string | null)[]>(REMOVED_IN_SQL).get(email, "R", conn, nonce)?.name ?? null;

describe("REMOVED_IN_SQL (an agent session's room check)", () => {
  test("reads the session's agents by its connection and token, not every session of the person", () => {
    const p = plan(agents(), REMOVED_IN_SQL, "a@x.com", "R", "c1", "n3");
    expect(p).toContain("SEARCH e USING INDEX sqlite_autoindex_agents_1 (id=?)");
    expect(p).toContain("USING INDEX agents_conn (conn_id=?)");
    expect(p).toContain("USING INDEX agents_nonce (nonce=?)");
    // The live-seat check goes from the connection's agents to their seat, not through the room's seats.
    expect(p).toContain("SEARCH y USING INDEX agents_conn (conn_id=?)");
    expect(p).toContain("SEARCH x USING INDEX room_agents_agent_one (agent_id=?)");
    expect(p).not.toContain("agents_email");
    expect(p).not.toContain("room_agents_book");
    expect(p).not.toMatch(/\bSCAN (e|c|n|x|y)\b/);
  });

  test("finds the removed agent by its connection or by its token, with its seat's name", () => {
    const db = agents();
    expect(removedIn(db, "a@x.com", "c1", null)).toBe("ana");
    expect(removedIn(db, "a@x.com", "nobody", "n3")).toBe("caio");
    expect(removedIn(db, "a@x.com", "nobody", null)).toBeNull();
    // Another person's session, and a token of nobody.
    expect(removedIn(db, "b@x.com", "c1", null)).toBeNull();
    expect(removedIn(db, "a@x.com", "nobody", "n9")).toBeNull();
  });

  test("a connection that runs a live agent in the room is not stopped", () => {
    const db = agents();
    db.run(`UPDATE agents SET conn_id = 'c1' WHERE id = 'e2'`);
    expect(removedIn(db, "a@x.com", "c1", null)).toBeNull();
    // The live agent's seat removed too: the removed one shows again.
    db.run(`UPDATE room_agents SET removed_at = 1 WHERE id = 'ra2'`);
    expect(removedIn(db, "a@x.com", "c1", null)).toBe("ana");
  });

  test("with no token, the token part reads nothing even without its index", () => {
    const db = agents();
    db.run(`DROP INDEX agents_nonce`);
    const p = plan(db, REMOVED_IN_SQL, "a@x.com", "R", "c1", null);
    expect(p).not.toContain("agents_email");
    expect(removedIn(db, "a@x.com", "c1", null)).toBe("ana");
  });
});

describe("USER_DOMAIN (a company's people by email domain)", () => {
  /** 300 people: 40 at x.com, 20 at y.com (x.com's alias), the rest at free providers. */
  function users() {
    const db = new Database(":memory:");
    db.run(`CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, avatar INTEGER, handle TEXT)`);
    db.run(USERS_DOMAIN_INDEX);
    for (let i = 0; i < 300; i++) {
      const domain = i < 40 ? "x.com" : i < 60 ? "y.com" : i % 2 ? "gmail.com" : "sub.x.com";
      db.run(`INSERT INTO users (email, name) VALUES (?, ?)`, [`p${i}@${domain}`, `P ${i}`]);
    }
    // A capital letter: LIKE matched it, and so does USER_DOMAIN.
    db.run(`INSERT INTO users (email) VALUES ('Boss@X.COM')`);
    return db;
  }
  const byDomain = `SELECT u.email FROM users u, json_each(?2) d WHERE ${USER_DOMAIN("u.email")} = d.value AND u.email != ?1 ORDER BY u.email`;
  const byLike = `SELECT u.email FROM users u, json_each(?2) d WHERE u.email LIKE '%@' || d.value AND u.email != ?1 ORDER BY u.email`;

  test("reads the people of each domain by index, not every user per domain", () => {
    const p = plan(users(), byDomain, "p0@x.com", '["x.com","y.com"]');
    expect(p).toContain("SEARCH u USING INDEX users_domain (<expr>=?)");
    expect(p).not.toMatch(/\bSCAN u\b/);
  });

  test("gives the same people as LIKE '%@' || domain", () => {
    const db = users();
    for (const domains of ['["x.com","y.com"]', '["x.com"]', '["sub.x.com"]', '["nobody.com"]', "[]"]) {
      const rows = db.query(byDomain).all("p0@x.com", domains);
      expect(rows).toEqual(db.query(byLike).all("p0@x.com", domains));
    }
    expect(db.query(byDomain).all("p0@x.com", '["x.com","y.com"]')).toHaveLength(60);
  });
});

describe("a runner's check-in (kill list and its agents' machine)", () => {
  /** agents() plus, on machine M: "k1" removed (in the kill window), "k2" removed but not managed, "k3" live; and "m1"
   *  already on M. */
  function machine() {
    const db = agents();
    const add = db.prepare(
      `INSERT INTO agents (id, email, machine_id, managed, state, end_reason, ended_at, launch_epoch) VALUES (?, 'a@x.com', ?, ?, ?, ?, ?, ?)`,
    );
    add.run("k1", "M", 1, "removed", "removed", 100, 3);
    add.run("k2", "M", null, "removed", "removed", 100, null);
    add.run("k3", "M", 1, "live", null, null, 1);
    add.run("m1", "M", 1, "live", null, null, null);
    return db;
  }

  test("KILL_SQL reads the machine's removed agents by agents_killing, not every session of the person", () => {
    const p = plan(machine(), KILL_SQL, "a@x.com", "M", "50", "50");
    expect(p).toContain("USING INDEX agents_killing (email=? AND machine_id=?)");
    expect(p).not.toContain("agents_email");
    expect(machine().query(KILL_SQL).all("a@x.com", "M", 50, 50)).toEqual([{ agent_id: "k1", epoch: 3 }]);
  });

  test("SET_AGENTS_MACHINE_SQL reads the agents by id and writes only those not on the machine yet", () => {
    const db = machine();
    const sql = SET_AGENTS_MACHINE_SQL(3);
    const p = plan(db, sql, "M", "a@x.com", "e1", "m1", "zz");
    expect(p).toContain("USING INDEX sqlite_autoindex_agents_1 (id=?)");
    expect(p).not.toContain("agents_email");
    expect(db.query(sql).run("M", "a@x.com", "e1", "m1", "zz").changes).toBe(1);
    expect(db.query(`SELECT machine_id FROM agents WHERE id = 'e1'`).get()).toEqual({ machine_id: "M" });
    // Again: nothing changes. Another person's agent is not touched.
    expect(db.query(sql).run("M", "a@x.com", "e1", "m1", "zz").changes).toBe(0);
    expect(db.query(sql).run("N", "b@x.com", "e1", "m1", "zz").changes).toBe(0);
  });
});
