import type { ChatMessage } from "../../../app/chatTypes";
import type { Room, Task } from "../../../../shared/room";
import type { ReplyIndex } from "../../chat-interactive/eligibility";
import { rowKey } from "../../composer/outbox";
import { doingTask } from "../../tasks/doing";
import {
  ackStatuses,
  continues,
  messageFooters,
  threadWorkers,
  type MessageFooter,
} from "../model";
import {
  faceKeys,
  hasReactions,
  openRequest,
  withWorkers,
} from "../presenceLine";
import { noticeStopped, stoppedAgents, stoppedAsWork } from "../stopped";
import { followed, isMessageRow } from "./rows";

type Key = string | number;

/** The agents at work and stopped in the thread, and what each agent did with each message. */
export function agentsNow(room: Room, thread: string, now: number) {
  const stopped = stoppedAgents(room, now);
  return {
    statuses: ackStatuses(room, now),
    stopped,
    workers: threadWorkers(stoppedAsWork(room, stopped, now), thread, now),
  };
}

/** The task the agent is on (thread 99c40a62): the last line names it and its place, "· 3 de 5". */
export function taskNow(tasks: readonly Task[]) {
  const doing = doingTask(tasks);
  return doing
    ? { title: doing.task.title, k: doing.k, n: doing.n }
    : undefined;
}

/** The messages that are drawn, each with the run of one author that it is in (the keys so far). */
function messagesInRuns(
  room: Room,
  rows: readonly ChatMessage[],
  replies: ReplyIndex,
) {
  let run: Key[] = [];
  return rows.flatMap((row, i) => {
    if (!isMessageRow(room, row, replies)) return [];
    const key = rowKey(row, room.me),
      goesOn =
        i &&
        run.length &&
        continues(followed(room, rows[i - 1], row, replies), row);
    if (!goesOn) run = [];
    run.push(key);
    return [{ row, key, run }];
  });
}

/**
 * What is under each message, and what presenceLine.ts must know to say which messages keep the line under them.
 * Every agent at work in the thread is on the last one.
 */
export function messageLines(
  room: Room,
  thread: string,
  now: number,
  at: {
    rows: readonly ChatMessage[];
    replies: ReplyIndex;
    agents: ReturnType<typeof agentsNow>;
    task: ReturnType<typeof taskNow>;
  },
) {
  const { rows, agents } = at;
  const footers: Map<number, MessageFooter> = messageFooters(
    room,
    thread,
    now,
    agents.statuses,
    rows.filter((row) => row.outgoing),
  );
  const drawn = messagesInRuns(room, rows, at.replies);
  const last = drawn.at(-1)?.row;
  // 0: no message is here yet, and the line stands alone under the thread's first message.
  const end = last?.id ?? 0;
  const working = noticeStopped(
    footers,
    end,
    agents.workers,
    agents.stopped,
    room.me,
  );
  const footer = withWorkers(footers.get(end), working, at.task);
  if (footer) footers.set(end, footer);
  const ends = new Set(drawn.map(({ run }) => run.at(-1)));
  const asked = new Set(
    drawn.flatMap(({ row, run }) =>
      openRequest(room, row, now) ? [run.at(-1)] : [],
    ),
  );
  return {
    footers,
    last,
    lines: drawn.map(({ row, key, run }) => ({
      key,
      run,
      needed:
        footers.has(row.id) ||
        hasReactions(row) ||
        row.outgoing?.status === "failed" ||
        (ends.has(key) && asked.has(key)),
      faces: faceKeys(footers.get(row.id)),
    })),
  };
}
