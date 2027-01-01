<script lang="ts">
  import ComposerContext from "../../../lib/studio/ComposerContext.svelte";
  import Matrix from "../Matrix.svelte";
  import ComposerModeCell from "./ComposerModeCell.svelte";
  import ComposerSendCell from "./ComposerSendCell.svelte";

  /** The send button, the modes and the context ring of a Composer in each state. */
  const ROWS = ["Send", "Mode", "Context"] as const;
  const CONTEXT = [0.12, 0.62, 0.86, 0.97];
</script>

<Matrix
  columns={["Nothing typed", "Ready", "Streaming", "With label"]}
  rows={ROWS}
>
  {#snippet cell(row, index)}
    {#if row === "Send"}
      <ComposerSendCell {index} />
    {:else if row === "Mode"}
      <ComposerModeCell {index} />
    {:else}
      <ComposerContext value={CONTEXT[index] ?? 0} aria-label="Context used" />
    {/if}
  {/snippet}
</Matrix>
