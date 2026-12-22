// The Inbox's list (Gimenes, Inbox v3): every thread that is for you in your rooms, as the room sidebar's "Pra você"
// draws it (room-sidebar/InboxList.svelte), with the room's name. Open threads only, the latest
// first (no done section, Gimenes). The red number is the room's: /api/me's waits and counts for that thread
// (the state module's `badge`, shared/state/select.ts), so it clears here and in the room when the thread is read. Pure.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { EpicStatus } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { threadRows } from "../../../shared/state/select";
import { listCounts, type ListRowFacts } from "../list-pills/model";
import type { Facts, Scope } from "../../../shared/state/types";
import { urgentThreadWait, threadWait } from "../../../shared/threadWait";
import type { StateBadgeInput } from "../waits/badge";
import { messageIdentity, plainWaitText } from "../home/model";
import { broadcastWait, type BroadcastMode } from "../../../shared/broadcast";

type MeWait = MeResult["waits"][number];

/** How soon an ask needs you: your agent is stopped (high), a person or a review waits (medium), a thread of yours
 *  is ready to close or stood still (low). */
export type InboxPriority = "high" | "medium" | "low";
/** What waits on you in a thread, from its wait (/api/me): b your agent is blocked in the terminal, a your agent
 *  asks (with choices), m someone asks you (Jev read the message as a reply, decision, approval, review or action
 *  for you), t your task is in review, c a broadcast to mark done or read (shared/broadcast.ts), e your open thread
 *  is ready to close or stood still. */
export type InboxAskKind =
  "blocked" | "question" | "ask" | "review" | "broadcast" | "close" | "stale";
export type InboxAsk = {
  kind: InboxAskKind;
  priority: InboxPriority;
  /** Who asks (an m wait: a person, or the owner of the agent that wrote it). */
  from: { email: string; name: string | null } | null;
  /** The request in one line (the wait's text, flattened when written); "" when the wait carries none. */
  text: string;
  /** The message to open (m, a, b): the room scrolls to it and lights it. */
  messageId: number | undefined;
  ts: number;
  /** The other asks in the same thread. */
  more: number;
  /** A broadcast (c): Feito or Ciente, and its due day. */
  broadcast?: { mode: BroadcastMode; due: string | null };
};

const PRIORITY_RANK: Record<InboxPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};
/** An agent's opener before its question ("⏸ Seu agent espera você no terminal: …"): the row says it already. */
const AGENT_OPENER = /^(?:Seu|Your) (?:agent|Claude)[^:]{0,60}:\s*/u; // raw-text: waits.text, flattened when written

/** One wait as an ask, or null when it asks nothing of you (u: unread only; e: an open thread that is not urgent). */
export function waitAsk(wait: MeWait): Omit<InboxAsk, "more"> | null {
  const kind: InboxAskKind | null = wait.ref.startsWith("b")
    ? "blocked"
    : wait.ref.startsWith("a")
      ? "question"
      : wait.ref.startsWith("m")
        ? "ask"
        : wait.ref.startsWith("t")
          ? "review"
          : wait.ref.startsWith("c")
            ? "broadcast"
            : urgentThreadWait(wait)
              ? threadWait(wait)?.stale
                ? "stale"
                : "close"
              : null;
  if (!kind) return null;
  const message = /^[mab](\d+)$/.exec(wait.ref)?.[1];
  return {
    kind,
    priority:
      kind === "blocked" || kind === "question"
        ? "high"
        : kind === "ask" || kind === "review" || kind === "broadcast"
          ? "medium"
          : "low",
    from:
      (kind === "ask" || kind === "broadcast") &&
      wait.author &&
      wait.author !== "ai"
        ? { email: wait.author, name: wait.author_name }
        : null,
    // A thread or broadcast wait's text is machine-readable (shared/threadWait.ts, shared/broadcast.ts): the reason
    // says it.
    text:
      kind === "close" || kind === "stale" || kind === "broadcast"
        ? ""
        : plainWaitText(wait.text).replace(AGENT_OPENER, ""),
    messageId: messageIdentity(message),
    ts: wait.ts,
    ...(kind === "broadcast"
      ? { broadcast: broadcastWait(wait) ?? { mode: "done", due: null } }
      : {}),
  };
}

/** The most urgent ask among a thread's waits (then the newest), with how many more there are; null: none. */
export function inboxAsk(waits: readonly MeWait[]): InboxAsk | null {
  const asks = waits
    .map(waitAsk)
    .filter((ask): ask is Omit<InboxAsk, "more"> => !!ask)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.ts - a.ts,
    );
  const first = asks[0];
  return first ? { ...first, more: asks.length - 1 } : null;
}

export type ThreadInboxRow = {
  /** `${book_id}/${thread}`: one row per thread. */
  key: string;
  item: InboxThread;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Its state and tasks are the thread's own. False: a row made from a wait before its page came (shared/state/facts.ts
   *  waitHead, src/forYou.ts gapThreads), which has no opener and only a placeholder state. */
  known: boolean;
  /** Bold: new since you read it, or a red number (shared/state/select.ts threadBold, as every list). */
  strong: boolean;
  badge: StateBadgeInput | null;
  /** What waits on you there (the "Esperam por você" part of the list), or null: you only follow it. */
  ask: InboxAsk | null;
};

