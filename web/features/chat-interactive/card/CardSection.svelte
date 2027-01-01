<script lang="ts">
  import CardNode from "./CardNode.svelte";
  import type { CardNodeProps } from "./types";

  /** A title over a group of elements. */
  let { element, item, body }: CardNodeProps<"Section"> = $props();
</script>

<section class="space-y-2">
  {#if element.props.title}<h5
      class="m-0 whitespace-pre-wrap font-sans text-sm font-semibold tracking-normal [font-variation-settings:normal]"
    >
      {element.props.title}
    </h5>{/if}{#each element.children as child (child)}<CardNode
      id={child}
      {item}
      {body}
    />{/each}
</section>
