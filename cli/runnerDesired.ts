// The hub keeps desired state in memory. A missing snapshot is different from
// an authenticated list with no agents. Never carry work across a connection
// or login change, and never use a delayed HTTP answer over a newer WS frame.
import { createHash } from "node:crypto";
import type { DesiredAgent, KillAgent } from "./reconcile";
import { runnerScopeKey, type RunnerScope } from "./runnerPilot";

type Source = "ws" | "http";
type Snapshot = {
  source: Source;
  expiresAt: number;
  agents: DesiredAgent[];
  kill: KillAgent[];
};

type Ticket = {
  key: string;
  source: Source;
  generation: number;
  read: number;
  expiresAt: number;
  machines: [string, string];
};

const CHECK_IN_INTERVAL_MS = 4 * 60_000;

export function runnerDesired(
  currentKey: () => string | null,
  now = () => performance.now(),
) {
  let key: string | null = null;
  let generation = 0;
  let read = 0;
  let ws: Snapshot | null = null;
  let http: Snapshot | null = null;

  const reset = () => {
    generation++;
    ws = http = null;
  };
  const sync = () => {
    const current = currentKey();
    if (key !== current) {
      key = current;
      reset();
    }
    return key;
  };
  const valid = (ticket: Ticket) =>
    sync() === ticket.key && generation === ticket.generation;

  return {
    reset,
    sync,
    begin(scope: RunnerScope | null, source: Source): Ticket | null {
      const expected = runnerScopeKey(scope);
      if (!scope || !expected || expected !== sync()) return null;
      // The server uses src/ownSession.ts when the raw machine id is registered to another account.
      const remapped = createHash("sha256")
        .update(`${scope.machine}|${scope.account}`)
        .digest("hex")
        .slice(0, 32);
      if (source === "http") http = null;
      return {
        key: expected,
        source,
        generation,
        read: ++read,
        expiresAt: now() + CHECK_IN_INTERVAL_MS,
        machines: [scope.machine, `m_${remapped}`],
      };
    },
    publish(ticket: Ticket | null, frame: unknown) {
      if (!ticket || !valid(ticket)) return;
      const { source } = ticket;
      if (source === "http" && (ticket.read !== read || ws)) return;
      const list = parseFrame(frame, ticket.machines);
      const snapshot = list
        ? { ...list, source, expiresAt: ticket.expiresAt }
        : null;
      if (source === "ws") {
        ws = snapshot;
        http = null;
        read++;
      } else http = snapshot;
    },
    current() {
      if (!sync()) return null;
      // An HTTP check-in is a point-in-time fallback. Legacy check-ins recur
      // every four minutes. Never extend a fallback after a failed check-in.
      return ws ?? (http && now() < http.expiresAt ? http : null);
    },
  };
}

const agentId = /^a_[a-f0-9]{32}$/;

function parseFrame(frame: unknown, machines: string[]) {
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
        !agentId.test(a.agent_id) ||
        !Number.isSafeInteger(a.epoch) ||
        typeof a.room_id !== "string" ||
        typeof a.title !== "string" ||
        typeof a.name !== "string" ||
        typeof a.token !== "string" ||
        (a.kind !== "claude" && a.kind !== "codex"),
    )
  )
    return null;
  if (
    kill !== undefined &&
    (!Array.isArray(kill) ||
      kill.some(
        (a) =>
          !a || !agentId.test(a.agent_id) || !Number.isSafeInteger(a.epoch),
      ))
  )
    return null;
  return { agents, kill: kill ?? [] };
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
