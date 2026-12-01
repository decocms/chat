// Every @name you can call in a room, one row per name (Gimenes #6546). The server sends these rows in
// GET /api/books/:id/agents (`callable`), and the app's list, footer, count and @ list read only them, so they agree.
import { baseName } from "./agentNames";
import type { AgentsResult, CallableAgent } from "./schemas";

type Input = Pick<AgentsResult, "sandboxes" | "agents"> &
  Partial<Pick<AgentsResult, "personas" | "machines">>;

const sandboxMachine = (id: string) => `sb_${id}`;

/**
 * - Your agents (personas): every one, with or without a process. `on` is its switch here; `listening` is on and one
 *   of its processes waits on this room.
 * - Your sessions opened by hand (a process with a name and no agent), only while they listen here: a session that
 *   stopped is no name you can call. `on` is its delivery switch.
 * - The room's sandboxes: yours with their switch and process; another person's are on while their VM runs.
 * A name already taken by an earlier row is skipped (a sandbox's process is not listed again as a session).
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
  for (const p of data.personas ?? []) {
    const process = live((a) => a.persona === p.id);
    add({
      id: p.id,
      name: p.name,
      email: me,
      source: "agent",
      kind: p.kind,
      machine: p.machine,
      process: process?.id ?? null,
      on: p.on,
      listening: p.on && !!process,
      context: process?.context ?? null,
    });
  }
  for (const a of mine)
    if (a.name && a.listening && !a.persona && !a.machine?.startsWith("sb_")) {
      const on = a.delivery !== false;
      add({
        id: a.id!,
        name: a.name,
        email: me,
        source: "session",
        kind: baseName(a.client),
        machine: a.machine ?? null,
        process: a.id!,
        on,
        listening: on,
        context: a.context,
      });
    }
  return rows;
}
