<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { ROW } from "./look";
  /** The part of a row that opens its thread. */
  let {
    children,
    ...rest
  }: Omit<HTMLButtonAttributes, "children" | "class" | "type"> & {
    children: Snippet;
    [data: `data-${string}`]: string;
  } = $props();
</script>

<button type="button" {...rest} class={ROW}>{@render children()}</button>
