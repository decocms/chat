// The Inbox's list (Gimenes, Inbox v3): every thread that is for you in your rooms, as the room sidebar's "Pra você"
// draws it (room-sidebar/InboxList.svelte), with the room's name. Open threads only, the latest
// first (no done section, Gimenes). The red number is the room's: /api/me's waits and counts for that thread
// (waits/model.ts needsYouHere), so it clears here and in the room when the thread is read. Pure.
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { EpicStatus } from "../../../shared/room";
import { epicStatus } from "../../../shared/epicStatus";
import { countsOf, needsYouHere, threadNeedsYou } from "../waits/model";
import { isSmartInboxId } from "../../../shared/dm";
import { urgentThreadWait, threadWait } from "../../../shared/threadWait";
import type { StateBadgeInput } from "../waits/badge";
import { messageIdentity, plainWaitText } from "../home/model";
import { broadcastWait, type BroadcastMode } from "../../../shared/broadcast";
import type { ThreadDismissal } from "../home/personal";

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
  /** Unread for you (a u wait): bold, and the red number. */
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

/** The Inbox's threads as every list of them shows them, on a computer and on a phone (Gimenes, df22340d msg 3491):
 *  the same rows (without the ones you dismissed or marked done a moment ago) for the same sort (ThreadInbox,
 *  conversationOrder). Every argument is required, so a list cannot leave one out and show other rows. */
export function followedThreadRows(
  threads: readonly InboxThread[],
  me: Parameters<typeof threadInboxRows>[1],
  activity: Readonly<Record<string, number>>,
  dismissals: ReadonlyMap<string, ThreadDismissal>,
  done: ReadonlySet<string>,
): ThreadInboxRow[] {
  return threadInboxRows(threads, me, activity, dismissals).filter(
    (row) => !done.has(row.key),
  );
}

/** The rows, newest activity first, before the inbox groups them by unread status.
 *  `activity`: what an alert told of a moment ago, by thread key (state/account.ts `state.activity`): that thread sorts as
 *  at least that new, with its red number, before the Inbox's next read has it. */
export function threadInboxRows(
  threads: readonly InboxThread[],
  me:
    | Pick<MeResult, "waits" | "counts" | "notification_level">
    | null
    | undefined,
  activity: Readonly<Record<string, number>> = {},
  dismissals?: ReadonlyMap<string, ThreadDismissal>,
): ThreadInboxRow[] {
  const seen = new Set<string>();
  const waitsByThread = new Map<string, MeWait[]>();
  const dismissed = new Set<string>();
  for (const wait of me?.waits ?? []) {
    const key = threadKey(wait);
    if (wait.thread_dismissed) dismissed.add(key);
    const waits = waitsByThread.get(key);
    if (waits) waits.push(wait);
    else waitsByThread.set(key, [wait]);
  }
  const counts = countsOf(me);
  const level = me?.notification_level ?? "mentions";
  const hereFor = (item: Pick<InboxThread, "book_id" | "thread">) => ({
    count: threadNeedsYou(counts, item.book_id, item.thread),
    waits: waitsByThread.get(threadKey(item)) ?? [],
  });
  const hidden = (key: string, item: InboxThread) => {
    const action = dismissals?.get(key);
    if (!action) return false;
    if (action.confirmed) return true;
    return (
      Math.max(item.ts, activity[key] ?? 0) <= action.at &&
      (item.last?.id ?? 0) <= action.seenId &&
      !(waitsByThread.get(key) ?? []).some((wait) => {
        const id = messageIdentity(/^m(\d+)$/.exec(wait.ref)?.[1]);
        return id !== undefined && id > action.seenId;
      })
    );
  };
  const rows: ThreadInboxRow[] = [];
  for (const read of threads) {
    // The smart Inbox's own threads are not "for you" elsewhere: it is where you read the others.
    if (isSmartInboxId(read.book_id)) continue;
    const key = threadKey(read);
    if (dismissed.has(key)) continue;
    // Its time too ("agora"), not only its place. Max: a read without it yet cannot move it back down.
    const at = activity[key];
    const item = at !== undefined && at > read.ts ? { ...read, ts: at } : read;
    if (seen.has(key)) continue;
    seen.add(key);
    const status = epicStatus({
      status: item.status as EpicStatus,
      done: item.done,
    }) as ThreadInboxRow["status"];
    const done = item.done || status === "done";
    // The Inbox lists open threads only (Gimenes: no done section).
    if (done) continue;
    if (hidden(key, item)) continue;
    const here = hereFor(item);
    rows.push({
      key,
      item,
      status,
      done,
      strong: !done && here.count > 0,
      // As the room's row: a done thread has no badge; an open one shows what waits on you there.
      badge: done ? null : { waits: here.waits, count: here.count, level },
      ask: inboxAsk(here.waits),
    });
  }
  // An ask whose thread is not in the list yet (a later page, or a thread with no for_you row: Jev read a message
  // as an ask of yours that does not mention you) is a row of its own, from the wait (as src/forYou.ts gapThreads):
  // everything that waits on you is in the list from the start. Never main: main and DMs are the rail's.
  const asked = new Map<string, MeWait[]>();
  for (const wait of me?.waits ?? []) {
    if (wait.thread === "main" || isSmartInboxId(wait.book_id)) continue;
    const key = threadKey(wait);
    if (seen.has(key) || dismissed.has(key) || !waitAsk(wait)) continue;
    const known = asked.get(key);
    if (known) known.push(wait);
    else asked.set(key, [wait]);
  }
  for (const [key, waits] of asked) {
    const here = hereFor(waits[0]!);
    const ask = inboxAsk(here.waits)!;
    const said = here.waits.find((wait) => /^[mu]/.test(wait.ref));
    const item: InboxThread = {
      book_id: waits[0]!.book_id,
      room: waits[0]!.room,
      thread: waits[0]!.thread,
      title: waits.find((wait) => wait.topic)?.topic ?? "",
      why: ["need"],
      creator: null,
      creator_agent: null,
      last: said
        ? {
            id: messageIdentity(/^m(\d+)$/.exec(said.ref)?.[1]) ?? 0,
            author: said.author,
            author_name: said.author_name,
            kind: null,
            name: null,
            via: null,
            text: said.text, // raw-text: waits.text, flattened when written
          }
        : null,
      ts: Math.max(...here.waits.map((wait) => wait.ts)),
      done: false,
      status: "todo",
      tasks: { done: 0, total: 0 },
    };
    if (hidden(key, item)) continue;
    rows.push({
      key,
      item,
      status: "todo",
      done: false,
      strong: here.count > 0,
      badge: { waits: here.waits, count: here.count, level },
      ask,
    });
  }
  return rows.sort(
    (a, b) => Number(a.done) - Number(b.done) || b.item.ts - a.item.ts,
  );
}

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

