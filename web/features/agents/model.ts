import { callableRows } from "../../../shared/callable";
import type {
  AgentGrantsResult,
  AgentsResult,
  RoomAgentRow,
} from "../../../shared/schemas";
import type { Room } from "../../../shared/room";
import { messageById, permissionAsk } from "../chat/privacy";
import type { Wait } from "../home/model";
import { planPace, USAGE_STALE, type PlanPace } from "./planPace";
export type AgentPhase = "idle" | "pending" | "error" | "unconfirmed";
export const CONNECT_POLL = 4000,
  CONNECT_POLL_LIMIT = 150,
  RUNNER_TTL = 20_000;
export const SANDBOX_POLL = 5000,
  AGENT_REQUEST_TIMEOUT = 20_000,
  SETUP_TIMEOUT = 300_000;
/** The line a person pastes into their own agent to bring it to this room: public/llms.txt has the steps ("Adicionar
 *  agent", Gimenes, thread 0d4fa0f9 msg 11305). */
export const connectPrompt = (origin: string, roomId?: string) =>
  `Read ${origin}/llms.txt and set up deco.chat for this project.${roomId ? ` Room: ${origin}/b/${roomId}` : ""}`;
/** Every @name you call in this room, one row per name (shared/callable.ts, Gimenes #6546). The server sends it; an
 *  answer from an older server (or a test) gets the same rows from the same function. */
export const callableOf = (
  data: Pick<AgentsResult, "sandboxes" | "agents"> &
    Partial<Pick<AgentsResult, "mine" | "machines" | "callable">>,
  me: string,
) => data.callable ?? callableRows(data, me);
/** The composer's @ list: every row that is on, so `@claude` shows even when only its claude-3 process listens. A row
 *  switched off here (the list shows it grey with its switch off) is no name you can call, so @ does not offer it. */
export const callableAgents = (
  data: Parameters<typeof callableOf>[0],
  me: string,
) =>
  callableOf(data, me).flatMap((row) =>
    row.on
      ? [
          {
            name: row.name,
            email: row.email,
            sandbox: row.source === "sandbox",
            kind: row.kind,
            // Its `a_` id: a pick from the @ list sends it (refs plan, item 10). A sandbox has none.
            ...(row.source === "agent" ? { agent_id: row.id } : {}),
          },
        ]
      : [],
  );
/** Your names that listen here now (switch on, a process waiting), as their processes: one per name, so an agent with
 *  two Claudes open counts once. The footer, ✻ and banners read this. */
export function liveAgents(data: AgentsResult | null, me: string) {
  if (!data) return [];
  return callableOf(data, me).flatMap((row) => {
    if (row.email !== me || !row.listening) return [];
    const process = data.agents.find((agent) => agent.id === row.process);
    return process ? [process] : [];
  });
}
export function grantGroups(result: AgentGrantsResult, now: number) {
  const groups = new Map<
    string,
    { grant: AgentGrantsResult["agents"][number]; stale: boolean }[]
  >();
  for (const grant of result.agents) {
    const rows = groups.get(grant.client) ?? [];
    rows.push({
      grant,
      stale: now - (grant.used_at ?? grant.connected_at) > 14 * 864e5,
    });
    groups.set(grant.client, rows);
  }
  return [...groups].map(([client, rows]) => ({
    client,
    rows: rows.sort(
      (a, b) =>
        (b.grant.used_at ?? b.grant.connected_at) -
        (a.grant.used_at ?? a.grant.connected_at),
    ),
  }));
}
export function agentQueue(room: Room, now: number) {
  const messages = [...room.messages, ...(room.origins ?? [])],
    seen = new Set<number>(),
    // Your acks by message, read once: not all the acks of the room for each message.
    mine = new Map<number, Set<string>>();
  for (const ack of room.acks ?? [])
    if (ack.email === room.me)
      mine.set(ack.msg_id, (mine.get(ack.msg_id) ?? new Set()).add(ack.status));
  return messages
    .filter((message) => {
      if (seen.has(message.id)) return false;
      seen.add(message.id);
      if (
        message.author !== room.me ||
        message.kind ||
        message.answers_ask ||
        !message.text ||
        message.ts <= now - 48 * 3600e3
      )
        return false;
      const parent = message.reply_to
        ? messageById(room, message.reply_to)
        : undefined;
      return !(parent && permissionAsk(parent));
    })
    .map((message) => {
      const statuses = mine.get(message.id);
      const phase =
        statuses?.has("done") ||
        statuses?.has("idle") ||
        statuses?.has("dismissed")
          ? null
          : statuses?.has("blocked")
            ? "blocked"
            : statuses?.has("doing")
              ? "doing"
              : "queued";
      return { message, phase };
    })
    .filter((item) => item.phase !== null);
}
/** Where your agents stand here, from the room's list (shared/callable.ts) so the header agrees with it: `on` when
 *  one of your rows is switched on, `live` when one listens, `around` when a process of a row that is on was seen in
 *  the last 30 minutes (working, not waiting). `switched` is the room's own switch ("Ligar Claude"), for its toggle. */
