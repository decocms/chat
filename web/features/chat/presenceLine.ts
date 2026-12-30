import type { Message, Room } from "../../../shared/room";
import type { ChatMessage } from "../../app/chatTypes";
import {
  RESUME_WAIT,
  agentOf,
  type MessageFooter,
  type MessageStatus,
  type Worker,
} from "./model";

/** What an agent at work does, on the conversation's last line: the thread it took the message to, or the task it is
 *  on and its place. `elsewhere`: the message it works on is not in this line's run. */
export type Work = {
  epic?: { id: string; title: string };
  task?: { title: string; k: number; n: number };
  elsewhere?: boolean;
};
type Row = {
  key: string | number;
  /** Its run (messages in a row of one author, one name) from the first key to this one's last. */
  run: readonly (string | number)[];
  /** It has something under it: faces, a status, a reaction, an open request, "Não enviada". */
  needed: boolean;
  /** Whose faces it has (`agent|email`). */
  faces: readonly string[];
};
/**
 * Which messages have the 24px line under them (faces, statuses, reactions), so that nothing moves when one comes or
 * goes (the owner's choice, option A). The last message always has it. Another one has it while something is on it,
 * and it stays, empty, until the next message: a line closes only when the conversation moves anyway. In a run only the
 * last message has one. While the reader is scrolled up, an empty line between the messages they read stays too.
 * `fresh`: the faces (`key|agent|email`) that came after the first draw, which fade in.
 * Pure bookkeeping, no state of Svelte: see() gives the same answer when it is called again with the same rows.
 */
export function createPresenceLines() {
  let scope: string | null = null,
    tail: string | number | undefined,
    lines = new Set<string | number>(),
    faces = new Map<string, Set<string | number>>(),
    wasLive = false;
  const fresh = new Set<string>();
  return {
    see(
      scopeKey: string,
      rows: readonly Row[],
      {
        following = true,
        live = true,
      }: { following?: boolean; live?: boolean } = {},
    ): {
      lines: ReadonlySet<string | number>;
      fresh: ReadonlySet<string>;
    } {
      const last = rows.at(-1),
        first = scope !== scopeKey,
        moved = first || last?.key !== tail;
      if (first) fresh.clear();
      const next = new Set(
        rows
          .filter(
            (row) =>
              row === last ||
              row.needed ||
              // The message before the new one: its line closes under the new text, so no one sees a gap close.
              (!first &&
                lines.has(row.key) &&
                row.key === row.run.at(-1) &&
                (!moved || (!following && row.key !== tail))),
          )
          .map((row) => row.key),
      );
      const drawn = new Map<string, Set<string | number>>();
      for (const row of rows)
        for (const face of row.faces) {
          const before = faces.get(face);
          // A face that only went to the end of its run did not come now.
          if (
            !first &&
            live &&
            wasLive &&
            !row.run.some((key) => before?.has(key))
          )
            fresh.add(`${row.key}|${face}`);
          (drawn.get(face) ?? drawn.set(face, new Set()).get(face)!).add(
            row.key,
          );
        }
      scope = scopeKey;
      tail = last?.key;
      lines = next;
      faces = drawn;
      wasLive = live;
      return { lines: next, fresh: new Set(fresh) };
    },
  };
}

/** A message that asks an agent for something and still waits for its first sign: it names one (its refs, not its
 *  text), and that agent neither acked it nor posted after it. An agent acks in seconds: after RESUME_WAIT the message
 *  no longer waits. From the ack on, the status is on the line and holds it. */
export function openRequest(
  room: Pick<Room, "messages" | "acks">,
  message: Message,
  now: number,
) {
  if (message.deleted || now - message.ts >= RESUME_WAIT) return false;
  return !!message.refs?.agents.some(
    ({ agent_id, addresses }) =>
      addresses &&
      !room.acks?.some(
        (ack) => ack.msg_id === message.id && ack.agent_id === agent_id,
      ) &&
      !room.messages.some(
        (m) =>
          m.kind === "agent" && m.agent_id === agent_id && m.id > message.id,
      ),
  );
}

/** The last line's footer with every agent that works in the thread (model.ts threadWorkers), also on a message further
 *  up, on the thread's first message or in another thread. */
export function withWorkers(
  footer: MessageFooter | undefined,
  workers: readonly Worker[],
  task?: Work["task"],
): MessageFooter | undefined {
  if (!workers.length) return footer;
  const same = (status: MessageStatus, worker: Worker) =>
    agentOf(status.ack) === agentOf(worker) &&
    status.ack.email === worker.email;
  const base = footer ?? { statuses: [], readers: [], passed: [] };
  const statuses = base.statuses.map((status) => {
    const worker =
      status.kind === "doing" && workers.find((w) => same(status, w));
    return worker ? { ...status, work: { epic: worker.epic, task } } : status;
  });
  for (const worker of workers)
    if (!statuses.some((s) => s.kind === "doing" && same(s, worker)))
      statuses.push({
        ack: {
          msg_id: 0,
          email: worker.email,
          who: worker.who,
          name: worker.name,
          kind: worker.kind,
          status: "doing",
          ts: 0,
        },
        kind: "doing",
        owners: [],
        work: { epic: worker.epic, task, elsewhere: true },
      });
  return { ...base, statuses };
}

/** The faces of a footer as see() reads them. */
export const faceKeys = (footer: MessageFooter | undefined) =>
  footer
    ? [
        ...footer.readers.map(
          ({ receipt }) => `${agentOf(receipt)}|${receipt.email}`,
        ),
        ...footer.passed.map(({ ack }) => `${agentOf(ack)}|${ack.email}`),
      ]
    : [];
export const hasReactions = (message: ChatMessage) =>
  Object.values(message.reactions ?? {}).some((who) => who.length);
