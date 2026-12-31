import { getContext, setContext } from "svelte";
import type { AgentsResult, RoomAgentRow } from "../../../shared/schemas";
type AgentContext = NonNullable<AgentsResult["agents"][number]["context"]>;
import type { Ack, Message } from "../../../shared/room";
import { callableOf } from "../agents/model";

/** What the room already knows about one agent (its roster, presence and acks): the live half of its card
 *  (AgentCard). No request of its own; every field is null when the room does not say it. */
export type AgentLive = {
  /** Its kind (claude, codex…) or the model it reported: picks its mark. */
  kind: string | null;
  /** The model its process reports (claude-opus-4-5…); null = no process here. */
  model: string | null;
  sandbox: boolean;
  /** Its switch here; null = not said (another person's agent: on while it runs). */
  on: boolean | null;
  listening: boolean;
  working: boolean;
  context: AgentContext | null;
  /** Its machine's name (only your own agents say it). */
  machine: string | null;
  seen_at: number | null;
  /** Its last "doing" ack, still fresh: what it works on, and where. */
  task: { note: string | null; msg_id: number; thread: string } | null;
  /** Its `a_` id when it is yours (the switch's target). */
  id: string | null;
  /** Its client's plan usage on its machine (5 hours, week; shared/subscriptionUsage.ts), as its runner last reported
   *  it. Only your own agents say it (the agents answer's `mine`); null when unknown. */
  usage: NonNullable<RoomAgentRow["usage"]> | null;
};
type Presence = Pick<AgentsResult, "agents" | "sandboxes"> &
  Partial<Pick<AgentsResult, "mine" | "machines" | "callable">>;
/** A "doing" ack older than this is not current work (chat/model.ts messageFooters says the same). */
const DOING_MS = 20 * 60_000;

export function agentLive(
  input: {
    presence?: Presence;
    acks?: readonly Ack[];
    messages?: readonly Pick<Message, "id" | "thread">[];
    me?: string;
    now: number;
  },
  owner: string,
  name: string,
): AgentLive | null {
  const presence = input.presence;
  if (!presence) return null;
  const row = callableOf(presence, input.me ?? "").find(
    (r) => r.email === owner && r.name === name,
  );
  const process =
    presence.agents.find((a) => row?.process && a.id === row.process) ??
    presence.agents.find((a) => a.email === owner && a.name === name);
  const mine = presence.mine?.find(
    (a) => owner === input.me && (a.id === row?.id || a.name === name),
  );
  if (!row && !process && !mine) return null;
  const machineId = row?.machine ?? mine?.machine ?? process?.machine ?? null;
  const ack = [...(input.acks ?? [])]
    .filter((a) => a.email === owner && a.name === name)
    .sort((a, b) => b.ts - a.ts)[0];
  const task =
    ack?.status === "doing" && input.now - ack.ts < DOING_MS
      ? {
          note: ack.note ?? null,
          msg_id: ack.msg_id,
          thread:
            input.messages?.find((m) => m.id === ack.msg_id)?.thread ?? "main",
        }
      : null;
  const listening =
    row?.listening ?? mine?.listening ?? process?.listening ?? false;
  return {
    kind: row?.kind ?? mine?.kind ?? process?.who ?? null,
    model: process?.who ?? null,
    sandbox: row?.source === "sandbox",
    on: row?.on ?? mine?.on ?? (process ? true : null),
    listening,
    // The runner listens for its agent all the time, so a recent call while it listens is no work: a request it took is
    // (its row in "Seus agents" says the same).
    working: !!(task || (mine?.working && !listening)),
    context: row?.context ?? process?.context ?? null,
    machine:
      mine?.machine_name ??
      presence.machines?.find((m) => m.id === machineId)?.name ??
      null,
    seen_at: process?.seen_at ?? null,
    task,
    id:
      mine?.id ??
      (owner === input.me && row?.source === "agent" ? row.id : null),
    usage: mine?.usage ?? null,
  };
}

/** The account an agent's plan usage belongs to (email, plan, org), as its cards show it: the plan from the account,
 *  else Codex's plan_type from its usage, capitalized. Null when the usage names no account. */
export function usageAccount(usage: AgentLive["usage"]): {
  email: string;
  org: string | null;
  plan: string | null;
} | null {
  const a = usage?.account;
  if (!a) return null;
  const plan = a.plan ?? usage?.plan;
  return {
    email: a.email,
    org: a.org ?? null,
    plan: plan ? plan[0].toUpperCase() + plan.slice(1) : null,
  };
}

/** The room's side of every agent card under it (RoomScene provides it): the live data, a jump to a message, and
 *  your own agent's switch. Outside a room (the /a/:id page) there is none. */
export type AgentRoom = {
  live(owner: string, name: string): AgentLive | null;
  me?: string;
  open?(msg: number, thread: string): void;
  toggle?(agent: string, on: boolean): void;
  ago?(ts: number): string;
  /** A channel bot's "Gerenciar": the room's People pane, where its Bots section manages it (Gimenes msg 12297). */
  manageBot?(botId: string): void;
};
/** The context key (exported for tests that mount a card in a room). */
export const KEY = Symbol("deco-chat-agent-room");
export const provideAgentRoom = (room: AgentRoom) => setContext(KEY, room);
export const agentRoom = () => getContext<AgentRoom | undefined>(KEY);