export function agentPresence(
  data: AgentsResult | null,
  account: string,
  now: number,
) {
  const mine = data?.agents.filter((agent) => agent.email === account) ?? [],
    rows = data
      ? callableOf(data, account).filter((row) => row.email === account)
      : [],
    on = rows.some((row) => row.on),
    live = liveAgents(data, account).length > 0;
  /** The row a process is of: its agent, its sandbox, or itself (a session opened by hand). */
  const rowOf = (agent: (typeof mine)[number]) =>
    rows.find((row) =>
      agent.machine?.startsWith("sb_")
        ? row.source === "sandbox" && row.machine === agent.machine
        : agent.agent
          ? row.source === "agent" && row.id === agent.agent
          : row.process === agent.id,
    );
  // A session opened by hand that is working is no row (the list has only the ones that listen): its own switch says.
  const onProcess = (agent: (typeof mine)[number]) => {
    const row = rowOf(agent);
    return row
      ? row.on
      : !agent.agent &&
          !agent.machine?.startsWith("sb_") &&
          agent.delivery !== false;
  };
  const around =
    live ||
    mine.some(
      (agent) => onProcess(agent) && now - (agent.seen_at ?? 0) < 30 * 60e3,
    );
  return {
    mine,
    live,
    around,
    on: on || around,
    switched: data?.claude_on ?? false,
  };
}
/** The "Your agents" row's state (AgentFoot): the agents of yours that are on (yours by runner or by hand, and your
 *  sandboxes), how many of your names listen, and whether one works on your queue. An agent whose session works (it
 *  called recently and is not in a wait now: shared/agentStage.ts "working", its row says "working") is working, not
 *  opening: it listens again when its turn ends. */
export type FootState =
  "none" | "off" | "working" | "listening" | "opening" | "down" | "paused";
export function footState(
  empty: boolean,
  on: readonly { online: boolean; working?: boolean; kind: string }[],
  live: number,
  busy: boolean,
): FootState {
  if (empty) return "none";
  if (!on.length) return "off";
  if (live) return busy ? "working" : "listening";
  if (on.some((m) => m.working)) return "working";
  if (on.some((m) => m.online)) return "opening";
  return on.some((m) => m.kind !== "sandbox") ? "down" : "paused";
}
export const preparing = (state: string, ready: boolean) =>
  !ready || (state !== "running" && /ing$/.test(state));
/** A create/setup error can follow external VM effects. Only these established pre-handler/pre-create refusals are definite. */
export const knownCreateRefusal = (status: number, error: string) =>
  status === 401 ||
  status === 403 ||
  error === "Conecte sua conta do freestyle.sh primeiro." ||
  error === "No máximo 3 sandboxes seus por sala.";
