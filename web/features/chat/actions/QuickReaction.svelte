<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import { OWN_REACTION } from "../reactions";
  /** A quick reaction in the hover bar, pressed when it is yours: a click takes it back. */
  let {
    emoji,
    mine,
    onreact,
    vb,
  }: {
    emoji: string;
    mine: boolean;
    onreact: (emoji: string) => void;
    vb: ChatBridge;
  } = $props();
  const label = () =>
    mine
      ? vb.t("Tirar sua reação {emoji}", { emoji })
      : vb.t("Reagir com {emoji}", { emoji });
  const react = () => onreact(emoji);
</script>

<IconButton
  label={label()}
  data-quick-react={emoji}
  aria-pressed={mine}
  class={cn(
    "text-base leading-none rounded-full border border-solid border-transparent",
    mine && OWN_REACTION,
  )}
  onclick={react}>{emoji}</IconButton
>
