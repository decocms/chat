// What the Inbox's list and its right side share on a computer (Pamela's v2). The list stands in the app's sidebar
// (InboxList, in the place of the DM list) and the briefing or the open room beside it (HomeDesk): the row a briefing
// button lights, and the rows marked done here (they leave the list at once). One per app shell.
import { writable, type Writable } from "svelte/store";
import type { MeResult } from "../../../shared/schemas";
import type { InboxSnapshot } from "./inbox";
import {
  conversationRows,
  inboxListRows,
  threadInboxRows,
  waitingThreadRows,
  type ConversationRow,
  type InboxListRow,
} from "./threadInbox";

export type InboxDesk = {
  /** The row a briefing button or name points at (its key): the list lights it. */
  lit: Writable<string | null>;
  /** Rows marked done from the open thread: out of the list before the server's next read. */
  done: Writable<ReadonlySet<string>>;
};

export const createInboxDesk = (): InboxDesk => ({
  lit: writable(null),
  done: writable(new Set()),
});

/** The one list as both sides draw it: the threads (and the requests not loaded yet), the conversations, in order. */
export function deskRows(
  inbox: Pick<InboxSnapshot, "threads" | "phase" | "next">,
  me: MeResult | null | undefined,
  seen: Readonly<Record<string, number>>,
  done: ReadonlySet<string>,
): InboxListRow[] {
  return inboxListRows(
    [
      ...threadInboxRows(inbox.threads, me),
      ...waitingThreadRows(inbox.threads, me),
    ],
    conversationRows(me, seen),
    inbox.phase === "ready" && !inbox.next,
  ).filter((row) => !done.has(row.key));
}

/** The computer's sidebar in two halves (Gimenes): on top the Inbox ("Você" pinned, what asks something of you, then
 *  the threads for you), under it the other conversations (DMs and group conversations, newest first), each half with
 *  its own scroll. The conversations below have their own half, so none waits for the threads' pages (inboxListRows'
 *  cut is for one mixed list). The right side walks them in the same order (j/k, the next row after Done):
 *  `[...threads, ...talks]`. */
export function deskSides(
  inbox: Pick<InboxSnapshot, "threads" | "phase" | "next">,
  me: MeResult | null | undefined,
  seen: Readonly<Record<string, number>>,
  done: ReadonlySet<string>,
): { threads: InboxListRow[]; talks: InboxListRow[] } {
  const keep = (row: InboxListRow) => !done.has(row.key);
  const conversations = conversationRows(me, seen);
  const top = (row: ConversationRow) => row.pinned || !!row.request;
  return {
    threads: inboxListRows(
      [
        ...threadInboxRows(inbox.threads, me),
        ...waitingThreadRows(inbox.threads, me),
      ],
      conversations.filter(top),
      inbox.phase === "ready" && !inbox.next,
    ).filter(keep),
    talks: inboxListRows(
      [],
      conversations.filter((row) => !top(row)),
      true,
    ).filter(keep),
  };
}
