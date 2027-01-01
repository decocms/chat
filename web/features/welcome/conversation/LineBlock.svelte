<script lang="ts" module>
  /** The gap between two blocks of one speaker: one rule, everywhere in the conversation (Rafael): 12px between a line, a
   *  list, a card, the icon list, before and after a card alike; a new speaker keeps the chat's own gap. */
  const BLOCK_GAP = "pt-3";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Room } from "../../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import Message from "../../chat/Message.svelte";
  import { continues } from "../../chat/model";
  import { MESSAGE_AVATAR, MESSAGE_ROW } from "../../room-shell/shape";
  import type { WelcomeLine } from "../model";
  import { NO_ACTIONS } from "./chatParts";
  /** One line of the conversation: the chat's own message, or a card in a message's body column. */
  let {
    index,
    kind,
    message,
    previous,
    room,
    bridge,
    leaving,
    card,
  }: {
    index: number;
    kind: WelcomeLine["kind"];
    /** The line's words; a card can have none. */
    message: ChatMessage | null;
    /** The message before it, for the chat's grouping. */
    previous: ChatMessage | undefined;
    room: Room;
    bridge: ChatBridge;
    /** The conversation fades: its cards take nothing more. */
    leaving: boolean;
    card: Snippet;
  } = $props();
  const goesOn = () =>
    message ? previous && continues(previous, message) : true;
</script>

<div
  data-welcome-line={index}
  data-welcome-kind={kind}
  class={[
    "scroll-mt-4 animate-in transition-[padding] duration-300 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:0.5rem] motion-reduce:animate-none motion-reduce:transition-none",
    index > 0 && goesOn() && BLOCK_GAP,
  ]}
>
  {#if message}<Message
      {message}
      {previous}
      vb={bridge}
      {room}
      actions={NO_ACTIONS}
      still
    />{/if}
  {#if kind !== "guide" && kind !== "you"}
    <!-- A card goes in the body column of the message above it (the chat's row shape). Nothing around it clips: a clip
         cut the focus rings, borders and shadows at the card's edges (Rafael: "cortando cards e inputs"). min-w-0 keeps
         a card in its column on a phone. -->
    <div class={[MESSAGE_ROW, "px-3"]} inert={leaving}>
      <div class={MESSAGE_AVATAR}></div>
      <div class="min-w-0 flex-1">{@render card()}</div>
    </div>{/if}
</div>
