// The runner's reconcile (owner, Dec 2026: "the server asks the CLI, and the CLI only accepts what the server asks"). The
// server sends the machine's desired list (src/desiredState.ts); this pure function compares it with the live terminals
// of herdr-core and says what to do. Nothing local decides what runs: no cached seat, no adopted terminal, no room
// list. A terminal is the runner's when it is on this machine (no host in its address) and its name starts with `dc-`
// (this runner, labels deco-chat.agent and deco-chat.epoch) or `vb-` (an older runner, no agent id). Every other
// terminal (a Claude the person opened by hand, a terminal of another machine) is never touched. An agent of the server's kill list (its person removed it) has its terminal killed at once, not
// closed with /exit as an agent switched off.

import type { ClientKind } from "./clientSession";

/** One agent that must run on this machine, as the server sends it. */
export type DesiredAgent = {
  agent_id: string;
  room_id: string;
  title: string;
  name: string;
  kind: ClientKind;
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
  /** deco-chat.profile: the Claude Code profile it was opened with (cli/claudeProfile.ts). None: ~/.claude. */
  profile?: string | null;
  /** deco-chat.session: the OpenCode session it shows. The session runs in OpenCode's service, not in the terminal. */
  session?: string | null;
};

export type Action =
  /** No live terminal for this agent: open one. */
  | { do: "open"; agent: DesiredAgent; why: string }
  /** Its terminal is of an older launch, or has no agent id: close it; the next pass opens the agent again. */
  | { do: "reopen"; agent: DesiredAgent; terminal: LiveTerminal; why: string }
  /** A terminal of the runner whose agent is not desired here: close it (/exit, so its conversation is kept). */
  | { do: "close"; terminal: LiveTerminal; why: string }
  /** A terminal of an agent its person removed (the server's kill list): kill its process tree now (SIGTERM, then
   *  SIGKILL after a grace: cli/killTree.ts), not the gentle /exit. */
  | { do: "kill"; agent_id: string; epoch: number; terminal: LiveTerminal; why: string }
  /** An agent of the kill list with no live terminal here: it is gone, report it so. */
  | { do: "gone"; agent_id: string; epoch: number }
  /** It runs as desired. */
  | { do: "keep"; agent: DesiredAgent; terminal: LiveTerminal };

/** The runner's own terminals: this runner's (`dc-`) and an older runner's (`vb-`), on this machine only. A Herdr that
 *  is connected to another machine (herdr-core over ssh) lists that machine's terminals too, with the host in the
 *  address (`bugmachine/t6v3`) and the same `dc-` names: they belong to that machine's runner. If this runner closed
 *  them, that runner opened them again, without end. */
export const ownTerminal = (t: Pick<LiveTerminal, "name" | "address">) => !t.address.includes("/") && /^(dc|vb)-/.test(t.name ?? "");

/** The name of an agent's terminal: unique among live terminals (≤ 32 characters), per agent and launch. */
export const terminalName = (agent: string, epoch: number) => `dc-${agent.replace(/^a_/, "").slice(0, 20)}-${epoch}`.slice(0, 32);

/** A removed agent that the runner must kill (src/desiredState.ts killFor). */
export type KillAgent = { agent_id: string; epoch: number };

/** What to do so that this machine runs exactly `desired`. `machine`: this machine's id (an entry of another machine is
 *  ignored). `kill`: the agents its person removed: their terminals are killed, not closed (an agent in both lists is
 *  desired: the list wins). `relocate`: terminals whose room's folder or Claude Code profile its person changed in the app (the
 *  runner's POST /folder with restart): reopened like a terminal of an older launch, so the next pass opens them with it.
 *  It changes where an agent runs, never which agents run. Kills come first, then closes, reopens and opens; keeps last. */
export function reconcile(
  machine: string,
  desired: DesiredAgent[],
  terminals: LiveTerminal[],
  kill: KillAgent[] = [],
  relocate: ReadonlySet<string> = new Set(),
): Action[] {
  const want = new Map<string, DesiredAgent>();
  for (const d of desired) if (d.machine === machine && !want.has(d.agent_id)) want.set(d.agent_id, d);
  const desiredByName = new Map([...want.values()].map((d) => [terminalName(d.agent_id, d.epoch), d]));
  const mine = terminals.filter(ownTerminal).map((t) => {
    if (t.agent_id || !t.name) return t;
    // A failed label read can leave a live terminal with only its generated name.
    const d = desiredByName.get(t.name);
    if (!d || (t.epoch != null && t.epoch !== d.epoch) || (t.room && t.room !== d.room_id)) return t;
    return { ...t, agent_id: d.agent_id, epoch: d.epoch, room: d.room_id };
  });
  const killing = new Map<string, KillAgent>();
  for (const k of kill) if (!want.has(k.agent_id)) killing.set(k.agent_id, k);
  const kills: Action[] = [],
    closes: Action[] = [],
    reopens: Action[] = [],
    opens: Action[] = [],
    keeps: Action[] = [];
  const served = new Set<string>();
  // Terminals with an agent id: kept (one per agent, its current epoch), reopened (an older epoch) or closed.
  for (const t of mine) {
    if (!t.agent_id) continue;
    const d = want.get(t.agent_id);
    const k = killing.get(t.agent_id);
    if (!d && k) {
      kills.push({ do: "kill", agent_id: k.agent_id, epoch: k.epoch, terminal: t, why: "its agent was removed" });
      continue;
    }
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
    if (relocate.has(t.address)) {
      reopens.push({ do: "reopen", agent: d, terminal: t, why: "its room's folder or Claude Code profile changed in the app" });
      continue;
    }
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
  // Gone only when nothing of it can still run here: an older runner's terminal (no agent id) that is closing now may be
  // its terminal, so the report waits until that one is gone too.
  const legacyClosing = closes.some((a) => a.do === "close" && !a.terminal.agent_id);
  const gone: Action[] = [...killing.values()]
    .filter((k) => !legacyClosing && !mine.some((t) => t.agent_id === k.agent_id))
    .map((k) => ({ do: "gone", agent_id: k.agent_id, epoch: k.epoch }));
  return [...kills, ...gone, ...closes, ...reopens, ...opens, ...keeps];
}
