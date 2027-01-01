<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import ChoiceQuiet from "./ChoiceQuiet.svelte";

  /** The options after the answer: ✓ on the picked ones, or on "Outro" when it was written by hand. */
  let {
    options,
    answer,
    t,
  }: { options: readonly string[]; answer: string; t: ChatBridge["t"] } =
    $props();
  const picked = $derived(answer.split(" · "));
</script>

<div class="flex flex-wrap gap-2">
  {#each options as label, index (index)}<ChoiceQuiet
      {label}
      on={picked.includes(label)}
    />{/each}{#if !options.some((label) => picked.includes(label))}<ChoiceQuiet
      label={t("Outro")}
      on
    />{/if}
</div>
