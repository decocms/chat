<script lang="ts">
  import CardNode from "./CardNode.svelte";
  import type { CardNodeProps } from "./types";

  /** Label and value pairs in two columns, or a grid of numbers. */
  let { element, item, body }: CardNodeProps<"Fields"> = $props();
  const hasStat = $derived(
    element.children.some((id) => body.card.elements[id]?.type === "Stat"),
  );
</script>

<dl
  class={hasStat
    ? "m-0 grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2"
    : [
        "m-0 grid grid-cols-1 gap-x-6 gap-y-3",
        element.children.length > 1 && "md:grid-cols-2",
      ]}
>
  {#each element.children as child (child)}<CardNode
      id={child}
      {item}
      {body}
    />{/each}
</dl>
