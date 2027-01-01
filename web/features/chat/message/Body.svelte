<script lang="ts">
  import ThreadCards from "../../room-sidebar/ThreadCards.svelte";
  import Content from "./Content.svelte";
  import Head from "./Head.svelte";
  import type { MessageView } from "./message.svelte";
  import Notice from "./Notice.svelte";
  import type { MessageProps } from "./types";
  import UnderRow from "./UnderRow.svelte";
  /** The column at the right: the author, what the message says, the threads it started, and the line under it. */
  const { view, ...props }: MessageProps & { view: MessageView } = $props();
  const scene = () => ({
    message: props.message,
    room: props.room,
    actions: props.actions,
    vb: props.vb,
  });
  /** The messages whose threads' cards come here: each run of a reminder has its own. */
  const starts = () => {
    if (props.origin || view.outgoing) return [];
    if (view.kind === "issue" || view.kind === "notice") return [];
    return (view.kind === "reminder" && props.message.group) || [props.message];
  };
</script>

<!-- The row under the message (chips on the left, faces on the right, on one middle line) is one 24px line right under the
     text, like one more line of it: it takes its own place, so the faces never sit on the next message (Gimenes). -->
<div
  data-message-body
  class={[
    "min-w-0 flex-1 space-y-1",
    // The block above the row under the message keeps no bottom margin (space-y): the chips and the faces hug the
    // text they belong to, and the gap comes after them (Gimenes).
    "[&>:has(+[data-reaction-row])]:mb-0",
  ]}
>
  {#if !view.continuous && !view.compact}<Head {...scene()} />{/if}
  {#if view.compact}<Notice kind={view.kind} {...scene()} />{:else}<Content
      {view}
      {...scene()}
      typing={props.typing}
      liveApps={props.liveApps}
    />{/if}
  {#if view.threading.error}<p
      role="alert"
      data-thread-error={props.message.id}
      class="m-0 mt-1 text-xs text-destructive-text"
    >
      {view.threading.error}
    </p>{/if}
  {#each starts() as source (source.id)}<ThreadCards
      room={props.room}
      messageId={source.id}
      actions={props.actions}
      vb={props.vb}
    />{/each}
  <!-- Not while the text is a box: its "esc / enter" line sits there. -->
  {#if !props.origin && !view.editing}<UnderRow {view} {...props} />{/if}
</div>
