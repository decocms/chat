// The runner's reconcile (owner, Dec 2026: "the server asks the CLI, and the CLI only accepts what the server asks"). The
// server sends the machine's desired list (src/desiredState.ts); this pure function compares it with the live terminals
// of herdr-core and says what to do. Nothing local decides what runs: no cached seat, no adopted terminal, no room
// list. A terminal is the runner's when it is on this machine (no host in its address) and its name has a form that only
// a runner writes (ownTerminal; its labels are deco-chat.agent and deco-chat.epoch, a `vb-` one has no agent id). Every other
// terminal (a Claude the person opened by hand, a terminal of another machine) is never touched. An agent of the server's kill list (its person removed it) has its terminal killed at once, not
// closed with /exit as an agent switched off.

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
  /** deco-chat.profile: the Claude Code profile it was opened with (cli/claudeProfile.ts). None: ~/.claude. */
  profile?: string | null;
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

/** The end of a terminal's name: the launch epoch, then 10 of the 32 random hex characters of the agent's id (40 bits:
 *  for 100 agents on one machine, about 1 chance in 200 million that two have the same). The hex is last and has a
 *  fixed length, so a name that something cut or added to does not match. */
const nameKey = (agent: string, epoch: number) => `${epoch}-dc${agent.replace(/^a_/, "").slice(0, 10)}`;

/** The nameKey in a live terminal's name, or null when this runner did not write the name. It does not use the room's
 *  part, because a person can rename the room. An older CLI (from 1.10.10) wrote `dc-<20 hex of the agent id>-<epoch>`. */
const keyOf = (name: string): string | null => {
  const old = /^dc-([a-f0-9]{10})[a-f0-9]{10}-(\d+)$/.exec(name);
  return old ? `${old[2]}-dc${old[1]}` : (/^[a-z0-9][a-z0-9-]*-(\d+-dc[a-f0-9]{10})$/.exec(name)?.[1] ?? null);
};

/** The room in the name that a runner before 1.10.10 wrote (`vb-<room id>`, with 8 hex for a second agent), else null. */
export const legacyRoom = (name: string | null | undefined): string | null =>
  /^vb-([a-f0-9]{12})(?:-[a-f0-9]{8})?$/.exec(name ?? "")?.[1] ?? null;

/** The runner's own terminals, known by the full form of the name (labels can be unreadable), on this machine only. The
 *  start of the name is not enough: it is the room's name, and a person can give any name to a terminal. A Herdr that
 *  is connected to another machine (herdr-core over ssh) lists that machine's terminals too, with the host in the
 *  address (`bugmachine/t6v3`) and names of the same form: they belong to that machine's runner. If this runner closed
 *  them, that runner opened them again, without end. */
export const ownTerminal = (t: Pick<LiveTerminal, "name" | "address">) =>
  !t.address.includes("/") && (!!keyOf(t.name ?? "") || !!legacyRoom(t.name));

/** The name of an agent's terminal: `<room>-<epoch>-dc<10 hex of the agent id>`, unique per agent and launch. herdr-core
 *  accepts 1-32 of `a-z 0-9 - _ .`, with a letter or digit first. A person writes the room's name, so only a-z and 0-9
 *  of it stay (`ã` is `a`, all others are `-`), cut to the space that is left. `room`: nothing of it stays. */
export const terminalName = (title: string, agent: string, epoch: number) => {
  const end = `-${nameKey(agent, epoch)}`;
  const room = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 32 - end.length)
    .replace(/-$/, "");
  return `${room || "room"}${end}`;
};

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
  const desiredByName = new Map([...want.values()].map((d) => [nameKey(d.agent_id, d.epoch), d]));
  const mine = terminals.filter(ownTerminal).map((t) => {
    if (t.agent_id || !t.name) return t;
    // A failed label read can leave a live terminal with only its generated name.
    const d = desiredByName.get(keyOf(t.name) ?? "");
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
