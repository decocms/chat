<script lang="ts">
  import { rowKey } from "../composer/outbox";
  import { forwardPicking, forwardSelection } from "../forward/selection";
  import type { ChatProps } from "../../app/chatTypes";
  import DayPill from "./DayPill.svelte";
  import { startedThread } from "./threadUndo";
  import DoneCard from "./timeline/DoneCard.svelte";
  import EmptyThread from "./timeline/EmptyThread.svelte";
  import ForwardDialog from "./timeline/ForwardDialog.svelte";
  import LatestButton from "./timeline/LatestButton.svelte";
  import LoneLine from "./timeline/LoneLine.svelte";
  import OlderMessages from "./timeline/OlderMessages.svelte";
  import OriginCard from "./timeline/OriginCard.svelte";
  import ProductionCard from "./timeline/ProductionCard.svelte";
  import Row from "./timeline/Row.svelte";
  import { copySelection } from "./timeline/transcript";
  import { createChatView } from "./timeline/view.svelte";
  /** The conversation of a room or a thread. */
  const props: ChatProps = $props();
  const unsent = $derived(props.outbox?.items);
  const view = createChatView(() => props, {
    unsent: () => $unsent ?? [],
    selection: () => $forwardSelection,
    picking: () => $forwardPicking,
    started: () => $startedThread,
  });
  const copy = (event: ClipboardEvent) =>
    copySelection(event, props.list, props.vb);
  const keyAt = (i: number) => {
    const row = view.rows.all[i];
    return row ? rowKey(row, props.room.me) : "";
  };
</script>

<svelte:window onkeydown={view.forwarding.leave} />
{#key props.room.id + ":" + props.thread}
  <!-- At the foot of the chat (Gimenes, as in WhatsApp and iMessage): with few messages the conversation is next to
       the composer and the space is above it; a new message comes in at the bottom and the others move up. When it
       fills the chat it scrolls as before. `mt-auto` in the column of the scroller (RoomLayoutFrame, data-room-chat),
       not justify-content: flex-end on the scroller, which makes the start of a long chat unreachable. The timeline is
       at least as tall as the chat and puts its rows at its own foot (justify-end inside it, which keeps the start
       reachable: it only grows), so its box does not move when older messages land above a short conversation and the
       rows at the foot stay put (Gimenes, df22340d msg 3296: a DM's CLS). -->
  <section
    data-chat-timeline
    class="mt-auto flex min-h-full shrink-0 flex-col justify-end pb-6 font-sans text-sm text-foreground"
    oncopy={copy}
  >
    <DayPill vb={props.vb} />
    <!-- One line per page of history: older messages land under it, and the next page gets a new line over them, so
         the line never moves (a moved line counts as a layout shift, msg 3296). surface.ts observes the new one. -->
    {#if props.more}{#key keyAt(0)}<OlderMessages
          onload={props.onloadolder}
          vb={props.vb}
        />{/key}{/if}
    {#if props.origin}<OriginCard
        origin={props.origin}
        room={props.room}
        thread={props.thread}
        replyCount={props.replyCount ?? 0}
        undoable={view.undo.offered}
        onundo={view.undo.undo}
        vb={props.vb}
        actions={props.actions}
      />{/if}
    {#each view.rows.all as message, i (rowKey(message, props.room.me))}<Row
        {message}
        rowKey={rowKey(message, props.room.me)}
        before={i ? view.rows.all[i - 1] : props.previous}
        next={view.rows.all[i + 1]}
        unread={i === view.rows.unreadAt ? props.unread : null}
        {view}
        room={props.room}
        vb={props.vb}
        actions={props.actions}
        outbox={props.outbox}
      />{/each}
    {#if view.empty}<EmptyThread thread={props.thread} vb={props.vb} />{/if}
    {#if view.presence.alone}<LoneLine
        footer={view.presence.alone}
        actions={props.actions}
        vb={props.vb}
      />{/if}
    {#if view.done}<DoneCard epic={view.done} vb={props.vb} />{/if}
    {#if view.production.prod}<ProductionCard
        prod={view.production.prod}
        changes={view.production.changes}
        ondismiss={view.production.dismiss}
        vb={props.vb}
      />{/if}
    {#if props.onlatest}<LatestButton
        below={props.below}
        onlatest={props.onlatest}
        onmention={props.onmention}
        vb={props.vb}
      />{/if}
  </section>
{/key}
<ForwardDialog forwarding={view.forwarding} vb={props.vb} />
