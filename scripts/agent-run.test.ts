// The one rule that stops a loop of agents (src/agentRun.ts), on a real SQLite with the room's indexes. Each message
// carries its own time, so the 10-minute window is tested with no wait.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  AGENT_LOOP_SQL,
  LOOP_MESSAGES,
  LOOP_WINDOW_MS,
  agentLoop,
  type Rows,
} from "../src/agentRun";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const ANA = "ana@x.dev",
  BIA = "bia@x.dev";
type Line = {
  author: string;
  kind: string | null;
  agent_id?: string;
  agent_name?: string;
  agent_kind?: string;
  text?: string;
  files?: string;
  poll?: string;
  deleted?: number;
  private_to?: string;
  /** Time after the line before it; 10 s when not given. */
  after?: number;
};
const claude: Line = {
  author: ANA,
  kind: "agent",
  agent_id: "a_claude",
  agent_name: "claude",
  agent_kind: "claude",
};
const codex: Line = {
  ...claude,
  agent_id: "a_codex",
  agent_name: "codex",
  agent_kind: "codex",
};
const biaClaude: Line = { ...claude, author: BIA, agent_id: "a_bia" };
const person: Line = { author: ANA, kind: null };
const vibe: Line = { author: "ai", kind: null };
const hook: Line = {
  author: "hook-1@webhook.invalid",
  kind: "agent",
  agent_id: "a_hook",
  agent_kind: "webhook",
};
/** n messages, two agents in turn. */
const talk = (n: number, a = claude, b = codex) =>
  Array.from({ length: n }, (_, i) => (i % 2 ? b : a));

function room(lines: Line[]) {
  const db = new Database(":memory:");
  db.run(
    `CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, author TEXT, text TEXT, ts INTEGER, kind TEXT, agent_kind TEXT, agent_id TEXT, agent_name TEXT, private_to TEXT, poll TEXT, files TEXT, deleted INTEGER)`,
  );
  db.run(`CREATE INDEX messages_thread ON messages (thread, id)`);
  db.run(`CREATE INDEX messages_thread_ts ON messages (thread, ts)`);
  let ts = NOW;
  const stored = lines.map((l, i) => {
    ts += l.after ?? 10_000;
    db.run(
      `INSERT INTO messages (thread, author, text, ts, kind, agent_kind, agent_id, agent_name, private_to, poll, files, deleted) VALUES ('t', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        l.author,
        l.text ?? "oi",
        ts,
        l.kind,
        l.agent_kind ?? null,
        l.agent_id ?? null,
        l.agent_name ?? null,
        l.private_to ?? null,
        l.poll ?? null,
        l.files ?? null,
        l.deleted ?? null,
      ],
    );
    return { ...l, id: i + 1, thread: "t", ts };
  });
  const rows: Rows = <T>(sql: string, ...binds: unknown[]) =>
    db.query(sql).all(...(binds as string[])) as T[];
  return { db, rows, stored };
}
/** For each message, in order: is it in a loop? */
const loops = (lines: Line[]) => {
  const { rows, stored } = room(lines);
  return stored.map((m) => agentLoop(rows, m));
};
const last = (lines: Line[]) => loops(lines).at(-1);

test("the limit is 20 messages in 10 minutes", () => {
  expect([LOOP_MESSAGES, LOOP_WINDOW_MS]).toEqual([20, 10 * MIN]);
});

describe("the count", () => {
  test("the 19th message wakes, the 20th and the 21st do not", () => {
    const out = loops([person, ...talk(21)]).slice(1);
    expect(out.slice(0, 19)).toEqual(Array(19).fill(false));
    expect(out.slice(19)).toEqual([true, true]);
  });
  test("two agents of one person, and the agents of two people", () => {
    expect(last(talk(20, claude, codex))).toBe(true);
    expect(last(talk(20, claude, biaClaude))).toBe(true);
  });
  test("one agent alone never counts, also with its uploads", () => {
    expect(loops(talk(200, claude, claude))).not.toContain(true);
    const upload: Line = { author: ANA, kind: "agent" };
    expect(loops(talk(60, claude, upload))).not.toContain(true);
  });
  test("the messages of another thread do not count", () => {
    const { db, rows, stored } = room(talk(20));
    db.run(`UPDATE messages SET thread = 'u' WHERE id = 5`);
    expect(agentLoop(rows, stored[19]!)).toBe(false);
  });
});

describe("the window", () => {
  /** The first message, then 18 more, then the 20th exactly `span` after the first. */
  const spread = (span: number) => {
    const [first, ...rest] = talk(20);
    const middle = rest.slice(0, 18).map((l) => ({ ...l, after: 1000 }));
    return [first!, ...middle, { ...rest[18]!, after: span - 18_000 }];
  };
  test("its edge: 20 in just under 10 minutes, not in 10", () => {
    expect(last(spread(LOOP_WINDOW_MS - 1))).toBe(true);
    expect(last(spread(LOOP_WINDOW_MS))).toBe(false);
  });
  test("a loop that stopped frees itself", () => {
    const out = loops([...talk(25), { ...claude, after: LOOP_WINDOW_MS }]);
    expect(out[24]).toBe(true);
    expect(out[25]).toBe(false);
  });
  test("a stopped message stays stopped when it is read later", () => {
    const { db, rows, stored } = room(talk(20));
    db.run(
      `INSERT INTO messages (thread, author, text, ts, kind) VALUES ('t', ?, 'oi', ?, NULL)`,
      [ANA, stored[19]!.ts + 60 * MIN],
    );
    expect(agentLoop(rows, stored[19]!)).toBe(true);
  });
  test("a long job: 200 messages of two agents in a day never stop", () => {
    const day = talk(200).map((l) => ({ ...l, after: (24 * 60 * MIN) / 200 }));
    expect(loops(day)).not.toContain(true);
  });
});

describe("what is between the messages", () => {
  const between = (line: Line) => last([...talk(15), line, ...talk(15)]);
  const sent: [string, Line][] = [
    ["a text (also a click on an agent's choices)", person],
    ["a file with no text", { ...person, text: "", files: '[{"id":"f"}]' }],
    ["a poll", { ...person, text: "", poll: "p1" }],
    ["speech in a call", { ...person, kind: "transcript" }],
  ];
  for (const [name, line] of sent)
    test(`${name} of a person starts the count again`, () => {
      expect(between(line)).toBe(false);
      expect(last([...talk(15), line, ...talk(20)])).toBe(true);
    });
  test("@vibe's, webhook, private and deleted lines neither count nor reset", () => {
    for (const line of [
      vibe,
      hook,
      { ...person, private_to: ANA },
      { ...person, text: "", deleted: NOW },
    ]) {
      expect(last([...talk(10), line, ...talk(9)])).toBe(false);
      expect(last([...talk(10), line, ...talk(10)])).toBe(true);
    }
  });
  test("a person's, @vibe's or a webhook's own line is never in a loop", () => {
    for (const line of [person, vibe, hook])
      expect(last([...talk(30), line])).toBe(false);
  });
});

test("the read walks the thread's time index, with no sort", () => {
  const plan = room([])
    .db.query<{ detail: string }, (string | number)[]>(
      `EXPLAIN QUERY PLAN ${AGENT_LOOP_SQL}`,
    )
    .all("t", 1, 9)
    .map((r) => r.detail)
    .join("\n");
  expect(plan).toMatch(
    /USING INDEX messages_thread_ts \(thread=\? AND ts>\?\)/,
  );
  expect(plan).not.toMatch(/TEMP B-TREE/);
});
