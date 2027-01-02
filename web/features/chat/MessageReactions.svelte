<script lang="ts">
  // Emoji reactions (Gui #2724): chips under the message (yours highlighted, who reacted in a hover card), a click toggles yours;
  // the quick ones live in the hover toolbar, with the actions (Valls); 🙂 next to the chips opens every emoji in a popover. The Book keeps them
  // (messages.reactions) and pushes a "reactions" event.
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import type { ChipMotion } from "./arrivals";
  import AddReaction from "./chips/AddReaction.svelte";
  import Chip from "./chips/Chip.svelte";
  import { chipsOf } from "./chips/chips";
  import { optimisticReactions } from "./optimisticReactions";
  let {
    message,
    roomId,
    me,
    motions,
    left,
    onleft = () => {},
    actions,
    vb,
  }: {
    message: ChatMessage;
    roomId: string;
    me: string;
    /** The chips that pop in, whose count moves or that leave, after the message was drawn (arrivals.ts). */
    motions?: ReadonlyMap<string, ChipMotion>;
    /** The leaving chips that already folded away (`leaveKey`), kept by Message: its row goes with the last one. */
    left?: ReadonlySet<string>;
    onleft?: (key: string) => void;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  // The emoji popover. While it is open the row stays as it was (the quick ones too): the pointer is in the popover,
  // not on the message, and nothing under it moves or disappears.
  let open = $state(false);
  function setOpen(value: boolean) {
    open = value;
  }
  const chips = $derived(chipsOf(message, motions, left));
  // At once (optimisticReactions.ts): the chip moves now; a refusal puts it back and shakes it.
  function react(emoji: string) {
    optimisticReactions.toggle(roomId, message, emoji, me, actions.request);
  }
  // A chip whose new reaction was refused is a leaving chip for a moment (arrivals.ts, `gone`), so it still shakes.
  const shaking = (emoji: string) =>
    optimisticReactions.failed(roomId, message.id, emoji);
</script>

<!-- The chips (yours highlighted, who reacted on hover), then a button that opens the emoji popover. The hover-only
     button always takes its place, hidden: showing it moves nothing (no layout shift on hover). 24px, the row's height. -->
<div
  data-message-reactions
  data-picking={open || undefined}
  class="flex flex-wrap items-center gap-1"
>
  {#each chips as chip (chip.emoji)}<Chip
      {chip}
      {me}
      {vb}
      shaking={shaking(chip.emoji)}
      onreact={react}
      {onleft}
    />{/each}
  <AddReaction
    messageId={message.id}
    {me}
    {vb}
    {open}
    {setOpen}
    onreact={react}
  />
</div>
