<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import { askDone } from "../../composer/asks";
  import ThreadCards from "../../room-sidebar/ThreadCards.svelte";
  import { systemFooter } from "../model";
  import SystemLine from "../SystemLine.svelte";
  import type { ChatView } from "./view.svelte";
  /** System lines (presence lines, chat's reminders, deploy banners and your Claude's answered questions) in a row are
   *  one small centered line with the faces of the agents they woke; a hover or a tap opens each line (SystemLine). */
  let {
    id,
    lines,
    view,
    room,
    vb,
    actions,
  }: {
    id: number;
    lines: readonly ChatMessage[];
    view: ChatView;
    room: Room;
    vb: ChatBridge;
    actions: ChatActions;
  } = $props();
  const ask = (line: ChatMessage) => askDone(room, line, view.rows.replies);
  const footer = $derived.by(() => systemFooter(lines, view.presence.footers));
</script>

<SystemLine
  {lines}
  {footer}
  statuses={view.presence.statuses}
  {ask}
  {vb}
/>{#if lines.length === 1}<!-- A line alone may have started a thread: its card stays under it. -->
  <div class="flex justify-center px-3">
    <ThreadCards {room} messageId={id} {actions} {vb} />
  </div>{/if}
