<script lang="ts">
  import type {
    ChatActions,
    ChatBridge,
    ChatProps,
  } from "../../../app/chatTypes";
  import Message from "../Message.svelte";
  import UnreadDivider from "../UnreadDivider.svelte";
  import DayDivider from "./DayDivider.svelte";
  import { createChatRow, type RowProps } from "./rowNow.svelte";
  import { clipClass, rowClass } from "./rowClass";
  import SmallLine from "./SmallLine.svelte";
  import type { ChatView } from "./view.svelte";
  /** Each row in a grid of one track: a row that arrives opens its height from 0 (grid-template-rows), fades in and
   *  grows from 96%, as a new row in the user center (arrivals.ts). It is clipped only while it opens. Nearly every row
   *  is a message, so it is drawn here, with no component between. */
  const props: RowProps & {
    /** The line of unread messages goes over this row. */
    unread: ChatProps["unread"];
    view: ChatView;
    vb: ChatBridge;
    actions: ChatActions;
  } = $props();
  const row = createChatRow(() => props);
  function settle(event: AnimationEvent) {
    if (event.target === event.currentTarget) row.settle();
  }
</script>

<div
  data-chat-row={props.message.id}
  data-chat-ts={props.message.ts}
  data-chat-arrive={row.now.arriving || undefined}
  class={rowClass(row.now.arriving)}
  onanimationend={settle}
>
  <div class={clipClass(row.now.arriving)}>
    {#if props.unread || row.now.startsDay}{#if props.unread}<UnreadDivider
          count={props.unread.count}
          vb={props.vb}
        />{/if}{#if row.now.startsDay}<DayDivider
          ts={props.message.ts}
          now={props.view.presence.now}
          vb={props.vb}
        />{/if}{/if}{#if row.now.isMessage}<Message
        message={props.message}
        previous={row.now.previous}
        typing={row.now.typing}
        vb={props.vb}
        room={props.room}
        actions={props.actions}
        footer={row.now.footer}
        line={row.now.line}
        fresh={row.fresh}
        onpick={props.view.forwarding.pick}
        chipMotion={row.now.chipMotion}
        quiet={row.now.quiet}
        answered={row.now.answered}
        liveApps={props.view.rows.liveApps}
        onretry={props.view.outbox?.retry}
        ondiscard={props.view.outbox?.discard}
      />{:else}<SmallLine
        message={props.message}
        view={props.view}
        room={props.room}
        vb={props.vb}
        actions={props.actions}
      />{/if}
  </div>
</div>
