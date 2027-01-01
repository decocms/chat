<script lang="ts">
  import TapTooltip from "../../../lib/components/TapTooltip.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import ChoiceLabel, { isCut } from "./ChoiceLabel.svelte";
  import { quietPill } from "../pill";

  /** An option that takes no click now: answered, or someone else's question. */
  let { label, on }: { label: string; on: boolean } = $props();
</script>

{#snippet chip(props: Record<string, unknown>)}<span
    {...props}
    class={cn(
      quietPill(on),
      "min-w-0 justify-start",
      !on && "data-[state=open]:bg-card",
    )}
    >{#if on}<Icon icon="check" size={14} />{/if}<ChoiceLabel {label} /></span
  >{/snippet}<TapTooltip {label} show={isCut} trigger={chip} />
