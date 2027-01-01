<script lang="ts">
  import CardNode from "./CardNode.svelte";
  import type { CardNodeProps } from "./types";

  /** A row of buttons. */
  let { element, item, body }: CardNodeProps<"Actions"> = $props();
</script>

<div class="flex flex-wrap gap-2">
  {#each element.children as child (child)}<CardNode
      id={child}
      {item}
      {body}
    />{/each}
</div>
