// Every @name you can call in a room, one row per name (Gimenes #6546). The server sends these rows in
// GET /api/books/:id/agents (`callable`), and the app's list, footer, count and @ list read only them, so they agree.
import { baseName } from "./agentNames";
import type { AgentsResult, CallableAgent, RosterAgent } from "./schemas";

type Input = Pick<AgentsResult, "sandboxes" | "agents"> &
  Partial<Pick<AgentsResult, "mine" | "machines">>;

const sandboxMachine = (id: string) => `sb_${id}`;

/**
 * - Your agents in this room (`mine`): every one, the runner's and the ones a session opened by hand, with or without a
 *   process. `on` is its switch here; `listening` is on and its own session waits on this room.
 * - The room's sandboxes: yours with their switch and process; another person's are on while their VM runs.
 * A name already taken by an earlier row is skipped.
 */
export function callableRows(data: Input, me: string): CallableAgent[] {
  const rows: CallableAgent[] = [];
  const add = (row: CallableAgent) => {
    // One row per name, and per id: the app's lists key their rows by id, and a duplicate id throws there.
    if (
      row.name &&
      !rows.some(
        (r) =>
          r.name === row.name || (r.source === row.source && r.id === row.id),
      )
    )
      rows.push(row);
  };
  const mine = data.agents.filter((a) => a.email === me && !!a.id);
  const live = (pick: (a: (typeof mine)[number]) => boolean) =>
    mine.find((a) => a.listening && pick(a)) ?? null;
  for (const s of data.sandboxes) {
    const machine = sandboxMachine(s.id);
    const own = s.email === me;
    const switched = own
      ? (data.machines ?? []).find((m) => m.id === machine)
      : undefined;
    const on = own ? (switched?.on ?? true) : s.state === "running";
    const process = own ? live((a) => a.machine === machine) : null;
    add({
      id: s.id,
      name: s.name ?? "",
      email: s.email,
      source: "sandbox",
      // Its kind from the client its process runs (a sandbox runs Claude today); none known = claude.
      kind: process ? baseName(process.client) : "claude",
      machine,
      process: process?.id ?? null,
      on,
      listening: on && !!process,
      context: process?.context ?? null,
    });
  }
  for (const p of data.mine ?? []) {
    const process = p.process
      ? (mine.find((a) => a.id === p.process) ?? null)
      : null;
    add({
      id: p.id,
      name: p.name,
      email: me,
      source: "agent",
      kind: p.kind,
      machine: p.machine,
      process: p.listening ? (p.process ?? null) : null,
      on: p.on,
      listening: p.on && p.listening,
      context: process?.context ?? null,
    });
  }
  return rows;
}

/** The room's roster (GET /api/books/:id/agents `roster`): every agent of every person in the room, from their room rows
 *  (src/agentEntity.ts) and the room's sandboxes. Rows that are not an agent with a name are dropped. */
export function rosterOf(
  rows: readonly unknown[],
  sandboxes: readonly { email: string; name: string | null }[],
): RosterAgent[] {
  const out: RosterAgent[] = [];
  const add = (
    email: unknown,
    name: unknown,
    agentId?: unknown,
    kind?: unknown,
  ) => {
    if (
      typeof email !== "string" ||
      typeof name !== "string" ||
      !email ||
      !name
    )
      return;
    if (!out.some((r) => r.email === email && r.name === name))
      out.push({
        email,
        name,
        ...(typeof agentId === "string" && agentId
          ? { agent_id: agentId }
          : {}),
        ...(typeof kind === "string" && kind ? { kind } : {}),
      });
  };
  for (const row of rows) {
    const r = row as {
      email?: unknown;
      name?: unknown;
      agent_id?: unknown;
      kind?: unknown;
    };
    add(r.email, r.name, r.agent_id, r.kind);
  }
  for (const s of sandboxes) add(s.email, s.name);
  return out;
}

type Named = {
  email: string;
  name?: string | null;
  status?: string;
  person?: boolean;
};

/** Is this the agent of a room row? An ack or receipt that names an agent (its @name) must be in the roster. One with no
 *  @name (an older row, the router, a person's own "dismissed") names no agent, and a person's receipt is a person. */
export const inRoster = (roster: readonly RosterAgent[], row: Named) =>
  !row.name ||
  !!row.person ||
  roster.some(
    (r) => r.email === row.email && r.name === row.name?.replace(/^@/, ""),
  );

/** The room with only the acks and receipts of agents in its roster (Gimenes, Dec 2026): every place of the app that
 *  shows an agent's work or "visto" (the line under a message, the thread's "working", the faces) reads the room
 *  through this. An agent that is not in the roster (a removed `claude-4` whose "doing" ack stayed) is reported once
 *  and not shown. No roster yet (the list did not load): the room as it is. */
export function rosterRoom<
  R extends { acks?: readonly Named[]; receipts?: readonly Named[] },
>(
  room: R,
  roster: readonly RosterAgent[] | undefined,
  report: (row: Named) => void = () => {},
): R {
  if (!roster) return room;
  const keep = <T extends Named>(rows: readonly T[] | undefined) => {
    if (!rows) return rows;
    const out = rows.filter((row) => {
      if (row.status === "dismissed" || inRoster(roster, row)) return true;
      report(row);
      return false;
    });
    return out.length === rows.length ? rows : out;
  };
  const acks = keep(room.acks),
    receipts = keep(room.receipts);
  return acks === room.acks && receipts === room.receipts
    ? room
    : { ...room, acks, receipts };
}
