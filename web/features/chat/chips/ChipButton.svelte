<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { OWN_REACTION } from "../reactions";
  import ChipCount from "./ChipCount.svelte";
  import {
    chipClass,
    chipLabel,
    countMove,
    emojiClass,
    type ReactionChip,
  } from "./chips";
  /** The chip itself: a press gives or takes back your reaction. The tooltip's attributes come in `rest`. */
  let {
    chip,
    me,
    vb,
    shaking,
    onreact,
    ...rest
  }: {
    chip: ReactionChip;
    me: string;
    vb: ChatBridge;
    shaking: boolean;
    onreact: (emoji: string) => void;
    [key: string]: unknown;
  } = $props();
  const own = $derived(chip.who.includes(me));
  // A leaving chip reacts no more (also not from the keyboard while it folds).
  function press() {
    if (!chip.move?.gone) onreact(chip.emoji);
  }
</script>

<button
  {...rest}
  type="button"
  aria-label={chipLabel(chip, me, vb)}
  aria-pressed={own}
  data-reaction-arrive={chip.move?.pop || undefined}
  data-reaction-count={countMove(chip.move)}
  class={[
    "inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full border border-solid px-2 text-base leading-none transition-colors",
    own ? OWN_REACTION : "border-transparent bg-muted hover:border-border",
    chip.move && chip.move.from === undefined && "origin-left",
    chipClass(chip.move),
    shaking && "animate-reaction-shake motion-reduce:animate-none",
  ]}
  data-reaction-failed={shaking || undefined}
  disabled={chip.move?.gone || undefined}
  onclick={press}
  >{#key chip.move?.seq}<span
      data-reaction-emoji
      class={["inline-block", emojiClass(chip.move)]}>{chip.emoji}</span
    >{/key}<ChipCount move={chip.move} count={chip.who.length} {own} /></button
>
