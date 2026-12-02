import type { MeResult } from "../../../shared/schemas";
import { threadWait, type ThreadWait } from "../../../shared/threadWait";
export type WaitReference = Pick<MeResult["waits"][number], "ref">;
/** A message that asks or mentions you, or that your own agent posted (m<id>): a notification, gone once you read the
 *  message (src/book.ts markRead, ownAgentWait). */
export const messageWait = (wait: WaitReference) => wait.ref.startsWith("m");
/** The red number on a room, a thread or a room's tab: the messages there that ask you something, or your own agent's
 *  messages to you, that you haven't read. Work (a task of yours in review, your Claude's questions with buttons) is
 *  not a notification: it stays in the Inbox until done
 *  (PO #5172), so the Inbox counts every wait and a room only its messages. */
export const waitCount = (waits: readonly WaitReference[]) =>
  waits.filter(messageWait).length;
/** The Inbox's number: its rows, one per thread for the messages (asks, your agent's posts, answers r<msg>), your tasks
 *  in review (t) and your threads (e), one per wait for your Claude's questions (a, b). The same rows as Pra você
 *  (homeInboxThreadRows). */
export const inboxCount = (
  waits: readonly Pick<
    MeResult["waits"][number],
    "book_id" | "ref" | "thread"
  >[],
) =>
  new Set(
    waits.map((wait) =>
      /^[mrte]/.test(wait.ref)
        ? `${wait.book_id}/${wait.thread}`
        : `${wait.book_id}/${wait.ref}`,
    ),
  ).size;
export type WaitCopy = (
  pt: string,
  vars?: Record<string, string | number>,
) => string;
/** An open thread of yours (e<epic>) in words: why it is here, before how far its tasks went. */
export const threadWaitLabel = (thread: ThreadWait) =>
  thread.stale
    ? "Parada há 3 dias"
    : thread.ready
      ? "Pronta pra fechar"
      : thread.status === "doing"
        ? "Em andamento"
        : "A fazer";
/** A wait's line: its text, or for an open thread of yours its state ("Pronta pra fechar · 3/3 tarefas"); the
 *  stored line of a thread wait is machine-readable (shared/threadWait.ts), never shown. */
export function waitText(
  wait: Pick<MeResult["waits"][number], "ref" | "text" | "author">,
  t: WaitCopy,
) {
  const thread = threadWait(wait);
  if (!thread) return wait.text;
  const label = t(threadWaitLabel(thread));
  return thread.total
    ? `${label} · ${t("{done}/{total} tarefas", { done: thread.done, total: thread.total })}`
    : label;
}
