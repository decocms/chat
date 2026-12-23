// The hub keeps desired state in memory. A missing snapshot is different from
// an authenticated list with no agents. Never carry work across a connection
// or login change, and never use a delayed HTTP answer over a newer WS frame.
import { createHash } from "node:crypto";
import {
  runnerActions,
  type DesiredAgent,
  type KillAgent,
  type RunnerHandoff,
} from "./reconcile";
import { runnerScopeKey, type RunnerScope } from "./runnerPilot";

type Source = "ws" | "http";
export type RunnerSnapshot = Readonly<{
  source: Source;
  expiresAt: number;
  scopeKey: string;
  machine: string;
  generation: number;
  revision: number;
  agents: readonly Readonly<DesiredAgent>[];
  kill: readonly Readonly<KillAgent>[];
}>;

type Ticket = Readonly<{
  key: string;
  source: Source;
  generation: number;
  read: number;
  expiresAt: number;
  machines: readonly [string, string];
}>;

const CHECK_IN_INTERVAL_MS = 4 * 60_000;

export function runnerDesired(
  currentKey: () => string | null,
  now = () => performance.now(),
) {
  let key: string | null = null;
  let generation = 0;
  let read = 0;
  let revision = 0;
  let ws: RunnerSnapshot | null = null;
  let http: RunnerSnapshot | null = null;
  let wsTicket: Ticket | null = null;
  let httpTicket: Ticket | null = null;
  const epochs = new Map<string, number>();

  const reset = () => {
    generation++;
    ws = http = null;
    wsTicket = httpTicket = null;
  };
  const sync = () => {
    const current = currentKey();
    if (key !== current) {
      key = current;
      epochs.clear();
      reset();
    }
    return key;
  };
  const valid = (ticket: Ticket) =>
    sync() === ticket.key &&
    generation === ticket.generation &&
    ticket === (ticket.source === "ws" ? wsTicket : httpTicket);
  const current = () => {
    if (!sync()) return null;
    // Only the HTTP fallback expires on a timer. The socket owner resets the
    // generation on close and reconnect.
    return ws ?? (http && now() < http.expiresAt ? http : null);
  };

  return {
    reset,
    sync,
    begin(scope: RunnerScope | null, source: Source): Ticket | null {
      const expected = runnerScopeKey(scope);
      if (!scope || !expected || expected !== sync()) return null;
      if (source === "ws") reset();
      // The server uses src/ownSession.ts when the raw machine id is registered to another account.
      const remapped = createHash("sha256")
        .update(`${scope.machine}|${scope.account}`)
        .digest("hex")
        .slice(0, 32);
      const ticket: Ticket = Object.freeze({
        key: expected,
        source,
        generation,
        read: ++read,
        expiresAt: now() + CHECK_IN_INTERVAL_MS,
        machines: Object.freeze([scope.machine, `m_${remapped}`] as const),
      });
      if (source === "ws") wsTicket = ticket;
      else {
        httpTicket = ticket;
        http = null;
      }
      return ticket;
    },
    publish(ticket: Ticket | null, frame: unknown) {
      if (!ticket || !valid(ticket)) return;
      const { source } = ticket;
      if (source === "http") {
        httpTicket = null;
        if (ticket.read !== read || ws || now() >= ticket.expiresAt) return;
      }
      const list = parseFrame(frame, ticket.machines);
      const launches = list && [...list.agents, ...list.kill];
      const snapshot =
        list &&
        launches?.every(
          ({ agent_id, epoch }) => epoch >= (epochs.get(agent_id) ?? 0),
        )
          ? Object.freeze({
              source,
              expiresAt: ticket.expiresAt,
              scopeKey: ticket.key,
              machine: list.machine,
              generation,
              revision: ++revision,
              agents: Object.freeze(
                list.agents.map((agent) => Object.freeze({ ...agent })),
              ),
              kill: Object.freeze(
                list.kill.map((agent) => Object.freeze({ ...agent })),
              ),
            })
          : null;
      if (snapshot && launches)
        for (const { agent_id, epoch } of launches) epochs.set(agent_id, epoch);
      if (source === "ws") {
        ws = snapshot;
        http = null;
        read++;
      } else http = snapshot;
    },
    current,
    plan(
      snapshot: RunnerSnapshot | null,
      inventory: RunnerHandoff | null,
      currentHandoff: () => RunnerHandoff | null,
    ) {
      return runnerActions({
        mode: "supervised",
        snapshot,
        current,
        inventory,
        currentHandoff,
      });
    },
  };
}

const agentId = /^a_[a-f0-9]{32}$/;

function parseFrame(frame: unknown, machines: readonly string[]) {
  const { machine, agents, kill } = (frame ?? {}) as {
    machine?: string;
    agents?: DesiredAgent[];
    kill?: KillAgent[];
  };
  if (typeof machine !== "string" || !machines.includes(machine)) return null;
  if (
    !Array.isArray(agents) ||
    agents.some(
      (a) =>
        !a ||
        a.machine !== machine ||
        typeof a.agent_id !== "string" ||
        !agentId.test(a.agent_id) ||
        !Number.isSafeInteger(a.epoch) ||
        a.epoch < 0 ||
        typeof a.room_id !== "string" ||
        !a.room_id ||
        typeof a.title !== "string" ||
        typeof a.name !== "string" ||
        typeof a.token !== "string" ||
        !a.token.startsWith(`${a.agent_id}:`) ||
        a.token.length <= a.agent_id.length + 1 ||
        (a.session !== null && typeof a.session !== "string") ||
        (a.listening !== undefined && typeof a.listening !== "boolean") ||
        (a.kind !== "claude" && a.kind !== "codex"),
    )
  )
    return null;
  if (
    kill !== undefined &&
    (!Array.isArray(kill) ||
      kill.some(
        (a) =>
          !a ||
          typeof a.agent_id !== "string" ||
          !agentId.test(a.agent_id) ||
          !Number.isSafeInteger(a.epoch) ||
          a.epoch < 0,
      ))
  )
    return null;
  const removals = kill ?? [];
  const ids = [...agents, ...removals].map((entry) => entry.agent_id);
  if (new Set(ids).size !== ids.length) return null;
  return { machine, agents, kill: removals };
}

/** Only the successful machine-scoped check-in includes the server's machine id. */
export function checkInDesiredFrame(text: string, id: unknown) {
  try {
    const rpc = JSON.parse(text);
    if (rpc.id !== id || rpc.error || rpc.result?.isError) return null;
    const item = rpc.result?.content?.[0];
    if (item?.type !== "text") return null;
    const payload: unknown = item.text; // raw-text: this MCP tool returns a machine snapshot as JSON
    if (typeof payload !== "string") return null;
    const { desired_machine, desired, kill } = JSON.parse(payload);
    return { machine: desired_machine, agents: desired, kill };
  } catch {
    return null;
  }
}
