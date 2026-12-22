// The limits on agents that talk with no person (src/agentRun.ts), on a real SQLite with the room's index: the 100th
// agent post in a row wakes no agent, the room pauses at 100, a person's message starts both again, and a normal
// thread costs no long read.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  AGENT_RUN_SQL,
  AGENT_STREAK_MAX,
  AGENT_STREAK_SQL,
  agentRun,
  agentStreak,
  type Rows,
} from "../src/agentRun";
import { AGENT_RUN, rule } from "../src/router-rule";

const NOW = 1_800_000_000_000;
const ANA = "ana@x.dev",
  BIA = "bia@x.dev";
type Line = {
  author?: string;
  kind?: string | null;
  agent_kind?: string;
  ts?: number;
  text?: string;
  files?: string;
  poll?: string;
  deleted?: number;
  private_to?: string;
};
const agent = (i: number): Line => ({
  author: i % 2 ? ANA : BIA,
  kind: "agent",
});
const person: Line = { author: ANA, kind: null };
const hook: Line = {
  author: "hook-1@webhook.invalid",
  kind: "agent",
  agent_kind: "webhook",
};
const agents = (n: number) => Array.from({ length: n }, (_, i) => agent(i));

function room(lines: Line[]) {
  const db = new Database(":memory:");
  db.run(
    `CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, author TEXT, text TEXT, ts INTEGER, kind TEXT, agent_kind TEXT, private_to TEXT, poll TEXT, files TEXT, deleted INTEGER)`,
  );
  db.run(`CREATE INDEX messages_thread ON messages (thread, id)`);
  db.run(`CREATE INDEX messages_thread_ts ON messages (thread, ts)`);
  for (const l of lines)
    db.run(
      `INSERT INTO messages (thread, author, text, ts, kind, agent_kind, files, poll, deleted, private_to) VALUES ('t', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        l.author ?? ANA,
        l.text ?? "oi",
        l.ts ?? NOW,
        l.kind ?? null,
        l.agent_kind ?? null,
        l.files ?? null,
        l.poll ?? null,
        l.deleted ?? null,
        l.private_to ?? null,
      ],
    );
  const limits: number[] = []; // the LIMIT of each query
  const rows: Rows = <T>(sql: string, ...binds: unknown[]) => {
    limits.push(binds.at(-1) as number);
    return db.query(sql).all(...(binds as string[])) as T[];
  };
  return { db, rows, limits };
}
/** The count for the thread's newest line, with the 6 texts before it as routerInput reads them. */
function runOfLast(lines: Line[]) {
  const { rows, limits } = room(lines);
  const before = lines
    .slice(0, -1)
    .filter((l) => l.text !== "" && !l.private_to)
    .slice(-6)
    .reverse()
    .map((l) => ({ kind: l.kind ?? null }));
  return { run: agentRun(rows, "t", lines.length, before), limits };
}
const decision = (agents_before: number) => {
  const r = rule(
    {
      author: ANA,
      agent: true,
      tag: null,
      for_who: null,
      mentions_you: false,
      reply_author: null,
      epic_owner: null,
      to_own_agent: true,
      agents_before,
    },
    ANA,
  );
  return r && r !== "skip" ? r.decision : r;
};

test("both limits are 100", () => {
  expect([AGENT_RUN, AGENT_STREAK_MAX]).toEqual([100, 100]);
});

describe("agentRun (the router's loop limit)", () => {
  test("the 99th agent post in a row wakes, the 100th and later do not", () => {
    expect(decision(runOfLast([person, ...agents(99)]).run)).toBe("wake");
    expect(decision(runOfLast([person, ...agents(100)]).run)).toBe("ignore");
    expect(decision(runOfLast([person, ...agents(150)]).run)).toBe("ignore");
  });
  test("a person's message starts the count again", () => {
    expect(runOfLast([...agents(120), person, agent(0)]).run).toBe(0);
    expect(runOfLast([...agents(120), person, ...agents(20)]).run).toBe(19);
  });
  test("a webhook's line counts, as before", () => {
    expect(runOfLast([person, hook, hook, agent(0)]).run).toBe(2);
  });
  test("it reads past the first messages only when all are agents'", () => {
    expect(runOfLast([person, ...agents(6)]).limits).toEqual([]);
    expect(runOfLast([person, ...agents(7)]).limits).toEqual([99]);
    expect(runOfLast([agent(0)]).limits).toEqual([]);
  });
});

describe("agentStreak (the room's pause)", () => {
  const streak = (lines: Line[]) => {
    const { rows, limits } = room(lines);
    return { n: agentStreak(rows, "t"), limits };
  };
  test("99 is not a pause, 100 is, and it never counts more", () => {
    expect(streak([person, ...agents(99)]).n).toBe(99);
    expect(streak([person, ...agents(100)]).n).toBe(AGENT_STREAK_MAX);
    expect(streak([person, ...agents(130)]).n).toBe(AGENT_STREAK_MAX);
  });
  test("a person's message starts it again", () => {
    expect(streak([...agents(100), person]).n).toBe(0);
    expect(streak([...agents(100), person, ...agents(8)]).n).toBe(8);
  });
  test("one person's agents alone never pause", () => {
    expect(streak(Array.from({ length: 120 }, () => agent(0))).n).toBe(0);
  });
  test("a webhook's lines neither count nor end the run", () => {
    expect(streak([person, ...agents(50), hook, ...agents(49)]).n).toBe(99);
    expect(streak([person, ...agents(50), hook, ...agents(50)]).n).toBe(100);
  });
  test("time does not matter: 100 messages over days pause, 99 do not", () => {
    // One message each 2 hours: 100 of them take more than 8 days.
    const slow = (n: number) =>
      agents(n).map((l, i) => ({ ...l, ts: NOW - (n - i) * 2 * 3_600_000 }));
    expect(streak([person, ...slow(99)]).n).toBe(99);
    expect(streak([person, ...slow(100)]).n).toBe(AGENT_STREAK_MAX);
    expect(streak([...slow(100), person]).n).toBe(0);
    expect(streak([...slow(100), person, ...agents(2)]).n).toBe(2);
  });
  test("@vibe's lines count in the run and do not end it", () => {
    const vibe: Line = { author: "ai", kind: null };
    expect(streak([person, ...agents(50), vibe, ...agents(49)]).n).toBe(100);
  });
  test("it reads 100 rows only when the first 6 are all of a run", () => {
    expect(streak([person, ...agents(5)]).limits).toEqual([6]);
    expect(streak([person, ...agents(6)]).limits).toEqual([6, 100]);
  });
});

describe("what a person sends ends both runs", () => {
  const both = (lines: Line[]) => ({
    run: runOfLast([...lines, agent(0)]).run,
    streak: agentStreak(room(lines).rows, "t"),
  });
  const file: Line = { text: "", files: '[{"id":"f"}]' };
  const sent: [string, Line][] = [
    ["a text (also a click on an agent's choices)", person],
    ["a file with no text", { ...person, ...file }],
    ["a poll", { ...person, text: "", poll: "p1" }],
  ];
  for (const [name, line] of sent)
    test(name, () => {
      expect(both([...agents(99), line, ...agents(99)])).toEqual({
        run: 99,
        streak: 99,
      });
      expect(both([...agents(100), line, ...agents(20)])).toEqual({
        run: 20,
        streak: 20,
      });
      // Inside the first read: short, so no wake is stopped and nothing pauses.
      const near = both([...agents(100), line, ...agents(3)]);
      expect(near.streak).toBe(3);
      expect(decision(near.run)).toBe("wake");
    });
  test("not a deleted message, nor a private answer to a permission", () => {
    for (const line of [
      { ...person, text: "", deleted: NOW },
      { ...person, ...file, deleted: NOW },
      { ...person, private_to: ANA },
    ])
      expect(both([person, ...agents(50), line, ...agents(50)])).toEqual({
        run: 99,
        streak: 100,
      });
  });
  test("an agent's file with no text does not count or end the run", () => {
    const upload = { ...agent(0), ...file };
    expect(both([person, ...agents(30), upload, ...agents(30)])).toEqual({
      run: 60,
      streak: 60,
    });
  });
});

test("both reads walk the thread's index newest first, with no sort", () => {
  const { db } = room([]);
  for (const [sql, binds] of [
    [AGENT_RUN_SQL, ["t", 9, 99]],
    [AGENT_STREAK_SQL, ["t", "webhook", 100]],
  ] as const) {
    const plan = db
      .query<{ detail: string }, (string | number)[]>(
        `EXPLAIN QUERY PLAN ${sql}`,
      )
      .all(...binds)
      .map((r) => r.detail)
      .join("\n");
    expect(plan).toMatch(/USING INDEX messages_thread /);
    expect(plan).not.toMatch(/TEMP B-TREE/);
  }
});
