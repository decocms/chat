// The runner's reconcile (owner, Dec 2026: "the server asks the CLI, and the CLI only accepts what the server asks"). The
// server sends the machine's desired list (src/desiredState.ts); this pure function compares it with the live terminals
// of herdr-core and says what to do. Nothing local decides what runs: no cached seat, no adopted terminal, no room
// list. A terminal is the runner's when its name starts with `dc-` (this runner, labels deco-chat.agent and
// deco-chat.epoch) or `vb-` (an older runner, no agent id). Every other terminal (a Claude the person opened by hand)
// is never touched.

/** One agent that must run on this machine, as the server sends it. */
export type DesiredAgent = {
  agent_id: string;
  room_id: string;
  title: string;
  name: string;
  kind: "claude" | "codex";
  machine: string;
  token: string;
  epoch: number;
  session: string | null;
  /** Its own session waits on its room now (the server's "ouvindo"). */
  listening?: boolean;
};

/** A live terminal of herdr-core, with the labels the runner gave it. */
export type LiveTerminal = {
  address: string;
  name?: string | null;
  /** deco-chat.agent: the agent it was opened for. */
  agent_id?: string | null;
  /** deco-chat.epoch: the launch epoch it was opened with. */
  epoch?: number | null;
  /** deco-chat.room (also an older runner's label). */
  room?: string | null;
};

export type Action =
  /** No live terminal for this agent: open one. */
  | { do: "open"; agent: DesiredAgent; why: string }
  /** Its terminal is of an older launch, or has no agent id: close it; the next pass opens the agent again. */
  | { do: "reopen"; agent: DesiredAgent; terminal: LiveTerminal; why: string }
  /** A terminal of the runner whose agent is not desired here: close it. */
  | { do: "close"; terminal: LiveTerminal; why: string }
  /** It runs as desired. */
  | { do: "keep"; agent: DesiredAgent; terminal: LiveTerminal };

/** The runner's own terminals: this runner's (`dc-`) and an older runner's (`vb-`). */
export const ownTerminal = (t: Pick<LiveTerminal, "name">) => /^(dc|vb)-/.test(t.name ?? "");

/** The name of an agent's terminal: unique among live terminals (≤ 32 characters), per agent and launch. */
export const terminalName = (agent: string, epoch: number) => `dc-${agent.replace(/^a_/, "").slice(0, 20)}-${epoch}`.slice(0, 32);

/** What to do so that this machine runs exactly `desired`. `machine`: this machine's id (an entry of another machine is
 *  ignored). Closes come first, then reopens, then opens; keeps last. */
export function reconcile(machine: string, desired: DesiredAgent[], terminals: LiveTerminal[]): Action[] {
  const want = new Map<string, DesiredAgent>();
  for (const d of desired) if (d.machine === machine && !want.has(d.agent_id)) want.set(d.agent_id, d);
  const mine = terminals.filter(ownTerminal);
  const closes: Action[] = [],
    reopens: Action[] = [],
    opens: Action[] = [],
    keeps: Action[] = [];
  const served = new Set<string>();
  // Terminals with an agent id: kept (one per agent, its current epoch), reopened (an older epoch) or closed.
  for (const t of mine) {
    if (!t.agent_id) continue;
    const d = want.get(t.agent_id);
    if (!d) {
      closes.push({ do: "close", terminal: t, why: "its agent is not desired on this machine (switched off, removed or moved)" });
      continue;
    }
    if ((t.epoch ?? -1) !== d.epoch) {
      reopens.push({ do: "reopen", agent: d, terminal: t, why: `it was opened for launch ${t.epoch ?? "?"}, the server wants launch ${d.epoch}` });
      served.add(d.agent_id); // not opened again until this one is gone
      continue;
    }
    if (served.has(d.agent_id)) {
      closes.push({ do: "close", terminal: t, why: "a second terminal of the same agent" });
      continue;
    }
    served.add(d.agent_id);
    keeps.push({ do: "keep", agent: d, terminal: t });
  }
  // Terminals of an older runner (no agent id): reopened for the desired agent of their room, else closed.
  for (const t of mine) {
    if (t.agent_id) continue;
    const d = [...want.values()].find((x) => x.room_id === t.room && !served.has(x.agent_id));
    if (d) {
      reopens.push({ do: "reopen", agent: d, terminal: t, why: "it has no agent id (an older runner opened it)" });
      served.add(d.agent_id);
    } else closes.push({ do: "close", terminal: t, why: "it has no agent id and no agent is desired in its room" });
  }
  for (const d of want.values()) if (!served.has(d.agent_id)) opens.push({ do: "open", agent: d, why: "desired and not running" });
  return [...closes, ...reopens, ...opens, ...keeps];
}
