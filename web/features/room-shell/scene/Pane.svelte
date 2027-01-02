<script lang="ts">
  import type { Snippet } from "svelte";
  import { PANE_CLASS } from "./look";

  /** A pane that stays in the page while another one is open, so it keeps its place and its state. */
  const {
    name,
    open,
    onmount,
    children,
  }: {
    name: keyof typeof PANE_CLASS;
    /** The pane on screen. */
    open: string;
    /** Takes the pane's box; its result runs when the box goes. */
    onmount?: (node: HTMLElement) => () => void;
    children: Snippet;
  } = $props();
  const surface = (node: HTMLElement) => ({ destroy: onmount?.(node) });
</script>

<div
  use:surface
  class={open === name ? PANE_CLASS[name] : "hidden"}
  hidden={open !== name}
>
  {@render children()}
</div>