/** Match InboxRow's preview priority when recording what was visible at menu open. */
export function inboxDismissSeenId(
  row: ThreadInboxRow,
  draft?: string,
): number {
  if (row.ask) return row.ask.messageId ?? 0;
  if (draft) return 0;
  return row.item.last?.id ?? 0;
}

export const threadKey = (item: Pick<InboxThread, "book_id" | "thread">) =>
  `${item.book_id}/${item.thread}`;

/** The rows of every list of threads (Gimenes, df22340d msg 3491: the same rows on a computer and on a phone): the
 *  Inbox (Conversas, the phone's Threads tab, the Home's list and the page beside it) and a pinned room's list. They
 *  come from the state module's one thread map (shared/state/select.ts `threadRows`), so a thread has the same head,
 *  number, bold and asks in each list, and what you did a moment ago (an alert, a dismissal, done) is in each one.
 *  `listed`: the threads that the list's own pages have (the Inbox's paged list), or null for every thread of the
 *  scope that a page has. A thread that asks you something is always in. Newest first, as the pages. */
export function inboxThreadRows(
  facts: Facts,
  scope: Scope,
  listed: ReadonlySet<string> | null,
  level: MeResult["notification_level"] | undefined,
): ThreadInboxRow[] {
  return threadRows(facts, scope)
    .filter(
      (row) =>
        !listed ||
        listed.has(row.key) ||
        row.asks.some((wait) => waitAsk(wait)),
    )
    .map((row): ThreadInboxRow => ({
      key: row.key,
      item: row.head,
      status: epicStatus({
        status: row.head.status as EpicStatus,
        done: row.head.done,
      }) as ThreadInboxRow["status"],
      done: false,
      known: row.head.creator !== null || row.head.tasks.total > 0,
      strong: row.unread,
      badge: { waits: row.asks, count: row.red, level: level ?? "mentions" },
      ask: inboxAsk(row.asks),
    }))
    .sort((a, b) => b.item.ts - a.item.ts);
}

/** A thread row's facts for the list's pills (list-pills/model.ts): unread when bold (new since you read it, or a red
 *  number), waiting on you when it asks you something, open when not done. */
export const threadFacts = (row: ThreadInboxRow): ListRowFacts => ({
  at: row.item.ts,
  unread: row.strong || (row.badge?.count ?? 0) > 0,
  waitsOnYou: !!row.ask,
  open: !row.done && !row.item.done,
});

/** The numbers of the Inbox's pills (Não lidas, Esperando você): its thread rows and its DM rows, as Pra você lists
 *  them (open threads only). */
export const inboxCounts = (
  threads: readonly ThreadInboxRow[],
  conversations: readonly ListRowFacts[],
) =>
  listCounts(
    [...threads.filter((row) => !row.done).map(threadFacts), ...conversations],
    (one) => one,
  );

/** The list in its two parts: what waits on you (the most urgent first, then the newest), then what you only follow
 *  (you wrote, opened or were mentioned there, or your agent spoke: newest first, as before). */
export function inboxSections<T extends Pick<ThreadInboxRow, "ask">>(
  rows: readonly T[],
) {
  const waiting = rows
    .map((row, index) => ({ row, index }))
    .filter((entry) => entry.row.ask)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.row.ask!.priority] -
          PRIORITY_RANK[b.row.ask!.priority] || a.index - b.index,
    )
    .map((entry) => entry.row);
  return { waiting, following: rows.filter((row) => !row.ask) };
}

/** The row open beside the list and the place it had when it opened. */
export type OpenPlace = { key: string; index: number } | null;

/** The open row keeps the place it was drawn at when it opened, until another one opens (as the room's list,
 *  room-sidebar/inbox.ts heldPlace): a new message in it would move it to the top while you read it.
 *  `drawn` is the list's order as last drawn (key → index). Nothing open, or a row not drawn yet: none. */
export function openPlace(
  held: OpenPlace,
  open: string | null,
  drawn: ReadonlyMap<string, number>,
): OpenPlace {
  if (!open) return null;
  if (held?.key === open) return held;
  const index = drawn.get(open);
  return index === undefined ? null : { key: open, index };
}

/** The lines with the open one at its held place (openPlace). */
export function keepOpen<T extends { key: string }>(
  lines: readonly T[],
  held: OpenPlace,
): T[] {
  const line = held && lines.find((one) => one.key === held.key);
  if (!held || !line) return [...lines];
  const out = lines.filter((one) => one.key !== held.key);
  out.splice(Math.min(held.index, out.length), 0, line);
  return out;
}

/** Where a row opens: its thread, by the one open rule (chat-viewport): at what you last read, under the unread
 *  line, else at the end. Never at the message that asks you (Gimenes, deco.chat df22340d msg 3748). */
export const inboxTarget = (row: Pick<ThreadInboxRow, "item">) => ({
  roomId: row.item.book_id,
  thread: row.item.thread,
});

/** The rooms with a thread unread for you that mentions you: the phone's "Todas" shows "@" on them. */
export const mentionedRooms = (rows: readonly ThreadInboxRow[]) =>
  new Set(
    rows
      .filter(
        (row) =>
          (row.badge?.count ?? 0) > 0 && row.item.why.includes("mentioned"),
      )
      .map((row) => row.item.book_id),
  );
