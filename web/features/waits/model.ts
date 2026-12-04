import type { MeResult } from "../../../shared/schemas";
import { threadWait, type ThreadWait } from "../../../shared/threadWait";
import {
  needsYouCounts,
  roomNeedsYou,
  threadNeedsYou,
  totalNeedsYou,
  type NeedsYouCounts,
} from "../../../shared/needsYou";
export type WaitReference = Pick<MeResult["waits"][number], "ref">;
/** "Precisa de você" per room, per thread (shared/needsYou.ts): /api/me's counts, which the personal session already
 *  drew without what you resolved a moment ago; a copy from before them is counted from its waits. One count for the
 *  tray (totalNeedsYou), a room or a folder (roomNeedsYou) and a thread (threadNeedsYou), so they add up. */
export const countsOf = (
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
): NeedsYouCounts => me?.counts ?? needsYouCounts(me?.waits ?? []);
export { roomNeedsYou, threadNeedsYou, totalNeedsYou };
export type { NeedsYouCounts };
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
