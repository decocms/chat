<script lang="ts">
  import ThreadCards from "../room-sidebar/ThreadCards.svelte";
  import { forwardSelection } from "../forward/selection";
  import { MESSAGE_AVATAR, MESSAGE_ROW } from "../room-shell/shape";
  import Icon from "../../lib/studio/Icon.svelte";
  import { editingMessage } from "./editing";
  import AuthorFace from "./message/AuthorFace.svelte";
  import Content from "./message/Content.svelte";
  import Head from "./message/Head.svelte";
  import { timeTip } from "./message/look";
  import Margin from "./message/Margin.svelte";
  import { createMessageView } from "./message/message.svelte";
  import Notice from "./message/Notice.svelte";
  import PickBox from "./message/PickBox.svelte";
  import Quote from "./message/Quote.svelte";
  import { BODY, rowClass, SWIPE } from "./message/rowClass";
  import Toolbar from "./message/Toolbar.svelte";
  import type { MessageProps } from "./message/types";
  import UnderRow from "./message/UnderRow.svelte";
  import { swipeMessage } from "./swipe";
  /** One message of a chat: who wrote it, what it says, what is under it, and its actions. What every message draws is
   *  here: a part of its own costs each row more nodes and more work. The rare parts are components. */
  const props: MessageProps = $props();
  const view = createMessageView(() => props, {
    selection: () => forwardSelection.current,
    editing: () => editingMessage.current,
  });
  const { toolbar, attention } = view;
  const look = $derived(rowClass(view, !!props.origin));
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
  class={look}
>
  <!-- What letting go of a swipe does (Gui #2668): the reply icon comes out past the message's left edge as it slides,
       grows, and turns darker where letting go replies: gray, like WhatsApp (Gimenes #4533, #4549). The rest is in the
       sheet a long press opens (Gimenes #4440). -->
  <span aria-hidden="true" class={SWIPE}
    ><Icon icon="reverse-left" size={16} /></span
  >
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
      {#if view.margin === "time"}<time
          title={timeTip(props.message, props.vb)}
          class="-mx-3 block text-center text-xs leading-6 whitespace-nowrap text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
          >{props.vb.hhmm(props.message.ts)}</time
        >{:else if view.margin === "face"}<AuthorFace
          message={props.message}
          room={props.room}
          actions={props.actions}
          vb={props.vb}
        />{:else}<Margin kind={view.kind} />{/if}
    </div>
    <!-- The row under the message (chips on the left, faces on the right, on one middle line) is one 24px line right
         under the text, like one more line of it: it takes its own place, so the faces never sit on the next message
         (Gimenes). -->
    <div data-message-body class={BODY}>
      {#if view.head}<Head
          message={props.message}
          room={props.room}
          actions={props.actions}
          vb={props.vb}
        />{/if}
      {#if view.compact}<Notice
          kind={view.kind}
          message={props.message}
          room={props.room}
          actions={props.actions}
          vb={props.vb}
        />{:else}<Content
          {view}
          message={props.message}
          room={props.room}
          actions={props.actions}
          vb={props.vb}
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
      {#each view.starts as source (source.id)}<ThreadCards
          room={props.room}
          messageId={source.id}
          actions={props.actions}
          vb={props.vb}
        />{/each}
      {#if view.under}<UnderRow {view} {...props} />{/if}
    </div>
  </div>
  <!-- No toolbar while the text is a box, while messages are picked, or before the room has the message. Before the
       first hover or focus, one button stands for it, for the keyboard. -->
  {#if !here() || !sent() || view.editing}{:else if toolbar.shown}<Toolbar
      {view}
      message={props.message}
      room={props.room}
      actions={props.actions}
      vb={props.vb}
    />{:else}<button
      type="button"
      data-message-toolbar-entry
      data-chat-hover-only
      class="sr-only pointer-coarse:hidden"
      aria-label={props.vb.t("Ações desta mensagem")}
      onfocus={toolbar.enter}
      onclick={toolbar.enter}
    ></button>{/if}
</article>
