<script lang="ts">
  import { markParts } from "../inbox";
  /** A text with the words of the search marked. */
  let { text, query }: { text: string; query: string } = $props();
</script>

{#each markParts(text, query) as part, index (index)}{#if part.hit}<mark
      class="rounded-[3px] bg-warning/20 px-px text-inherit">{part.text}</mark
    >{:else}{part.text}{/if}{/each}
