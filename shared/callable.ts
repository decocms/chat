// Every @name you can call in a room, one row per name (Gimenes #6546). The server sends these rows in
// GET /api/books/:id/agents (`callable`), and the app's list, footer, count and @ list read only them, so they agree.
import { baseName } from "./agentNames";
import { WEBHOOK_KIND } from "./webhookBot";
import type { AgentsResult, CallableAgent, RosterAgent } from "./schemas";
import { agentShownTag } from "./refs/format";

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
 *  (src/agentEntity.ts) and the room's sandboxes. Rows that are not an agent with a name are dropped. One row per agent
 *  id (a sandbox whose seat has one gets it), and per person + name for rows with none. */
export function rosterOf(
  rows: readonly unknown[],
  sandboxes: readonly { email: string; name: string | null }[],
  removed = false,
): RosterAgent[] {
  const out: RosterAgent[] = [];
  const add = (
    email: unknown,
    name: unknown,
    agentId?: unknown,
    kind?: unknown,
    avatar?: unknown,
    owner?: { handle: unknown },
  ) => {
    if (
      typeof email !== "string" ||
      typeof name !== "string" ||
      !email ||
      !name
    )
      return;
    const id = typeof agentId === "string" && agentId ? agentId : undefined;
    if (
      out.some((r) =>
        id && r.agent_id
          ? r.agent_id === id
          : r.email === email && r.name === name,
      )
    )
      return;
    out.push({
      email,
      name,
      ...(id ? { agent_id: id } : {}),
      ...(typeof kind === "string" && kind ? { kind } : {}),
      ...(typeof avatar === "number" && avatar ? { avatar } : {}),
      ...(removed ? { removed: true } : {}),
      // The tag that names it (a full form, a bot's own @handle), when the row has its person's users.handle.
      ...(owner
        ? {
            handle: agentShownTag(name, email, {
              [email]: typeof owner.handle === "string" ? owner.handle : null,
            }),
          }
        : {}),
    });
  };
  for (const row of rows) {
    const r = row as {
      email?: unknown;
      name?: unknown;
      agent_id?: unknown;
      kind?: unknown;
      avatar?: unknown;
      owner_handle?: unknown;
    };
    add(
      r.email,
      r.name,
      r.agent_id,
      r.kind,
      r.avatar,
      "owner_handle" in r ? { handle: r.owner_handle } : undefined,
    );
  }
  for (const s of sandboxes) add(s.email, s.name);
  return out;
}

/** The live roster and the removed agents in one list (`removed: true` on these): what the app resolves names by id
 *  with. The live rows come first, so a live agent wins. */
export const rosterAll = (
  data:
    | {
        roster?: readonly RosterAgent[];
        roster_removed?: readonly RosterAgent[];
      }
    | null
    | undefined,
): RosterAgent[] | undefined =>
  data?.roster && [
    ...data.roster,
    ...(data.roster_removed ?? [])
      .filter(
        (r) =>
          !data.roster!.some((l) => l.agent_id && l.agent_id === r.agent_id),
      )
      .map((r) => ({ ...r, removed: true })),
  ];

type Named = {
  email: string;
  name?: string | null;
  status?: string;
  person?: boolean;
  agent_id?: string | null;
};

/** Is this the agent of a room row? An ack or receipt with an agent id is that agent, by id (Gimenes, Dec 2026: a
 *  rename keeps its "doing"); a removed one is not in the room. Else by its @name; one with no @name (an older row,
 *  the router, a person's own "dismissed") names no agent, and a person's receipt is a person. */
export function inRoster(roster: readonly RosterAgent[], row: Named) {
  if (row.person) return true;
  const byId = row.agent_id
    ? roster.find((r) => r.agent_id === row.agent_id)
    : undefined;
  if (byId) return !byId.removed;
  return (
    !row.name ||
    roster.some(
      (r) =>
        !r.removed &&
        r.email === row.email &&
        r.name === row.name?.replace(/^@/, ""),
    )
  );
}

/** The current @name of each agent id in the roster (removed agents too). */
export const rosterNames = (roster: readonly RosterAgent[]) =>
  new Map(
    [...roster]
      .reverse()
      .flatMap((r) => (r.agent_id ? [[r.agent_id, r.name] as const] : [])),
  );

/** The room as the app shows it (Gimenes, Dec 2026): only the acks and receipts of agents in its roster, and every
 *  name of an agent (a message's author, an ack's, a receipt's) read by its agent id, so a rename changes them all at
 *  once. The stored name is only for rows with no id or an id the roster does not know. Every place of the app that
 *  shows an agent's work, name or "visto" reads the room through this. An agent that is not in the roster (a removed
 *  `claude-4` whose "doing" ack stayed) is reported once and not shown. No roster yet (the list did not load): the
 *  room as it is. */
export function rosterRoom<
  R extends {
    acks?: readonly Named[];
    receipts?: readonly Named[];
    messages?: readonly {
      agent_id?: string | null;
      agent_name?: string | null;
      agent_kind?: string | null;
    }[];
  },
>(
  room: R,
  roster: readonly RosterAgent[] | undefined,
  report: (row: Named) => void = () => {},
): R {
  if (!roster) return room;
  const names = rosterNames(roster);
  const renamed = <T extends { agent_id?: string | null }>(
    row: T,
    key: "name" | "agent_name",
  ): T => {
    const name = row.agent_id ? names.get(row.agent_id) : undefined;
    const now = (row as Record<string, unknown>)[key];
    return name && now && now !== name && now !== `@${name}`
      ? { ...row, [key]: name }
      : row;
  };
  const keep = <T extends Named>(rows: readonly T[] | undefined) => {
    if (!rows) return rows;
    let changed = false;
    const out = rows.flatMap((row) => {
      if (row.status !== "dismissed" && !inRoster(roster, row)) {
        report(row);
        changed = true;
        return [];
      }
      const next = renamed(row, "name");
      if (next !== row) changed = true;
      return [next];
    });
    return changed ? out : rows;
  };
  const messages =
    room.messages &&
    (() => {
      let changed = false;
      const out = room.messages!.map((m) => {
        // A webhook's line keeps the name it was posted with (the name a person gave the webhook). The roster has
        // only the bot's @name, a lowercase handle made from that name (src/hooks.ts slug), not a name to show.
        if (m.agent_kind === WEBHOOK_KIND) return m;
        const next = renamed(m, "agent_name");
        if (next !== m) changed = true;
        return next;
      });
      return changed ? out : room.messages;
    })();
  const acks = keep(room.acks),
    receipts = keep(room.receipts);
  return acks === room.acks &&
    receipts === room.receipts &&
    messages === room.messages
    ? room
    : { ...room, acks, receipts, messages };
}
