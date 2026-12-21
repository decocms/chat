// The switch is its person's intent (Pamela, deco.chat thread 7320b629): the server never turns it off when an agent
// falls or its machine sleeps. It writes the status next to it, relaunches a runner's agent after a wait that grows,
// and every client shows one short line for it (shared/agentStatus.ts).
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { AGENT_ENTITY_ALTERS } from "../src/agentEntity";
import { applyRunnerReport, type DesiredDb } from "../src/desiredState";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import {
  machineBack,
  retryAgent,
  settleStep,
  settleSwitches,
  type SettleDb,
  type SettleRow,
} from "../src/switchSettle";
import {
  agentStatus,
  agentStatusSummary,
  RETRY_BACKOFF,
  retryWait,
  screenAsks,
} from "../shared/agentStatus";
import { agentStatusButton, agentStatusText } from "../shared/agentStageText";

describe("agentStatus", () => {
  const on = { on: true, managed: true };
  test("off, listening, working", () => {
    expect(agentStatus({ stage: "off" }, { ...on, on: false }).kind).toBe(
      "off",
    );
    expect(agentStatus({ stage: "listening" }, on)).toEqual({
      kind: "listening",
      tone: "on",
      needs_you: false,
    });
    expect(agentStatus({ stage: "working" }, on).kind).toBe("working");
  });
  test("a machine that sleeps comes back on its own", () => {
    expect(agentStatus({ stage: "reconnecting" }, on).kind).toBe("asleep");
    expect(agentStatus({ stage: "failed", reason: "offline" }, on)).toEqual({
      kind: "asleep",
      tone: "off",
      needs_you: false,
    });
  });
  test("a fall retries, then after RETRY_STUCK asks for Tentar de novo", () => {
    expect(agentStatus({ stage: "sending" }, on).kind).toBe("starting");
    expect(agentStatus({ stage: "failed", reason: "ended" }, on)).toEqual({
      kind: "retrying",
      tone: "warn",
      needs_you: false,
    });
    expect(
      agentStatus(
        { stage: "opening" },
        { ...on, attempts: 1, status_reason: "ended" },
      ).kind,
    ).toBe("retrying");
    expect(
      agentStatus({ stage: "failed", reason: "bind" }, { ...on, attempts: 3 }),
    ).toEqual({ kind: "stuck", tone: "bad", action: "retry", needs_you: true });
  });
  test("its screen asks for a login or an answer", () => {
    expect(
      agentStatus(
        { stage: "failed", reason: "bind" },
        { ...on, status_detail: "Please run /login to continue" },
      ).action,
    ).toBe("login");
    expect(
      agentStatus(
        { stage: "failed", reason: "bind" },
        {
          ...on,
          status_detail:
            "Do you trust the files in this folder?\n❯ 1. Yes, proceed",
        },
      ).action,
    ).toBe("open");
    expect(screenAsks("Compacting conversation")).toBeNull();
  });
  test("update, install, and a session opened by hand", () => {
    expect(agentStatus({ stage: "failed", reason: "cli" }, on).action).toBe(
      "update",
    );
    expect(
      agentStatus(
        { stage: "failed", reason: "runner" },
        { ...on, status_reason: "missing" },
      ).action,
    ).toBe("install");
    expect(
      agentStatus(
        { stage: "failed", reason: "session" },
        { on: true, managed: false },
      ),
    ).toEqual({ kind: "closed", tone: "bad", needs_you: true });
  });
  test("the summary and the words", () => {
    const s = (k: Parameters<typeof agentStatus>[0], p = on) =>
      agentStatus(k, p);
    expect(
      agentStatusSummary("pt", [
        s({ stage: "listening" }),
        s({ stage: "failed", reason: "ended" }),
        s({ stage: "failed", reason: "bind" }, {
          ...on,
          attempts: 3,
        } as typeof on),
      ]),
    ).toBe("1 ouvindo · 1 conectando · 1 precisa de você");
    expect(
      agentStatusSummary("en", [s({ stage: "off" }, { ...on, on: false })]),
    ).toBe("off in this room");
    expect(agentStatusText("pt", "login", { agent: "Claude Code" })).toBe(
      "o Claude Code pede login",
    );
    expect(
      agentStatusText("pt", "login", {
        agent: "Claude Code",
        machine: "MacBook Air",
      }),
    ).toBe("o Claude Code pede login no MacBook Air");
    expect(
      agentStatusText("en", "retrying", {
        agent: "Claude Code",
        machine: "MacBook Air",
      }),
    ).toBe("reconnecting on its own…");
    expect(agentStatusButton("pt", "open", { agent: "Claude Code" })).toBe(
      "Abrir o Claude Code",
    );
  });
  test("the backoff", () => {
    expect([0, 1, 2, 3, 9].map(retryWait)).toEqual([
      30_000, 120_000, 600_000, 1_800_000, 1_800_000,
    ]);
    expect(RETRY_BACKOFF.length).toBe(4);
  });
});

