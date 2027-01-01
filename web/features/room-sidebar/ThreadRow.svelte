<script lang="ts">
  // A thread's row, the one component of every list of threads: a room's (InboxList) and the Inbox's (ThreadInbox:
  // the sidebar, a phone's Threads, a pinned room's). It draws InboxRow (the row's box, which a DM uses too) with what
  // a thread has: who opened it, its last line, its one end slot (RowEnd), its tooltip and its keys (⌘1, on hover).
  // What waits on you there (`ask`) takes the last line's place. A list changes only what locates the room, `room` (the
  // Inbox: the room's name before the last line). Every room's thread has the 50/50 icon (thread a2bc8406).
  import InboxRow from "./InboxRow.svelte";
  import RowEnd from "./RowEnd.svelte";
  import { inboxCreatorAvatar } from "./inbox";
  import RoomThreadFace from "./row/RoomThreadFace.svelte";
  import { dataAttributes } from "./row/row";
  import ThreadFace from "./row/ThreadFace.svelte";
  import type { ThreadRowProps } from "./row/types";
  import { askView, whyLines } from "./threadAsk";
  import { draftLine, lastLine, threadTip } from "./threadRow";
  const props: ThreadRowProps = $props();
  const time = $derived(props.at ? props.ago(props.at) : null);
  const asked = $derived(
    props.ask && askView(props.ask, props.name, props.lang, props.t),
  );
  const face = $derived(
    inboxCreatorAvatar(
      props.creator.author,
      props.creator.agent,
      props.avatarVersion,
    ),
  );
  const roomTile = () => props.room ?? props.tile;
  const tip = () =>
    threadTip(
      {
        ...props.about,
        title: props.title,
        progress: props.progress,
        last: time,
        why: whyLines(asked, props.about.why, props.t),
      },
      props.t,
    );
  const labels = () => ({ you: props.t("Você") });
</script>

<InboxRow
  {...dataAttributes(props)}
  selected={props.selected}
  strong={props.strong}
  onopen={props.onopen}
  menu={props.menu}
  menuOpen={props.menuOpen}
  shortcut={props.shortcut}
  badge={props.done ? null : props.badge}
  title={props.title}
  {time}
  done={props.done}
  ask={asked}
  muted={props.done}
  place={props.room?.title}
  draft={draftLine(props.draft, props.t)}
  preview={lastLine(props)}
  tip={tip()}
  labels={labels()}
  t={props.t}
>
  {#snippet end()}<RowEnd
      badge={props.badge}
      progress={props.progress}
      done={props.done}
      t={props.t}
    />{/snippet}
  {#snippet avatar()}{@const tile = roomTile()}{#if tile}<RoomThreadFace
        title={tile.title}
        icon={tile.icon}
        person={face.person}
      />{:else}<ThreadFace
        person={face.person}
        agent={face.agent}
      />{/if}{/snippet}
</InboxRow>
