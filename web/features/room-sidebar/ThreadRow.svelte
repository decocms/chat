<script lang="ts">
  // A thread's row, the one component of every list of threads: a room's (InboxList) and the Inbox's (ThreadInbox:
  // the sidebar, a phone's Threads, a pinned room's). It draws InboxRow (the row's box, which a DM uses too) with what
  // a thread has: who opened it, its last line, its one end slot (RowEnd), its tooltip and its keys (⌘1, on hover).
  // A list changes only small parts: `room` (the Inbox: the room's name before the last line, and its tile in the
  // avatar's corner in place of the person's face) and `ask` (the Inbox: what waits on you, in the last line's place).
  import type { ComponentProps } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import InboxRow from "./InboxRow.svelte";
  import RowEnd from "./RowEnd.svelte";
  import { inboxCreatorAvatar } from "./inbox";
  import {
    threadPreview,
    threadTip,
    type ThreadRowAbout,
    type ThreadRowCopy,
    type ThreadRowLast,
  } from "./threadRow";
  type Row = ComponentProps<typeof InboxRow>;
  let {
    title,
    at,
    done,
    progress,
    badge,
    creator,
    last,
    replies = 0,
    about,
    draft,
    room,
    me,
    name,
    avatarVersion,
    ago,
    t,
    ...rest
  }: Pick<
    Row,
    | "selected"
    | "strong"
    | "badge"
    | "ask"
    | "onopen"
    | "menu"
    | "menuOpen"
    | "shortcut"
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
    /** The thread's room, in a list of more than one room. */
    room?: { title: string; icon: string | null; lang: "pt" | "en" };
    /** Your email. */
    me: string;
    name: (email: string) => string;
    avatarVersion: (email: string) => number | null | undefined;
    ago: (ts: number) => string;
    t: ThreadRowCopy;
    [key: `data-${string}`]: string | undefined;
  } = $props();
  const time = $derived(at ? ago(at) : null);
  const face = $derived(
    inboxCreatorAvatar(creator.author, creator.agent, avatarVersion),
  );
</script>

<InboxRow
  {...rest}
  {title}
  {time}
  {done}
  badge={done ? null : badge}
  muted={done}
  place={room?.title}
  draft={draft ? { label: t("Rascunho"), text: draft } : null}
  preview={last
    ? threadPreview(last, me, name, t)
    : replies
      ? {
          text:
            replies === 1
              ? t("1 resposta")
              : t("{n} respostas", { n: replies }),
          who: null,
        }
      : null}
  tip={threadTip({ title, progress, last: time, ...about }, t)}
  labels={{ you: t("Você") }}
  {t}
>
  {#snippet end()}<RowEnd {badge} {progress} {done} {t} />{/snippet}
  {#snippet avatar()}<span class="relative block size-8 max-md:size-10"
      ><Avatar
        subject={face.agent ?? face.person}
        size={face.agent ? "base" : "xs"}
        class={face.agent
          ? "size-8 text-base max-md:size-10 max-md:text-lg"
          : "size-8 max-md:size-10"}
      />{#if room}<RoomAvatar
          title={room.title}
          icon={room.icon}
          lang={room.lang}
          size="2xs"
          class="absolute -right-1 -bottom-1 rounded-sm ring-2 ring-sidebar max-md:ring-background"
        />{:else if face.agent}<Avatar
          subject={face.person}
          size="xs"
          class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
        />{/if}</span
    >{/snippet}
</InboxRow>