/** Where a row opens: its thread, by the one open rule (chat-viewport): at what you last read, under the unread
 *  line, else at the end. Never at the message that asks you (Gimenes, deco.chat df22340d msg 3748). */
export const inboxTarget = (row: Pick<ThreadInboxRow, "item">) => ({
  roomId: row.item.book_id,
  thread: row.item.thread,
});

/** The Inbox's one number: the open threads unread for you (1 each), as the tray counts them. */
export const threadInboxUnread = (rows: readonly ThreadInboxRow[]) =>
  rows.filter((row) => row.strong).length;

/** The rooms with a thread unread for you that mentions you: the phone's "Todas" shows "@" on them. */
export const mentionedRooms = (rows: readonly ThreadInboxRow[]) =>
  new Set(
    rows
      .filter((row) => row.strong && row.item.why.includes("mentioned"))
      .map((row) => row.item.book_id),
  );

/** A room's row in the smart Inbox's Conversas (approved mock v5): a room among the threads, with
 *  its own icon only, its last line, and its red number. A click opens the room. */
export type ConversaRoom = {
  /** `${room id}/main`, the key its main thread would have. */
  key: string;
  id: string;
  title: string;
  icon: string | null;
  ts: number;
  preview: string;
  strong: boolean;
  badge: StateBadgeInput | null;
  busy: boolean;
};

/** The rooms of Conversas: rooms only (no DM, no group conversation, no smart Inbox), minus a room whose main thread
 *  is already a thread row (`keys`), the latest first. `line` is the room's last line (home/model.ts lastLine). */
export function conversaRooms(
  me: MeResult | null | undefined,
  keys: ReadonlySet<string>,
  rooms: readonly {
    id: string;
    title: string;
    icon: string | null;
    ts: number;
    line: string;
    unread: number | "dot" | null;
    conversation: boolean;
    busy: boolean;
  }[],
): ConversaRoom[] {
  return rooms
    .filter((room) => !room.conversation && !keys.has(`${room.id}/main`))
    .map((room) => {
      const here = needsYouHere(me, room.id);
      return {
        key: `${room.id}/main`,
        id: room.id,
        title: room.title,
        icon: room.icon,
        ts: room.ts,
        preview: room.line,
        strong: here.count > 0 || !!room.unread,
        badge: {
          waits: here.waits,
          count: here.count,
          unread: room.unread,
          level: me?.notification_level ?? "mentions",
        },
        busy: room.busy,
      };
    })
    .sort((a, b) => b.ts - a.ts);
}
