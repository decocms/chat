import { ASK_LIFE_MS, type Ack, type Room } from "../../../shared/room";
import {
  canAnswer,
  choicesOf,
  replyIndex,
} from "../chat-interactive/eligibility";
import {
  agentOf,
  threadWorkers,
  type MessageFooter,
  type MessageStatus,
  type Worker,
} from "./model";

// "Seu agent precisa de você na tela dele" (owner, Dec 2026): an agent stopped at a question. Everything the app says
// about it is read here, from the room: its blocked acks and your own agents' open questions. Your own agent is a row of
// the composer's slot (ownStopped), and only there. Another person's is one quiet line at the end of the chat
// (noticeStopped).

/** Where a stopped agent waits. `ask`: its question is in the room for you; none: only on its own screen. */
export type Stopped = { ack?: Ack; ask?: { id: number; thread: string } };

const keyOf = (row: { name?: string | null; who: string; email: string }) =>
  `${agentOf(row)}|${row.email}`;
/** An agent's question, as the plugin's hooks and the runner post it: ⏸ or ❓ with choices. */
const QUESTION = /^[⏸❓]/u; // raw-text: the hook's opener prefix: a link never starts an ask

/** The room's agents that stopped, by agent: the newest ack of the agent is blocked, or (yours) its question waits in
 *  the room. */
export function stoppedAgents(room: Room, now: number): Map<string, Stopped> {
  const out = new Map<string, Stopped>(),
    newest = new Map<string, Ack>();
  for (const ack of room.acks ?? []) {
    if (ack.status === "dismissed") continue;
    const prior = newest.get(keyOf(ack));
    if (!prior || ack.ts > prior.ts) newest.set(keyOf(ack), ack);
  }
  for (const [key, ack] of newest)
    if (ack.status === "blocked") out.set(key, { ack });
  const asks = room.messages.filter(
    (m) =>
      m.kind === "agent" &&
      m.author === room.me &&
      !m.deleted &&
      now - m.ts <= ASK_LIFE_MS &&
      QUESTION.test(m.text || "") &&
      !!choicesOf(m.choices) &&
      !choicesOf(m.choices)?.closed,
  );
  if (!asks.length) return out;
  const replies = replyIndex(room.messages);
  for (const m of asks) {
    if (!canAnswer(room, m, replies)) continue;
    const key = [...newest].find(
      ([, ack]) =>
        ack.email === m.author &&
        (ack.agent_id && m.agent_id
          ? ack.agent_id === m.agent_id
          : agentOf(ack) === (m.agent_name || m.via)),
    )?.[0];
    const at = key ?? `${m.agent_name || m.via}|${m.author}`;
    const known = out.get(at);
    // The oldest one first, as the composer shows them.
    if (!known?.ask)
      out.set(at, { ...known, ask: { id: m.id, thread: m.thread } });
  }
  return out;
}

/** The room with its stopped agents' acks as work, so threadWorkers (model.ts) finds their place as it does for an
 *  agent at work. */
export const stoppedAsWork = (
  room: Room,
  stopped: ReadonlyMap<string, Stopped>,
  now: number,
): Room =>
  stopped.size
    ? {
        ...room,
        acks: room.acks?.map((ack) =>
          ack.status === "blocked" && stopped.has(keyOf(ack))
            ? { ...ack, status: "doing", ts: now }
            : ack,
        ),
      }
    : room;

/** Your agents that stopped in this thread, for the composer's slot. One whose question is in this thread is not here:
 *  the question itself is in the slot. */
export function ownStopped(
  room: Room,
  thread: string,
  now: number,
): (Stopped & { ack: Ack })[] {
  const stopped = stoppedAgents(room, now);
  if (!stopped.size) return [];
  return threadWorkers(stoppedAsWork(room, stopped, now), thread, now).flatMap(
    (worker) => {
      const at = stopped.get(keyOf(worker));
      if (worker.email !== room.me || !at || at.ask?.thread === thread)
        return [];
      return [{ ...at, ack: at.ack ?? ackOf(worker) }];
    },
  );
}
const ackOf = (worker: Worker): Ack => ({
  msg_id: 0,
  email: worker.email,
  who: worker.who,
  name: worker.name,
  kind: worker.kind,
  status: "blocked",
  ts: 0,
});

/** Another person's stopped agent is on the conversation's last line, whose 24px are always there, so nothing moves
 *  when it comes or goes. Changes `footers`: a stopped agent's status leaves the other lines and is drawn once, on the
 *  last one; yours leaves them all (ownStopped). `workers` are the thread's, read from stoppedAsWork; the ones that
 *  really work are returned. */
export function noticeStopped(
  footers: Map<number, MessageFooter>,
  last: number,
  workers: readonly Worker[],
  stopped: ReadonlyMap<string, Stopped>,
  me: string,
): Worker[] {
  if (!stopped.size && ![...footers.values()].some(blocked))
    return [...workers];
  const here = new Map<string, MessageStatus>();
  for (const worker of workers) {
    const at = stopped.get(keyOf(worker));
    if (at && worker.email !== me)
      here.set(keyOf(worker), {
        kind: "blocked",
        owners: [],
        ack: at.ack ?? ackOf(worker),
      });
  }
  for (const [id, footer] of footers) {
    const statuses = footer.statuses.filter((s) => {
      if (s.kind !== "blocked" && s.kind !== "doing") return true;
      // Blocked on an older message, and at work since: nothing to say there.
      if (!stopped.has(keyOf(s.ack))) return s.kind === "doing";
      return s.ack.email !== me && !here.has(keyOf(s.ack));
    });
    if (statuses.length || footer.readers.length || footer.passed.length)
      footers.set(id, { ...footer, statuses });
    else footers.delete(id);
  }
  if (here.size) {
    const at = footers.get(last) ?? { statuses: [], readers: [], passed: [] };
    footers.set(last, { ...at, statuses: [...at.statuses, ...here.values()] });
  }
  return workers.filter((worker) => !stopped.has(keyOf(worker)));
}
const blocked = (footer: MessageFooter) =>
  footer.statuses.some((s) => s.kind === "blocked");

/** How one of your agents is stopped, for its row in "Seus agents" (shared/agentStatus.ts). */
export function agentStopped(
  stopped: ReadonlyMap<string, Stopped>,
  me: string,
  agent: { id: string; name: string },
): "screen" | "room" | undefined {
  for (const [key, at] of stopped)
    if (
      at.ack?.agent_id
        ? at.ack.agent_id === agent.id
        : key === `${agent.name}|${me}`
    )
      return at.ask ? "room" : "screen";
  return undefined;
}

/** The wait (b) of one stopped agent: that of the message it stopped on. Two agents can be stopped at once, so ✓ Feito
 *  on one must not resolve the other's. */
export const stoppedWait = <W extends { ref: string }>(
  waits: readonly W[],
  ack: Pick<Ack, "msg_id">,
): W | undefined => waits.find((wait) => wait.ref === `b${ack.msg_id}`);