/** One word for where your agent stands in this room: the header icon's dot and the quiet line follow it. */
export type AgentStatus =
  "none" | "off" | "opening" | "late" | "listening" | "working";
export function agentStatus(
  presence: ReturnType<typeof agentPresence>,
  hasAgent: boolean | null,
  askedAt: number,
  now: number,
): AgentStatus {
  if (presence.live) return "listening";
  if (hasAgent === false) return "none";
  if (!presence.on) return "off";
  if (presence.around) return "working";
  return askedAt && now - askedAt <= 180_000 ? "opening" : "late";
}
/**
 * The one ✻ state (header, doc tabs, phone bar): presence and the queue merged,
 * highest priority first. Blocked wins over everything; work waiting on the agent
 * (busy, queued) over plain presence.
 */
export type AgentMarkState = "blocked" | "busy" | "queued" | AgentStatus;
export type AgentMarkView = {
  state: AgentMarkState;
  count: number;
  on: boolean;
};
export function agentMark(
  status: AgentStatus,
  queue: readonly { phase: string | null }[],
): AgentMarkView {
  const count = queue.length,
    on = status !== "none" && status !== "off";
  const state: AgentMarkState = queue.some((item) => item.phase === "blocked")
    ? "blocked"
    : count &&
        (status === "working" || queue.some((item) => item.phase === "doing"))
      ? "busy"
      : count
        ? "queued"
        : status;
  return { state, count, on: on || state === "blocked" };
}

/** The color of the gauge of "Seus agents" (AgentGauge): low (green), high from 60% (amber), full from 85% (red). */
export type GaugeTone = "low" | "high" | "full";
export const gaugeTone = (pct: number): GaugeTone =>
  pct >= 85 ? "full" : pct >= 60 ? "high" : "low";

/** One meter of an agent's plan usage (shared/subscriptionUsage.ts): its window, % used, its reset time as text, and
 *  its pace and projection when the reading allows one. */
export type UsageMeter = {
  key: "five_hour" | "seven_day";
  pct: number;
  resets: string;
  pace: PlanPace | null;
};
/** The meters of an agent's usage: 5 hours then the week, each only while its window has not reset (a reset window's
 *  percent is old). `age` is how old the reading is, short ("5 min", "2 h", "3 d"). Null when none is left. */
export function usageMeters(
  usage: RoomAgentRow["usage"],
  locale: string,
  now = Date.now(),
): { meters: UsageMeter[]; age: string; stale: boolean } | null {
  if (!usage) return null;
  // A session that stands still sends its last percents again with a new `at`. A window that had already reset at
  // `at` shows it: those numbers are older than they say, so no window of the reading gets a projection.
  const old = [usage.five_hour, usage.seven_day].some(
    (w) => w?.resets_at && w.resets_at * 1000 <= usage.at,
  );
  const meters = (["five_hour", "seven_day"] as const).flatMap((key) => {
    const w = usage[key];
    if (!w || (w.resets_at && w.resets_at * 1000 < now)) return [];
    const at = w.resets_at ? new Date(w.resets_at * 1000) : null;
    const time = at?.toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });
    const resets = !at
      ? ""
      : key === "five_hour"
        ? time!
        : `${at.toLocaleDateString(locale, { weekday: "short" }).replace(".", "")} ${time}`;
    const pct = Math.max(0, Math.min(100, w.pct));
    const pace = old ? null : planPace(key, { ...w, pct }, usage.at, now);
    return [{ key, pct, resets, pace }];
  });
  if (!meters.length) return null;
  const ms = Math.max(0, now - usage.at),
    min = Math.round(ms / 60_000);
  const age =
    min < 60
      ? `${Math.max(1, min)} min`
      : min < 48 * 60
        ? `${Math.round(min / 60)} h`
        : `${Math.round(min / 1440)} d`;
  return { meters, age, stale: ms > USAGE_STALE };
}
