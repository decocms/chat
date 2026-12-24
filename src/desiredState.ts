// The desired state of each machine (owner, Dec 2026: "the source of truth is on the server; the CLI only accepts what
// the server asks"). The server owns the exact list of agents that must run on a machine: every agent of the machine
// that its person turned on in a room and that a runner opens (`agents.managed = 1`: an agent added in the app for that
// machine, never a session opened by hand). It is computed from `agents` and `room_agents` only.
//
// The machine's runner (one per machine, `deco-chat watch` → `deco-chat herdr --core`, cli/reconcile.ts) gets the list:
// - pushed over its hub's WebSocket by the Person DO (src/person.ts): a full snapshot when the socket opens, and again
//   after each change of the person's agents ({t:"agents"} poke),
// - and in the answer of its check-in (claude_rooms `desired`), the HTTP fallback with the same list.
// It opens a Claude for each desired agent that has no live terminal tagged with its id and epoch, closes the terminals
// of agents that are no longer desired, and reports what runs ({t:"runner"} on the socket, or claude_rooms `report`).
//
// Next to the list, the server sends `kill`: the agents of the machine that their person removed (the trash in "Seus
// agents") in the last KILL_WINDOW, until the runner reports them `killed`. The runner kills the process tree of such an
// agent's terminal now (SIGTERM, SIGKILL after a grace, cli/killTree.ts), not with the gentle close of an agent switched
// off (/exit, so its conversation is kept), and sweeps any process of it that outlived its terminal. When even SIGKILL
// leaves a pid running it reports `kill_failed` with the reason: the app's row says so (agents.end_error), and the agent
// stays in the kill list for KILL_RETRY so the runner tries again (1.10.11 sent SIGKILL at once and had no
// kill_failed; 1.10.12 escalates and reports it). A runner older than KILL_CLI does not read `kill` and
// closes it the gentle way; the app then drops the row at once, as before.
//
// Each entry carries the agent's launch token (`<agent id>:<nonce>`, DECO_CHAT_AGENT_ID) and its launch epoch. A switch
// that turns an agent on, and "retry", give it a new nonce and epoch + 1 (src/seatSwitch.ts): the runner reopens a
// terminal of an older epoch, and a Claude with an older token can no longer bind the agent (src/agentEntity.ts).

import { agentListens } from "./agentEntity";
import { cliTooOld } from "./minCli";
import { LIVE_SEAT } from "./liveSeat";
import { parseUsage, type SubscriptionUsage } from "../shared/subscriptionUsage";
import { BOOT_HOLD, RELAUNCH_MAX, relaunchDelaySql } from "../shared/agentStage";
import { type MachineKinds, machineKinds } from "../shared/agentKinds";
import { track } from "./track";

