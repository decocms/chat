<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
    ChatProps,
  } from "../../../app/chatTypes";
  import type { Room } from "../../../../shared/room";
  import { rowKey } from "../../composer/outbox";
  import Message from "../Message.svelte";
  import { newDay } from "../model";
  import UnreadDivider from "../UnreadDivider.svelte";
  import DayDivider from "./DayDivider.svelte";
  import { clipClass, rowClass } from "./rowClass";
  import { followed, isMessageRow } from "./rows";
  import SmallLine from "./SmallLine.svelte";
  import type { ChatView } from "./view.svelte";
  /** Each row in a grid of one track: a row that arrives opens its height from 0 (grid-template-rows), fades in and
   *  grows from 96%, as a new row in the user center (arrivals.ts). It is clipped only while it opens. Nearly every row
   *  is a message, so it is drawn here, with no component between. */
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
    unread: ChatProps["unread"];
    view: ChatView;
    room: Room;
    vb: ChatBridge;
    actions: ChatActions;
  } = $props();
  const key = () => rowKey(message, room.me);
  const arriving = $derived(view.rows.arriving(key()));
  const isMessage = $derived(isMessageRow(room, message, view.rows.replies));
  const previous = $derived(followed(room, before, message, view.rows.replies));
  const fresh = (face: string) => view.presence.isFresh(key(), face);
  const sending = (row: ChatMessage | undefined) =>
    row?.outgoing?.status === "sending";
  // Of your messages on their way, only the last one says so.
  const quiet = () => sending(message) && sending(next);
  const startsDay = () => newDay(before, message);
  function settle(event: AnimationEvent) {
    if (event.target === event.currentTarget) view.rows.settle(key());
  }
</script>

<div
  data-chat-row={message.id}
  data-chat-ts={message.ts}
  data-chat-arrive={arriving || undefined}
  class={rowClass(arriving)}
  onanimationend={settle}
>
  <div class={clipClass(arriving)}>
    {#if unread}<UnreadDivider
        count={unread.count}
        {vb}
      />{/if}{#if startsDay()}<DayDivider
        ts={message.ts}
        now={view.presence.now}
        {vb}
      />{/if}{#if isMessage}<Message
        {message}
        {previous}
        typing={room.typing[message.id]}
        {vb}
        {room}
        {actions}
        footer={view.presence.footers.get(message.id)}
        line={view.presence.hasLine(key())}
        {fresh}
        onpick={view.forwarding.pick}
        chipMotion={view.rows.chips.get(message.id)}
        quiet={quiet()}
        answered={view.rows.answered.has(message.id)}
        liveApps={view.rows.liveApps}
        onretry={view.outbox?.retry}
        ondiscard={view.outbox?.discard}
      />{:else}<SmallLine {message} {view} {room} {vb} {actions} />{/if}
  </div>
</div>