const NOW = 10_000_000_000;
const row = (o: Partial<SettleRow> = {}): SettleRow => ({
  ra_id: "r1",
  agent_id: "a_1",
  book: "b1",
  machine: "m1",
  switched_at: NOW - 10 * 60_000,
  runner_at: NOW - 9 * 60_000,
  started_at: NOW - 9 * 60_000,
  managed: 1,
  state: "idle",
  end_reason: null,
  bound_at: null,
  ended_at: null,
  bound: 0,
  machine_seen: NOW - 1000,
  runner_v: "1.10.200",
  listening: 0,
  working: 0,
  status_reason: null,
  attempts: 0,
  retry_at: null,
  ...o,
});

describe("settleStep", () => {
  test("a failed stage is noted with its retry, then relaunched at retry_at", () => {
    expect(settleStep(row(), NOW)).toEqual({
      do: "note",
      reason: "bind",
      retry_at: NOW + 30_000,
    });
    expect(
      settleStep(row({ status_reason: "bind", retry_at: NOW + 30_000 }), NOW),
    ).toBeNull();
    expect(
      settleStep(row({ status_reason: "bind", retry_at: NOW - 1 }), NOW),
    ).toEqual({ do: "retry", reason: "bind" });
  });
  test("offline is noted, never relaunched", () => {
    expect(settleStep(row({ machine_seen: NOW - 3600_000 }), NOW)).toEqual({
      do: "note",
      reason: "offline",
      retry_at: null,
    });
  });
  test("listening clears the status", () => {
    expect(
      settleStep(
        row({ listening: 1, status_reason: "ended", attempts: 2 }),
        NOW,
      ),
    ).toEqual({ do: "clear" });
    expect(settleStep(row({ listening: 1 }), NOW)).toBeNull();
  });
});

