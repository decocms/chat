<script lang="ts">
  import CardNode from "./CardNode.svelte";
  import type { CardNodeProps } from "./types";

  /** The same elements for each entry of a list in the card's state. */
  let { element, body }: CardNodeProps<"List"> = $props();
</script>

{#each element.props.items as entry, index (index)}{#each element.children as child (child)}<CardNode
      id={child}
      item={[element.props.as, entry]}
      {body}
    />{/each}{/each}
