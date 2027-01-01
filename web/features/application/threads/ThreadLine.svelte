<script lang="ts" module>
  import type { InboxThread } from "../../../../shared/schemas";
  import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
  import type { BadgeCopy } from "../../waits/badge";

  /** What every row of one list shares. */
  export type ThreadLook = {
    /** Your email: your own last line reads "✓✓ Você:". */
    me: string;
    lang: "pt" | "en";
    t: BadgeCopy &
      ((pt: string, vars?: Record<string, string | number>) => string);
    ago: (ts: number) => string;
    name: (email: string) => string;
    avatarVersion: (email: string) => number | null | undefined;
    /** A room's icon (its tile in the row's corner), by id; null: the marble its name draws. Required, as `lang`: a
     *  list that left it out drew every room's marble on a phone where the computer drew its icon (Gimenes, df22340d
     *  msg 3484). Pass home/model.ts `roomIconById`. */
    roomIcon: (bookId: string) => string | null;
  };
  export type OpenRowMenu = (trigger: HTMLElement, point?: MenuPoint) => void;

  const lastLine = (last: InboxThread["last"]) =>
    last && {
      author: last.author,
      text: last.text,
      kind: last.kind,
      agentName: last.name,
      via: last.via,
    };
</script>

<script lang="ts">
  import ThreadRow from "../../room-sidebar/ThreadRow.svelte";
  import type { RowShortcut } from "../../room-sidebar/threadRow";
  import type { ThreadInboxRow } from "../threadInbox";
  /** One thread of the Inbox's list, in the room's own thread row (ThreadRow), with its room's tile. */
  const props: {
    row: ThreadInboxRow;
    look: ThreadLook;
    /** Your unsent text there, on this device. */
    draft: string | undefined;
    selected: boolean;
    shortcut: RowShortcut | null;
    menu: OpenRowMenu | undefined;
    menuOpen: boolean;
    onopen: (row: ThreadInboxRow, event: MouseEvent) => void;
  } = $props();
  const row = $derived(props.row);
  const item = $derived(row.item);
  const creator = () => ({ author: item.creator, agent: item.creator_agent });
  const about = () => ({
    status: row.known ? row.status : null,
    why: item.why,
  });
  const room = () => ({
    title: item.room,
    icon: props.look.roomIcon(item.book_id),
  });
  const nameOf = (email: string) =>
    (email === item.last?.author && item.last.author_name) ||
    props.look.name(email);
  const open = (event: MouseEvent) => props.onopen(row, event);
</script>

<ThreadRow
  data-thread-inbox-row={row.key}
  data-inbox-open=""
  data-done={row.done ? "" : undefined}
  data-inbox-waiting={row.ask?.kind}
  selected={props.selected}
  title={item.title}
  at={item.ts}
  strong={row.strong}
  done={row.done}
  progress={item.tasks}
  creator={creator()}
  last={lastLine(item.last)}
  about={about()}
  draft={props.draft}
  badge={row.badge}
  ask={row.ask}
  lang={props.look.lang}
  room={room()}
  me={props.look.me}
  name={nameOf}
  avatarVersion={props.look.avatarVersion}
  ago={props.look.ago}
  t={props.look.t}
  onopen={open}
  menu={props.menu}
  menuOpen={props.menuOpen}
  shortcut={props.shortcut}
/>
