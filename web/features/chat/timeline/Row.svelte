<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
    ChatOutbox,
    ChatUnread,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import { newDay } from "../model";
  import UnreadDivider from "../UnreadDivider.svelte";
  import DayDivider from "./DayDivider.svelte";
  import RowContent from "./RowContent.svelte";
  import type { ChatView } from "./view.svelte";
  /** Each row in a grid of one track: a row that arrives opens its height from 0 (grid-template-rows), fades in and
   *  grows from 96%, as a new row in the user center (arrivals.ts). It is clipped only while it opens. */
  let {
    message,
    rowKey,
    before,
    next,
    unread,
    view,
    room,
    vb,
    actions,
    outbox,
  }: {
    message: ChatMessage;
    rowKey: string | number;
    before: ChatMessage | undefined;
    next: ChatMessage | undefined;
    /** The line of unread messages goes over this row. */
    unread: ChatUnread | null | undefined;
    view: ChatView;
    room: Room;
    vb: ChatBridge;
    actions: ChatActions;
    outbox: ChatOutbox | undefined;
  } = $props();
  const arriving = () => view.rows.arriving(rowKey);
  const startsDay = () => newDay(before, message);
  function settle(event: AnimationEvent) {
    if (event.target === event.currentTarget) view.rows.settle(rowKey);
  }
</script>

<div
  data-chat-row={message.id}
  data-chat-ts={message.ts}
  data-chat-arrive={arriving() || undefined}
  class="grid grid-cols-[minmax(0,1fr)] origin-top {arriving()
    ? 'animate-row-arrive motion-reduce:animate-none'
    : ''}"
  onanimationend={settle}
>
  <div class="min-h-0 {arriving() ? 'overflow-hidden' : ''}">
    {#if unread}<UnreadDivider
        count={unread.count}
        {vb}
      />{/if}{#if startsDay()}<DayDivider
        ts={message.ts}
        {vb}
      />{/if}<RowContent
      {message}
      {rowKey}
      {before}
      {next}
      {view}
      {room}
      {vb}
      {actions}
      {outbox}
    />
  </div>
</div>