// The tables the settle reads, as src/index.ts makes them.
function db() {
  const d = new Database(":memory:");
  for (const sql of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT)`,
    `ALTER TABLE agents ADD COLUMN listening_at INTEGER`,
    `ALTER TABLE agents ADD COLUMN listen_room TEXT`,
    ...AGENT_ENTITY_ALTERS,
    ...ROOM_AGENTS_SCHEMA,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER, runner_v TEXT, runner_acks INTEGER, usage TEXT)`,
    `CREATE TABLE events (name TEXT, user TEXT, dims TEXT, at INTEGER)`,
  ])
    try {
      d.run(sql);
    } catch {}
  d.run(
    `INSERT INTO machines (id, email, name, seen_at, runner_v) VALUES ('m1', 'a@x.com', 'Mac', ?, '1.10.200')`,
    [NOW - 1000],
  );
  d.run(
    `INSERT INTO agents (id, email, machine_id, managed, state, launch_epoch, nonce) VALUES ('a_1', 'a@x.com', 'm1', 1, 'idle', 1, 'n1')`,
  );
  d.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, switched_at, runner_at, started_at) VALUES ('r1', 'a@x.com', 'b1', 'm1', 'a_1', 'claude', 'claude', 1, ?, ?, ?)`,
    [NOW - 10 * 60_000, NOW - 9 * 60_000, NOW - 9 * 60_000],
  );
  const wrap = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      all: async <T>() => ({
        results: d.query(sql).all(...(args as never[])) as T[],
      }),
      first: async <T>() =>
        (d.query(sql).get(...(args as never[])) as T) ?? null,
      run: async () => {
        // The events table is not the point here.
        if (/INSERT INTO events/i.test(sql)) return { meta: { changes: 0 } };
        return {
          meta: { changes: d.query(sql).run(...(args as never[])).changes },
        };
      },
    };
    return st;
  };
  const api = {
    prepare: wrap,
    batch: async (s: { run(): Promise<unknown> }[]) =>
      Promise.all(s.map((x) => x.run())),
  };
  return { d, api: api as unknown as SettleDb & DesiredDb };
}
const ra = (d: Database) =>
  d
    .query(
      `SELECT on_, status_reason, status_detail, attempts, retry_at, switched_at FROM room_agents WHERE id = 'r1'`,
    )
    .get() as {
    on_: number;
    status_reason: string | null;
    status_detail: string | null;
    attempts: number;
    retry_at: number | null;
    switched_at: number;
  };
const epoch = (d: Database) =>
  (
    d.query(`SELECT launch_epoch FROM agents WHERE id = 'a_1'`).get() as {
      launch_epoch: number;
    }
  ).launch_epoch;

describe("settleSwitches keeps the switch on", () => {
  test("a fall is a status, then a relaunch with a new epoch, and the switch stays on", async () => {
    const { d, api } = db();
    expect(
      await settleSwitches(api, { email: "a@x.com", book: "b1" }, NOW),
    ).toBe(1);
    expect(ra(d)).toMatchObject({
      on_: 1,
      status_reason: "bind",
      attempts: 0,
      retry_at: NOW + 30_000,
    });
    expect(
      await settleSwitches(api, { email: "a@x.com", book: "b1" }, NOW + 1000),
    ).toBe(0);
    expect(
      await settleSwitches(api, { email: "a@x.com", book: "b1" }, NOW + 30_000),
    ).toBe(1);
    expect(ra(d)).toMatchObject({
      on_: 1,
      status_reason: "bind",
      attempts: 1,
      retry_at: null,
      switched_at: NOW + 30_000,
    });
    expect(epoch(d)).toBe(2);
  });
  test("a runner that gives up keeps the switch on, with its screen", async () => {
    const { d, api } = db();
    // A runner's report names a real agent id (a_ and 32 hex).
    d.run(`UPDATE agents SET id = 'a_${"1".padEnd(32, "0")}' WHERE id = 'a_1'`);
    d.run(`UPDATE room_agents SET agent_id = 'a_${"1".padEnd(32, "0")}'`);
    await applyRunnerReport(
      api,
      "a@x.com",
      "m1",
      {
        v: "1.10.200",
        agents: [
          {
            agent_id: "a_" + "1".padEnd(32, "0"),
            epoch: 1,
            state: "gave_up",
            error: "Please run /login",
          },
        ],
      },
      NOW,
    );
    expect(ra(d)).toMatchObject({
      on_: 1,
      status_reason: "bind",
      status_detail: "Please run /login",
      retry_at: NOW + 30_000,
    });
  });
  test("retry and machineBack start its stages again without touching the switch", async () => {
    const { d, api } = db();
    await settleSwitches(api, { email: "a@x.com", book: "b1" }, NOW);
    expect(await retryAgent(api, "a@x.com", "b1", "a_1", NOW + 5)).toBe(true);
    expect(ra(d)).toMatchObject({
      on_: 1,
      status_reason: null,
      attempts: 0,
      switched_at: NOW + 5,
    });
    d.run(`UPDATE machines SET seen_at = ?`, [NOW - 3600_000]);
    d.run(`UPDATE room_agents SET status_reason = 'offline'`);
    expect(await machineBack(api, "a@x.com", "m1", NOW + 10)).toBe(1);
    expect(ra(d)).toMatchObject({
      on_: 1,
      status_reason: null,
      switched_at: NOW + 10,
    });
    d.run(`UPDATE room_agents SET on_ = 0`);
    expect(await retryAgent(api, "a@x.com", "b1", "a_1", NOW + 20)).toBe(false);
  });
});
