import type { Snippet } from "svelte";
import type { OpenRoomMenu } from "../../app-navigation/roomMenuTrigger";
import type { BadgeCopy, StateBadgeInput } from "../../waits/badge";
import type { InboxPreviewWho, inboxCreatorAvatar } from "../inbox";
import type { InboxAsk } from "../threadAsk";
import type {
  ThreadRowAbout,
  ThreadRowCopy,
  ThreadRowLast,
} from "../threadRow";

/** What an inbox row draws (InboxRow.svelte). */
export type InboxRowProps = {
  /** Pinned on top of its list (the Inbox's "chat"): a pin after the title, with these words for a screen reader. */
  pinned?: string | null;
  /** A link (a DM) or, without it, a button (a thread). */
  href?: string;
  selected?: boolean;
  title: string;
  /** Where the row is (the Inbox: the room's name), at the start of the preview line ("room · Ana: …"). A room's
   *  own rows have none. */
  place?: string | null;
  time?: string | null;
  /** How many items the row stands for, beside the time: the number, and its words ("3 mensagens"). */
  count?: { n: number; label: string } | null;
  /** Unread: a bolder title and time. */
  strong?: boolean;
  /** A done thread: a quieter title. */
  muted?: boolean;
  /** A done thread: a ✓, and its avatar at 45%. */
  done?: boolean;
  /** Who wrote last, WhatsApp style: "✓✓ Você: …", "<agent mark> claude: …", "<b>Ana:</b> …", or the text alone.
   * The "Name:" is the preview's muted ink at medium weight, as WhatsApp's: never the title's color or bold. */
  preview?: { text: string; who: InboxPreviewWho } | null;
  /** An unsent draft of this thread on this device, WhatsApp style: it takes the preview's place, as a pencil and
   *  "Rascunho: …" with the label in the warning color. */
  draft?: { label: string; text: string } | null;
  /** The preview is still loading. */
  pending?: boolean;
  /** The row's one state badge (waits/badge.ts): what waits on you, else unread, else a thread of yours. */
  badge?: StateBadgeInput | null;
  /** The app's copy, for the badge's label and tooltip. */
  t: BadgeCopy;
  /** A thread's one slot at the end of the preview line (RowEnd), in place of the badge and the ✓. The badge still
   *  gives the tooltip its lines. */
  end?: Snippet;
  /** On hover, the app's tooltip (portalled: never under the next row): its lines, the first one bolder. */
  tip?: string[];
  labels: { you: string };
  avatar: Snippet;
  onopen: (event: MouseEvent) => void;
  /** A thread: a right-click, a long press or Shift+F10 on the row opens its menu (roomMenuTrigger). */
  menu?: OpenRoomMenu;
  /** The row's menu is open: the row reads as hovered and its tooltip stays away. */
  menuOpen?: boolean;
  /** A row among the list's first ones: its keys as the hint writes them ("⌘1", only while the pointer is on
   *  the row), its keys for `aria-keyshortcuts`, and the tooltip's line. The modifier with the digit opens the row
   *  (rowKeys.ts, in InboxList and ThreadInbox). */
  shortcut?: { hint: string; aria: string; tip: string } | null;
  /** What waits on you here (threadAsk.ts askView): the reason takes the preview's place after the room.
   *  No priority pill (Pamela, 2026-12-17: the priority shows only in chat's summary). The request's words and the
   *  next action are in the tooltip: the row keeps two lines (Gimenes #12975). */
  ask?: {
    reason: string;
    text: string;
    next: string;
    /** "Próxima ação", for a screen reader before `next`. */
    nextLabel: string;
  } | null;
  [key: `data-${string}`]: string | undefined;
};

/** What a thread's row draws (ThreadRow.svelte). */
export type ThreadRowProps = Pick<
  InboxRowProps,
  "selected" | "strong" | "badge" | "onopen" | "menu" | "menuOpen" | "shortcut"
> & {
  title: string;
  /** The last interaction, ms since the epoch; 0: none. */
  at: number;
  done: boolean;
  progress: { done: number; total: number };
  /** Who opened it, and with which agent: the avatar. */
  creator: {
    author: string | null;
    agent: Parameters<typeof inboxCreatorAvatar>[1];
  };
  last: ThreadRowLast | null;
  /** The thread's replies when its last line is not loaded: their number takes its place. */
  replies?: number;
  /** What only the tooltip says. */
  about: ThreadRowAbout;
  /** Your unsent draft there, on this device. */
  draft?: string;
  /** The thread's room, in a list of more than one room: its name before the last line, and its icon. */
  room?: { title: string; icon: string | null };
  /** The room's icon in a list of one room's threads (InboxList): the 50/50 icon without the name. */
  tile?: { title: string; icon: string | null };
  /** What waits on you there (threadAsk.ts inboxAsk), or null. */
  ask: InboxAsk | null;
  lang: "pt" | "en";
  /** Your email. */
  me: string;
  name: (email: string) => string;
  avatarVersion: (email: string) => number | null | undefined;
  ago: (ts: number) => string;
  t: ThreadRowCopy;
  [key: `data-${string}`]: string | undefined;
};
