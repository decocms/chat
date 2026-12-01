// Every @name you can call in a room, one row per name (Gimenes #6546). The server sends these rows in
// GET /api/books/:id/agents (`callable`), and the app's list, footer, count and @ list read only them, so they agree.
import { baseName } from "./agentNames";
import type { AgentsResult, CallableAgent } from "./schemas";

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
