// The runner's reconcile (owner, Dec 2026: "the server asks the CLI, and the CLI only accepts what the server asks"). The
// server sends the machine's desired list (src/desiredState.ts); this pure function compares it with the live terminals
// of herdr-core and says what to do. Nothing local decides what runs: no cached seat, no adopted terminal, no room
// list. A terminal is the runner's when it is on this machine (no host in its address) and its name starts with `dc-`
// (this runner, labels deco-chat.agent and deco-chat.epoch) or `vb-` (an older runner, no agent id). Every other
// terminal (a Claude the person opened by hand, a terminal of another machine) is never touched. An agent of the server's kill list (its person removed it) has its terminal killed at once, not
// closed with /exit as an agent switched off.

import type { RunnerSnapshot } from "./runnerDesired";
import type { ReconcilePermission } from "./runnerOwnership";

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

/** Process identity from the terminal backend, independent of its address, name and labels. */
type TerminalObservation = {
  terminal: LiveTerminal;
  incarnation: object | null;
};

/** A claim comes from the supervisor that opened the process. An inventory read cannot create one. */
type TerminalClaim = {
  supervisor: object;
  incarnation: object;
  scopeKey: string;
  machine: string;
  agentId: string;
  room: string;
  epoch: number;
  desiredGeneration: number;
  desiredRevision: number;
};

/** The runtime handoff must prove exclusion of the old runner and supply a complete inventory. */
export type RunnerHandoff = Readonly<{
  supervisor: object;
  scopeKey: string;
  machine: string;
  permission: ReconcilePermission | null;
  terminals: readonly TerminalObservation[] | null;
  claims: ReadonlyMap<string, TerminalClaim>;
}>;

type RunnerPass =
  | {
      mode: "legacy";
      machine: string;
      agents: DesiredAgent[];
      terminals: LiveTerminal[];
      kill: KillAgent[];
      relocate: ReadonlySet<string>;
    }
  | {
      mode: "supervised";
      snapshot: RunnerSnapshot | null;
      current: () => RunnerSnapshot | null;
      inventory: RunnerHandoff | null;
      currentHandoff: () => RunnerHandoff | null;
    };

/** The runner's decision, before any terminal operation. Supervised plans have no executor in the pilot. */
export function runnerActions(pass: RunnerPass): Action[] {
  if (pass.mode === "legacy")
    return reconcile(
      pass.machine,
      pass.agents,
      pass.terminals,
      pass.kill,
      pass.relocate,
    );

  const { snapshot, inventory } = pass;
  if (
    !snapshot ||
    snapshot !== pass.current() ||
    !inventory ||
    inventory !== pass.currentHandoff() ||
    snapshot.scopeKey !== inventory.scopeKey ||
    snapshot.machine !== inventory.machine ||
    !inventory.permission?.("hub", snapshot.scopeKey) ||
    !inventory.terminals
  )
    return [];

  const desired = new Map(
    snapshot.agents.map((agent) => [agent.agent_id, agent]),
  );
  const removals = new Map(
    snapshot.kill.map((agent) => [agent.agent_id, agent]),
  );
  const owned: LiveTerminal[] = [];
  const addresses = new Set<string>();
  const unknownRooms = new Set<string>();
  for (const { terminal, incarnation } of inventory.terminals) {
    const { address, agent_id: id, epoch } = terminal;
    if (!address || addresses.has(address)) return [];
    addresses.add(address);
    const claim = inventory.claims.get(address);
    if (!claim) {
      // A terminal from an older runner or one that claims a managed id may
      // still be running that agent. Do not adopt it or start a duplicate.
      if (
        ownTerminal(terminal) ||
        (id && (desired.has(id) || removals.has(id)))
      )
        return [];
      if (!id && terminal.room) unknownRooms.add(terminal.room);
      continue;
    }
    if (
      !incarnation ||
      incarnation !== claim.incarnation ||
      claim.supervisor !== inventory.supervisor ||
      claim.scopeKey !== snapshot.scopeKey ||
      claim.machine !== snapshot.machine ||
      !Number.isSafeInteger(claim.desiredGeneration) ||
      claim.desiredGeneration < 1 ||
      !Number.isSafeInteger(claim.desiredRevision) ||
      claim.desiredRevision < 1 ||
      claim.desiredGeneration > snapshot.generation ||
      claim.desiredRevision > snapshot.revision ||
      !ownTerminal(terminal) ||
      claim.agentId !== id ||
      claim.epoch !== epoch ||
      !Number.isSafeInteger(claim.epoch) ||
      claim.epoch < 0 ||
      claim.room !== terminal.room
    )
      return [];
    const agent = desired.get(claim.agentId);
    const removal = removals.get(claim.agentId);
    if (agent && (agent.epoch < claim.epoch || agent.room_id !== claim.room))
      return [];
    if (removal && removal.epoch !== claim.epoch) return [];
    owned.push(terminal);
  }
  // An unidentified session in the room can still be the desired one. Terminal absence also cannot prove that a
  // process outside the inventory is gone.
  return reconcile(snapshot.machine, [...snapshot.agents], owned, [
    ...snapshot.kill,
  ]).filter(
    (action) =>
      action.do !== "gone" &&
      (action.do !== "open" || !unknownRooms.has(action.agent.room_id)),
  );
}

/** What to do so that this machine runs exactly `desired`. `machine`: this machine's id (an entry of another machine is
 *  ignored). `kill`: the agents its person removed: their terminals are killed, not closed (an agent in both lists is
 *  desired: the list wins). `relocate`: terminals whose room's folder its person changed in the app (the runner's
 *  POST /folder with restart): reopened like a terminal of an older launch, so the next pass opens them in the new folder.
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
      reopens.push({ do: "reopen", agent: d, terminal: t, why: "its room's folder changed in the app" });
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
