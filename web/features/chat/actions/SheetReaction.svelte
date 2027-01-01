<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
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
  const react = () => onreact(emoji);
  const label = () => vb.t("Reagir com {emoji}", { emoji });
</script>

<IconButton
  label={label()}
  data-quick-react={emoji}
  aria-pressed={mine}
  class={cn(
    "size-11 rounded-full bg-muted text-xl leading-none",
    mine && "bg-accent ring-2 ring-ring",
  )}
  onclick={react}>{emoji}</IconButton
>
