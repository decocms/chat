<script lang="ts">
  import ComposerSend from "../../../lib/studio/ComposerSend.svelte";

  /** One state of the send button in the table of composer states, by its column. */
  let { index }: { index: number } = $props();
</script>

{#if index === 0}
  <ComposerSend label="Send" state="idle" />
{:else if index === 1}
  <ComposerSend label="Send" />
{:else if index === 2}
  <ComposerSend label="Stop" state="streaming" />
{:else}
  <ComposerSend label="Start task">Start task</ComposerSend>
{/if}