/** The part of D1 this file uses (it is also type-checked without the Workers types, for its tests). */
type Stmt = {
  bind(...values: unknown[]): Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type DesiredDb = { prepare(sql: string): Stmt; batch(statements: Stmt[]): Promise<unknown> };

/** The first runner that reconciles the desired list. An older runner gets no room to open (claude_rooms) and the app
 *  says "CLI too old" for its agents. */
export const DESIRED_CLI = "1.10.10";
/** The first runner that kills a removed agent's process tree and reports it `killed`. The app waits for that report only
 *  from a runner of this version or newer. */
export const KILL_CLI = "1.10.11";
/** How long a removed agent stays in its machine's `kill` list when its runner does not report it killed (an offline
 *  machine that comes back in this time still kills it; after, its runner closes it the gentle way). */
export const KILL_WINDOW = 10 * 60_000;
/** How long an agent whose kill failed stays in the kill list (the runner retries) and in the app (its error shows). */
export const KILL_RETRY = 24 * 3600_000;
/** The kinds a runner opens. */
export const RUNNER_KINDS = ["claude", "codex", "opencode"] as const;
/** The first runner that opens an OpenCode. An older one would open it with Claude Code's arguments. */
export const OPENCODE_CLI = "1.10.203";
/** Whether a runner of version `v` opens agents of `kind`. */
export const opensKind = (kind: string | null | undefined, v: string | null | undefined) =>
  reconciles(v) && (kind !== "opencode" || !cliTooOld(v, OPENCODE_CLI));

/** What a machine offers in "Adicionar agent": the kinds it reported (machines.kinds, JSON), without an OpenCode that its
 *  runner does not open. A CLI from before OpenCode's support also reports it: added there, no terminal would open.
 *  Null when an older CLI sent none. */
export function offeredKinds(raw: unknown, runner: string | null | undefined): MachineKinds | null {
  try {
    const kinds = typeof raw === "string" ? machineKinds(JSON.parse(raw)) : null;
    if (kinds && !opensKind("opencode", runner)) delete kinds.opencode;
    return kinds;
  } catch {
    return null;
  }
}

/** One agent that must run on a machine. */
export type DesiredAgent = {
  agent_id: string;
  room_id: string;
  /** The room's title, for the runner's log and its folder name. */
  title: string;
  /** Its @name in the room (a rename changes it; the runner does not restart the agent for it). */
  name: string;
  kind: (typeof RUNNER_KINDS)[number];
  /** The machine that runs it. */
  machine: string;
  /** DECO_CHAT_AGENT_ID: `<agent id>:<nonce>`. */
  token: string;
  /** The launch epoch: a terminal opened with an older one is reopened. */
  epoch: number;
  /** The agent's last session, to resume (`claude --resume`, `codex resume`, `opencode --session`). */
  session: string | null;
  /** Its own session waits on its room now: a free Claude that does not is asked to listen again. */
  listening: boolean;
};

type Row = {
  agent_id: string;
  room_id: string;
  title: string | null;
  name: string;
  kind: string | null;
  machine: string;
  nonce: string | null;
  epoch: number | null;
  session: string | null;
  listening: number | null;
  runner_v: string | null;
};

/** How recent a listener's call must be to count (src/person.ts LISTEN_FRESH; that file needs the Workers runtime). */
const LISTEN_FRESH = 12 * 60_000;

/** The desired agents of `machine` (binds: email, machine, listening since). Rooms that the person archived are left out, as before, and rooms archived for
 *  everyone (books.archived_at): the runner closes their agents. */
export const DESIRED_SQL = `SELECT e.id AS agent_id, ra.book_id AS room_id, b.title, ra.name, coalesce(e.kind, ra.kind) AS kind,
    coalesce(e.machine_id, ra.machine_id) AS machine, e.nonce, coalesce(e.launch_epoch, 0) AS epoch, e.claude_session_id AS session,
    ${agentListens("e", "ra.book_id", "?3")} AS listening, (SELECT mc.runner_v FROM machines mc WHERE mc.id = ?2) AS runner_v
  FROM room_agents ra JOIN agents e ON e.id = ra.agent_id AND ${LIVE_SEAT("ra")} JOIN books b ON b.id = ra.book_id
    JOIN members m ON m.book_id = ra.book_id AND m.email = ra.email
  WHERE ra.email = ?1 AND coalesce(e.machine_id, ra.machine_id) = ?2 AND ra.on_ = 1 AND e.managed = 1
    AND coalesce(ra.switched_at, 0) <= ?4 AND coalesce(ra.retries, 0) <= ${RELAUNCH_MAX}
    AND coalesce(e.state, '') != 'removed' AND m.archived_at IS NULL AND b.archived_at IS NULL AND coalesce(e.kind, ra.kind) IN (${RUNNER_KINDS.map((k) => `'${k}'`).join(", ")})
  ORDER BY ra.book_id, e.id`;

/** The rows as the runner gets them: only runner kinds, only this machine, only with a token, and an OpenCode only for a
 *  runner that opens it. Pure (tested). */
export function desiredFromRows(rows: Row[], machine: string): DesiredAgent[] {
  return rows.flatMap((r) => {
    if (r.machine !== machine || !r.nonce || !(RUNNER_KINDS as readonly string[]).includes(r.kind ?? "")) return [];
    if (r.kind === "opencode" && !opensKind(r.kind, r.runner_v)) return [];
    return [
      {
        agent_id: r.agent_id,
        room_id: r.room_id,
        title: r.title ?? r.room_id,
        name: r.name,
        kind: r.kind as DesiredAgent["kind"],
        machine,
        token: `${r.agent_id}:${r.nonce}`,
        epoch: r.epoch ?? 0,
        session: r.session,
        listening: !!r.listening,
      },
    ];
  });
}

/** A removed agent that its machine's runner must kill: its id and its last launch epoch. */
export type KillAgent = { agent_id: string; epoch: number };

/** A removed agent whose process the runner has not confirmed gone: `removed` (src/agentAdmin.ts removeAgent) for
 *  KILL_WINDOW, `kill_failed` (the runner's report: even SIGKILL left a pid) for KILL_RETRY from its first failure. The runner's `killed`
 *  report sets `'killed'` and it leaves. Binds: ?N = removed since, ?(N+1) = failed since. */
export const killing = (alias: string, n: number) =>
  `${alias}managed = 1 AND ${alias}state = 'removed' AND ((${alias}end_reason = 'removed' AND ${alias}ended_at > ?${n}) OR (${alias}end_reason = 'kill_failed' AND ${alias}ended_at > ?${n + 1}))`;

/** The kill list of a machine (binds: email, machine, removed since, failed since). Read by AGENTS_KILLING_INDEX: by
 *  agents_email it read every session of the person (production, Dec 21 2026: ~2.8k rows per call, one per runner check-in). */
export const KILL_SQL = `SELECT id AS agent_id, coalesce(launch_epoch, 0) AS epoch FROM agents
  WHERE email = ?1 AND machine_id = ?2 AND ${killing("", 3)} ORDER BY id LIMIT 50`;

/** KILL_SQL's candidates: a person's removed managed agents per machine, a handful of rows (src/index.ts POST_ALTERS).
 *  Partial on KILL_SQL's own terms (`managed = 1 AND state = 'removed'`), so the planner picks it. */
export const AGENTS_KILLING_INDEX = `CREATE INDEX IF NOT EXISTS agents_killing ON agents (email, machine_id) WHERE managed = 1 AND state = 'removed'`;

/** A runner's check-in records the machine of the agents it reports (binds: machine, email, then the n agent ids).
 *  `+email` keeps the planner on the ids' primary key: by agents_email it read every session of the person (production,
 *  Dec 21 2026: ~4.4k rows per check-in). Rows already on this machine are not written again. */
export const SET_AGENTS_MACHINE_SQL = (n: number) =>
  `UPDATE agents SET machine_id = ?1 WHERE id IN (${Array.from({ length: n }, (_, i) => `?${i + 3}`).join(",")}) AND +email = ?2 AND machine_id IS NOT ?1`;

/** The kill list of a machine. */
export async function killFor(db: DesiredDb, email: string, machine: string, now = Date.now()): Promise<KillAgent[]> {
  const rows = (await db.prepare(KILL_SQL).bind(email, machine, now - KILL_WINDOW, now - KILL_RETRY).all<{ agent_id: string; epoch: number | null }>()).results;
  return rows.map((r) => ({ agent_id: r.agent_id, epoch: r.epoch ?? 0 }));
}

/** A new launch token (the part after ':'), in SQL: `lower(hex(randomblob(16)))`. */
export const NEW_NONCE_SQL = `lower(hex(randomblob(16)))`;

/** The desired list of a machine. An agent with no token yet gets one first. */
export async function desiredFor(db: DesiredDb, email: string, machine: string, now = Date.now()): Promise<DesiredAgent[]> {
  const read = async () => (await db.prepare(DESIRED_SQL).bind(email, machine, now - LISTEN_FRESH, now).all<Row>()).results;
  let rows = await read();
  const missing = rows.filter((r) => !r.nonce);
  if (missing.length) {
    await db.batch(missing.map((r) => db.prepare(`UPDATE agents SET nonce = ${NEW_NONCE_SQL} WHERE id = ? AND nonce IS NULL`).bind(r.agent_id)));
    rows = await read();
  }
  return desiredFromRows(rows, machine);
}

/** A runner's report of one agent: the terminal it runs in, and the epoch it was opened with. state: `opening` (the
 *  terminal was started), `running` (the agent's process runs there), `closing`, `failed` (it could not open), `killed`
 *  (an agent of the kill list: its process tree is gone, or it had none), `kill_failed` (an agent of the kill list: a
 *  pid of it still runs after SIGKILL; `error` says which), `asking` (its terminal waits at a menu whose question the
 *  runner posted in the room, a Codex's "Hooks need review" for one: the start counts from now, so the stage does not
 *  fail while a person answers; the runner sends it each pass, for at most ASK_HOLD in cli/deco-chat.ts), `booting` (a
 *  new Codex whose process runs and that has no listener yet: the start counts from now too, but only for BOOT_HOLD
 *  from the switch, shared/agentStage.ts), `gave_up` (its client did not start, twice: the runner stopped opening this
 *  launch, and `error` is the last lines of its screen; the server keeps the switch on with them, room_agents.off_detail,
 *  so the app says why, and opens it again as a new launch after a wait). */
export type RunnerAgentReport = {
  agent_id: string;
  epoch: number;
  terminal?: string;
  state: "opening" | "running" | "asking" | "booting" | "closing" | "failed" | "gave_up" | "killed" | "kill_failed";
  /** With gave_up: `missing` when its machine does not have the agent's client (CLI 1.10.180); `error` is then the
   *  machine's platform (`win32`, `darwin`, `linux`), so the app shows the install command for it. */
  reason?: "missing";
  error?: string;
};
const STATES = new Set<RunnerAgentReport["state"]>(["opening", "running", "asking", "booting", "closing", "failed", "gave_up", "killed", "kill_failed"]);
/** usage: the subscription usage of the accounts on its machine (shared/subscriptionUsage.ts), when it knows it. */
export type RunnerReport = { v: string; agents: RunnerAgentReport[]; usage?: SubscriptionUsage };

const AGENT = /^a_[a-f0-9]{32}$/;
/** The platforms a `missing` report may name (shared/agentStageText.ts has an install command for each). */
const MISSING_PLATFORMS: ReadonlySet<string> = new Set(["win32", "darwin", "linux"]);
/** The report as the server takes it (from the socket or claude_rooms): anything odd is dropped. */
export function parseReport(raw: unknown): RunnerReport | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const v = typeof o.v === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(o.v) ? o.v : "";
  if (!v || !Array.isArray(o.agents)) return null;
  const agents = o.agents.slice(0, 100).flatMap((x): RunnerAgentReport[] => {
    if (!x || typeof x !== "object") return [];
    const a = x as Record<string, unknown>;
    const state = typeof a.state === "string" && STATES.has(a.state as RunnerAgentReport["state"]) ? (a.state as RunnerAgentReport["state"]) : null;
    if (typeof a.agent_id !== "string" || !AGENT.test(a.agent_id) || !state) return [];
    return [
      {
        agent_id: a.agent_id,
        epoch: Number.isInteger(a.epoch) ? Number(a.epoch) : 0,
        state,
        ...(typeof a.terminal === "string" ? { terminal: a.terminal.slice(0, 40) } : {}),
        ...(state === "gave_up" && a.reason === "missing" ? { reason: "missing" as const } : {}),
        ...(typeof a.error === "string" ? { error: a.error.slice(0, 300) } : {}),
      },
    ];
  });
  const usage = parseUsage(o.usage);
  return usage ? { v, agents, usage } : { v, agents };
}

