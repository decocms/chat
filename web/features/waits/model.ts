import type { MeResult } from "../../../shared/schemas";
import { threadWait, type ThreadWait } from "../../../shared/threadWait";
import { broadcastWaitLabel } from "../broadcasts/model";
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
type MeWait = MeResult["waits"][number];
/** What waits on you in a place, for its StateBadge: the number (from the counts) and the waits behind it (for the
 *  glyph and the colour). */
export type NeedsYouHere = { count: number; waits: readonly MeWait[] };
export const NOTHING_HERE: NeedsYouHere = { count: 0, waits: [] };
/** In some rooms (every room when left out), or in one thread of one room. */
export function needsYouHere(
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
  rooms?: string | readonly string[],
  thread?: string,
): NeedsYouHere {
  const counts = countsOf(me);
  const ids = typeof rooms === "string" ? [rooms] : rooms;
  const waits = (me?.waits ?? []).filter(
    (wait) =>
      (!ids || ids.includes(wait.book_id)) &&
      (thread === undefined || wait.thread === thread),
  );
  const count =
    thread !== undefined && typeof rooms === "string"
      ? threadNeedsYou(counts, rooms, thread)
      : totalNeedsYou(counts, ids);
  return { count, waits };
}
export type { NeedsYouCounts };
/** The Inbox's number (the sidebar's Inbox row and the rail's home): the threads unread for you, the same rows the
 *  Inbox lists (threadInbox.ts), 1 each. A room's main and a DM are not in the Inbox: their number is on the room's
 *  tile and the DM's row (Gimenes: "the numbers don't match"). */
export function inboxNeedsYou(
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
): NeedsYouHere {
  const counts = countsOf(me);
  let count = 0;
  for (const threads of Object.values(counts))
    for (const [thread, n] of Object.entries(threads))
      if (thread !== "main") count += n;
  return {
    count,
    waits: (me?.waits ?? []).filter((wait) => wait.thread !== "main"),
  };
}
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
/** A wait's line: its text, or for an open thread of yours its state ("Pronta pra fechar · 3/3 tarefas"), or for a
 *  broadcast who sent it and when it is due ("Comunicado de Ana · prazo sex., 19/12"); the stored line of a thread
 *  or broadcast wait is machine-readable (shared/threadWait.ts, shared/broadcast.ts), never shown. */
export function waitText(
  wait: Pick<MeResult["waits"][number], "ref" | "text" | "author"> & {
    author_name?: string | null;
  },
  t: WaitCopy,
  lang: "pt" | "en" = "pt",
) {
  const broadcast = broadcastWaitLabel(wait, t, lang);
  if (broadcast) return broadcast;
  const thread = threadWait(wait);
  if (!thread) return wait.text;
  const label = t(threadWaitLabel(thread));
  return thread.total
    ? `${label} · ${t("{done}/{total} tarefas", { done: thread.done, total: thread.total })}`
    : label;
}
