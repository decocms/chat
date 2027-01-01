<script lang="ts">
  import { markedParts } from "./hits";
  /** A text with the words of the search marked. */
  let { text, query }: { text: string; query: string } = $props();
</script>

{#each markedParts(text, query) as piece, at (at)}{#if piece.hit}<mark
      class="rounded-sm bg-brand/30 px-px text-inherit">{piece.text}</mark
    >{:else}{piece.text}{/if}{/each}
