<script lang="ts">
  import { forwardSelection } from "../forward/selection";
  import { MESSAGE_AVATAR, MESSAGE_ROW } from "../room-shell/shape";
  import { editingMessage } from "./editing";
  import Body from "./message/Body.svelte";
  import Margin from "./message/Margin.svelte";
  import { createMessageView } from "./message/message.svelte";
  import PickBox from "./message/PickBox.svelte";
  import Quote from "./message/Quote.svelte";
  import { rowClass } from "./message/rowClass";
  import SwipeMark from "./message/SwipeMark.svelte";
  import Toolbar from "./message/Toolbar.svelte";
  import type { MessageProps } from "./message/types";
  import { swipeMessage } from "./swipe";
  /** One message of a chat: who wrote it, what it says, what is under it, and its actions. */
  const props: MessageProps = $props();
  const view = createMessageView(() => props, {
    selection: () => $forwardSelection,
    editing: () => $editingMessage,
  });
  const { toolbar, attention } = view;
  const here = () => !view.selecting && !props.still;
  const sent = () => !view.outgoing;
  const pickState = () => {
    if (!view.pickable) return undefined;
    return view.picked ? "on" : "off";
  };
</script>

<article
  id={props.origin || view.outgoing ? undefined : `m${props.message.id}`}
  data-chat-message={sent() ? props.message.id : undefined}
  data-outgoing={view.outgoing?.status}
  data-message-kind={view.kind}
  data-continuous={view.continuous || undefined}
  data-fire-hot={view.fireHot}
  data-waiting={view.waiting}
  data-mentions-me={view.mentionsMe || undefined}
  data-editing={view.editing || undefined}
  {@attach attention.highlight}
  use:swipeMessage={view.touch}
  bind:this={view.article}
  data-forward-pick={pickState()}
  onpointerenter={here() ? toolbar.show : undefined}
  onfocusin={here() ? toolbar.show : undefined}
  onclickcapture={view.pick}
  class={rowClass(view, !!props.origin)}
>
  <SwipeMark />
  {#if props.message.reply_to}<Quote
      replyTo={props.message.reply_to}
      message={props.message}
      room={props.room}
      actions={props.actions}
      vb={props.vb}
    />{/if}
  <!-- The row's shape is shared with the room's loading state (room-shell/shape.ts). -->
  <div data-message-row class={[MESSAGE_ROW, view.selecting && "relative"]}>
    {#if view.pickable}<PickBox
        messageId={props.message.id}
        picked={view.picked}
        continuous={view.continuous}
        vb={props.vb}
      />{/if}
    <div data-message-avatar class={MESSAGE_AVATAR}>
      <Margin
        kind={view.kind}
        continuous={view.continuous}
        message={props.message}
        room={props.room}
        actions={props.actions}
        vb={props.vb}
      />
    </div>
    <Body {view} {...props} />
  </div>
  <!-- No toolbar while the text is a box, while messages are picked, or before the room has the message. -->
  {#if here() && sent() && !view.editing}<Toolbar
      {view}
      message={props.message}
      room={props.room}
      actions={props.actions}
      vb={props.vb}
    />{/if}
</article>
