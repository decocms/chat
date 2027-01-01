import type { Snippet } from "svelte";
import type { ListFilter } from "../../list-pills/model";
import type { RowShortcut } from "../../room-sidebar/threadRow";
import type { ApplicationInbox, InboxBinding } from "../inbox";
import type { ThreadInboxRow } from "../threadInbox";
import type { ConversationLine } from "./arrange";
import type { ThreadLook } from "./ThreadLine.svelte";

/** "Marcar como feita" on a row: `say` tells what it did. */
export type MarkRowDone = (
  binding: InboxBinding,
  row: ThreadInboxRow,
  say: (text: string) => void,
) => void;

/** What a page gives the Inbox's list (ThreadInbox). */
export type ThreadInboxProps = ThreadLook & {
  rows: readonly ThreadInboxRow[];
  /** The list's page is not in yet: the skeleton, and no row (a row drawn before the page would move when it
   *  comes). */
  loading?: boolean;
  /** A new page is on its way: the rows keep the order drawn last until it comes, so the list moves once, when its
   *  page and /api/me are both in (inbox.ts `phase`). A row that was not drawn goes to its place. */
  holding?: boolean;
  /** The row open beside the list (its key). */
  selected?: string | null;
  onopen: (row: ThreadInboxRow, event: MouseEvent) => void;
  /** The text when there is no row. */
  empty: string;
  /** More rows wait on the server: the foot of the list asks for them (onmore). */
  more?: boolean;
  /** `long`: the last page had no row for the pill, so ask for a longer one. */
  onmore?: (long?: boolean) => void;
  /** The next page is on its way: the loading row at the foot. */
  paging?: boolean;
  /** The last read failed: the foot says so, with "Tentar de novo" (`onretry`). */
  failed?: boolean;
  onretry?: () => void;
  /** The owner of the Inbox that can dismiss notifications. Pinned previews have no row menu. */
  menuOwner?: ApplicationInbox;
  /** The desktop list can mark a thread done and navigate away from its open pane. */
  onstatus?: MarkRowDone;
  /** DMs and groups share the threads' order. Each one is drawn by `conversation`. */
  conversations?: readonly ConversationLine[];
  /** The pill's filter (list-pills): Não lidas, Esperando você, Abertas. Left out: every row. */
  filter?: ListFilter;
  conversation?: Snippet<[string, RowShortcut | null]>;
  /** ⌘1 to ⌘8 open the first rows, as in a room's list: only the sidebar's list, the one that is always in view. */
  keys?: boolean;
  /** The rows with an unsent draft on this device, by row key (InboxNav, composer/drafts.ts `unsent`). */
  drafts?: ReadonlyMap<string, string>;
};