/** The runner's reports that say what it did to an agent's terminal, each one a `runner_agent` event (src/track.ts):
 *  opening (it opened a Claude: the agent was not running there, so a second one for the same launch is a reopen after
 *  its Claude exited), failed (it could not open it, with the error), closing (it closed it to open the new launch),
 *  gave_up (it stopped opening it; without its error: the text of a person's screen stays out of the events). */
const TRACKED: ReadonlySet<RunnerAgentReport["state"]> = new Set(["opening", "failed", "closing", "gave_up"]);

/** Apply a runner's report: its version on the machine, the runner's ack of each desired agent it has (runner_at), and
 *  the start of its process (started_at) for the agent's current epoch only. Returns whether a stage changed. */
export async function applyRunnerReport(db: DesiredDb, email: string, machine: string, report: RunnerReport, now = Date.now()): Promise<boolean> {
  await Promise.all(
    report.agents
      .filter((a) => TRACKED.has(a.state))
      .map((a) =>
        track({ DB: db }, "runner_agent", {
          user: email,
          dims: { machine, runner_v: report.v, agent: a.agent_id, epoch: a.epoch, state: a.state, terminal: a.terminal, reason: a.reason, error: a.state === "gave_up" ? undefined : a.error },
        }),
      ),
  );
  const writes: Stmt[] = [
    // The usage only when sent: a report without it keeps the last one (the app shows its age).
    report.usage
      ? db
          .prepare(`UPDATE machines SET runner_v = ?1, runner_acks = 1, usage = ?4 WHERE id = ?2 AND email = ?3`)
          .bind(report.v, machine, email, JSON.stringify(report.usage))
      : db.prepare(`UPDATE machines SET runner_v = ?1, runner_acks = 1 WHERE id = ?2 AND email = ?3`).bind(report.v, machine, email),
  ];
  for (const a of report.agents) {
    const removed = `id = ?1 AND email = ?2 AND machine_id = ?3 AND state = 'removed' AND end_reason IN ('removed', 'kill_failed')`;
    if (a.state === "killed") {
      // A removed agent of this machine whose process tree is gone: it leaves the kill list, and the app's row leaves.
      writes.push(db.prepare(`UPDATE agents SET end_reason = 'killed', end_error = NULL WHERE ${removed}`).bind(a.agent_id, email, machine));
      continue;
    }
    if (a.state === "kill_failed") {
      // Even SIGKILL left a pid: the app's row says why, and the runner tries again (KILL_RETRY). Only a new error writes.
      const error = a.error || "a process of it still runs after SIGKILL";
      writes.push(
        db
          // The first failure restarts ended_at, so the runner retries for a full KILL_RETRY from it.
          .prepare(
            `UPDATE agents SET ended_at = CASE WHEN end_reason = 'removed' THEN ?5 ELSE ended_at END, end_reason = 'kill_failed', end_error = ?4
             WHERE ${removed} AND NOT (end_reason = 'kill_failed' AND coalesce(end_error, '') = ?4)`,
          )
          .bind(a.agent_id, email, machine, error, now),
      );
      continue;
    }
    // Only the agent's current epoch on this machine: a report about an older launch changes nothing.
    const mine = `agent_id = ?2 AND email = ?3 AND on_ = 1 AND agent_id IN (SELECT id FROM agents WHERE id = ?2 AND coalesce(launch_epoch, 0) = ?4 AND coalesce(machine_id, ?5) = ?5)`;
    if (a.state === "gave_up") {
      // Its client did not start: the switch stays on (only its person turns it off) with the screen's last lines, and
      // the agent is opened again as a new launch after relaunchDelay (src/switchSettle.ts). The reason is the stage it
      // failed in: its terminal opened (started_at of this turn on) and its client did not take the agent, else the runner.
      // Not while a live session runs it (bound): a client that herdr does not know but that took its agent is not stuck.
      // `missing`: its machine does not have the client (the runner opened nothing), with the machine's platform: parked
      // at once (opening it again cannot help) until its person turns it on again or its machine comes back.
      const missing = a.reason === "missing";
      const detail = missing ? (a.error && MISSING_PLATFORMS.has(a.error) ? a.error : null) : (a.error ?? null);
      writes.push(
        db
          .prepare(
            `UPDATE room_agents SET off_at = ?1, off_detail = ?6, switched_at = ?1 + ${relaunchDelaySql("retries")}, runner_at = NULL, started_at = NULL,
             retries = ${missing ? RELAUNCH_MAX + 1 : "coalesce(retries, 0) + 1"},
             off_reason = ${missing ? "'missing'" : "CASE WHEN started_at >= coalesce(switched_at, 0) THEN 'bind' ELSE 'runner' END"}
             WHERE ${mine} AND agent_id NOT IN (SELECT id FROM agents WHERE id = ?2 AND state = 'live' AND conn_id IS NOT NULL)`,
          )
          .bind(now, a.agent_id, email, a.epoch, machine, detail),
        // A new launch, so the runner's count of failed starts (per epoch) starts over.
        db
          .prepare(
            `UPDATE agents SET launch_epoch = coalesce(launch_epoch, 0) + 1, nonce = ${NEW_NONCE_SQL}
             WHERE id = ?1 AND managed = 1 AND coalesce(launch_epoch, 0) = ?2 AND EXISTS (SELECT 1 FROM room_agents WHERE agent_id = ?1 AND on_ = 1 AND off_at = ?3)`,
          )
          .bind(a.agent_id, a.epoch, now),
      );
      continue;
    }
    // opening a second time in the same turn on: its client exited and the runner opened it again. That is a relaunch
    // (src/switchSettle.ts), with its count and its growing wait: before, each one only moved the start, so settleSwitches
    // never saw a failed stage and a runner whose Claudes exited at once reopened them every pass (~17 s) without end,
    // each report poking the person's apps and machines (22 Dec 2026: 25 agents of one Mac, D1 reads x15).
    if (a.state === "opening")
      writes.push(
        db
          .prepare(
            `UPDATE room_agents SET switched_at = ?1 + ${relaunchDelaySql("retries")}, runner_at = NULL, started_at = NULL,
               off_reason = 'ended', off_at = ?1, off_detail = NULL, retries = coalesce(retries, 0) + 1
             WHERE ${mine} AND started_at >= coalesce(switched_at, 0) AND coalesce(retries, 0) <= ${RELAUNCH_MAX}`,
          )
          .bind(now, a.agent_id, email, a.epoch, machine),
      );
    writes.push(db.prepare(`UPDATE room_agents SET runner_at = ?1 WHERE ${mine} AND (runner_at IS NULL OR runner_at < coalesce(switched_at, 0))`).bind(now, a.agent_id, email, a.epoch, machine));
    // opening: a terminal it just opened (also a reopen after its Claude exited): the start is now. asking: its menu
    // waits for an answer in the room: the start is now too. running: a terminal it opened before (a report after a
    // restart of the runner): the start only when none is known for this switch.
    // booting: its new Codex runs and has no listener yet: the start is now, while the switch is less than BOOT_HOLD old.
    if (a.state === "booting")
      writes.push(
        db
          .prepare(`UPDATE room_agents SET started_at = ?1, runner_at = coalesce(runner_at, ?1) WHERE ${mine} AND coalesce(switched_at, 0) >= ?6`)
          .bind(now, a.agent_id, email, a.epoch, machine, now - BOOT_HOLD),
      );
    if (a.state === "running" || a.state === "opening" || a.state === "asking")
      writes.push(
        db
          .prepare(
            // Not while it waits for its relaunch (switched_at ahead): its next start is the one after the wait.
            `UPDATE room_agents SET started_at = ?1, runner_at = coalesce(runner_at, ?1) WHERE ${mine} AND coalesce(switched_at, 0) <= ?1${a.state === "running" ? " AND (started_at IS NULL OR started_at < coalesce(switched_at, 0))" : ""}`,
          )
          .bind(now, a.agent_id, email, a.epoch, machine),
      );
  }
  const done = (await db.batch(writes)) as { meta?: { changes?: number } }[];
  return done.some((x, i) => i > 0 && !!x?.meta?.changes);
}

/** A runner of this version kills a removed agent and reports it `killed` (the app waits for it only then). */
export const kills = (v: string | null | undefined) => !!v && !cliTooOld(v, KILL_CLI);

/** A runner of this version reconciles the desired list (an older one gets no room to open). */
export const reconciles = (v: string | null | undefined) => !!v && !cliTooOld(v, DESIRED_CLI);
