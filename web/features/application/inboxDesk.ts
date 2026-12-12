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
