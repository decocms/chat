<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
    ChatUnread,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import { rowKey } from "../../composer/outbox";
  import { newDay } from "../model";
  import UnreadDivider from "../UnreadDivider.svelte";
  import DayDivider from "./DayDivider.svelte";
  import RowContent from "./RowContent.svelte";
  import { clipClass, rowClass } from "./rowClass";
  import type { ChatView } from "./view.svelte";
  /** Each row in a grid of one track: a row that arrives opens its height from 0 (grid-template-rows), fades in and
   *  grows from 96%, as a new row in the user center (arrivals.ts). It is clipped only while it opens. */
  let {
    message,
    before,
    next,
    unread,
    view,
    room,
    vb,
    actions,
  }: {
    message: ChatMessage;
    before: ChatMessage | undefined;
    next: ChatMessage | undefined;
    /** The line of unread messages goes over this row. */
    unread: ChatUnread | null | undefined;
    view: ChatView;
    room: Room;
    vb: ChatBridge;
    actions: ChatActions;
  } = $props();
  const key = () => rowKey(message, room.me);
  const arriving = () => view.rows.arriving(key());
  const startsDay = () => newDay(before, message);
  function settle(event: AnimationEvent) {
    if (event.target === event.currentTarget) view.rows.settle(key());
  }
</script>

<div
  data-chat-row={message.id}
  data-chat-ts={message.ts}
  data-chat-arrive={arriving() || undefined}
  class={rowClass(arriving())}
  onanimationend={settle}
>
  <div class={clipClass(arriving())}>
    {#if unread}<UnreadDivider
        count={unread.count}
        {vb}
      />{/if}{#if startsDay()}<DayDivider
        ts={message.ts}
        {vb}
      />{/if}<RowContent
      {message}
      rowKey={key()}
      {before}
      {next}
      {view}
      {room}
      {vb}
      {actions}
    />
  </div>
</div>
