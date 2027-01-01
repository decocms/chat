<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Tooltip from "../../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../../lib/studio/TooltipTrigger.svelte";
  import { leaveKey, reactedText, slotClass, type ReactionChip } from "./chips";
  import ChipButton from "./ChipButton.svelte";
  /** One emoji of a message, and who reacted on hover (and focus): the emoji big, then the names. */
  let {
    chip,
    me,
    vb,
    shaking,
    onreact,
    onleft,
  }: {
    chip: ReactionChip;
    me: string;
    vb: ChatBridge;
    /** The room refused this reaction a moment ago. */
    shaking: boolean;
    onreact: (emoji: string) => void;
    /** The chip left and its slot is closed. */
    onleft: (key: string) => void;
  } = $props();
  /** The motion whose slot is fully open: from then on it clips nothing. */
  let opened = $state.raw<number | null>(null);
  function ended(event: AnimationEvent) {
    const { emoji, move } = chip;
    if (event.target !== event.currentTarget || !move) return;
    if (move.gone) onleft(leaveKey(emoji, move));
    else opened = move.seq;
  }
</script>

<!-- The chip's slot: a grid of one column that opens from 0 width when the chip pops in, so the button next to it
     slides. -->
<span
  data-reaction-slot
  data-reaction-leaving={chip.move?.gone || undefined}
  class={[
    "inline-grid grid-cols-[minmax(0,1fr)]",
    slotClass(chip.move, opened === chip.move?.seq),
  ]}
  onanimationend={ended}
  ><span class="min-w-0"
    ><Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}<ChipButton
            {...props}
            {chip}
            {me}
            {vb}
            {shaking}
            {onreact}
          />{/snippet}
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={6}
        data-reaction-who={chip.emoji}
        class="flex max-w-64 items-center gap-2.5 py-2 text-left"
        ><span aria-hidden="true" class="text-2xl leading-none"
          >{chip.emoji}</span
        ><span class="min-w-0 font-normal leading-4"
          >{reactedText(chip.who, me, vb)}</span
        ></TooltipContent
      >
    </Tooltip></span
  ></span
>
