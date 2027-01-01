<script lang="ts">
  import ComposerMode from "../../../lib/studio/ComposerMode.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";

  /** One mode of the table of composer states, by its column; the last column has none. */
  let { index }: { index: number } = $props();
</script>

{#snippet planIcon()}<Icon icon="book-open-01" />{/snippet}
{#snippet webIcon()}<Icon icon="globe-02" />{/snippet}
{#snippet imageIcon()}<Icon icon="image-01" />{/snippet}

{#if index === 0}
  <ComposerMode tone="agent" icon={planIcon} dismissLabel="Turn off plan mode"
    >Plan</ComposerMode
  >
{:else if index === 1}
  <ComposerMode tone="info" icon={webIcon} dismissLabel="Turn off web search"
    >Web search</ComposerMode
  >
{:else if index === 2}
  <ComposerMode
    tone="highlight"
    icon={imageIcon}
    dismissLabel="Turn off create image">Create image</ComposerMode
  >
{:else}
  <span></span>
{/if}
