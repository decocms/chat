<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "./cn";
  import type { DrawerGrow } from "./drawer";
  /** What is in a drawer's panel. One that grows from a bar (DrawerContent `grow`) has a box: its edge and shadow, which
   *  grow with it, and the bar at its foot. */
  let {
    lift = $bindable(null),
    grow,
    foot,
    children,
  }: {
    lift?: HTMLElement | null;
    grow?: DrawerGrow;
    foot?: Snippet;
    children: Snippet;
  } = $props();
</script>

{#if grow}<div
    bind:this={lift}
    aria-hidden="true"
    class={cn(
      "pointer-events-none absolute inset-0 animate-drawer-lift rounded-[inherit]",
      grow.lift,
    )}
  ></div>
  <div class="flex min-w-0 flex-1 overflow-clip rounded-[inherit]">
    {@render children()}<!-- It stays on the page without a foot: the engine takes its handles once, when the drawer comes. -->
    <div
      data-drawer-handle
      class:hidden={!foot}
      class="absolute inset-x-0 bottom-0 touch-none rounded-b-[inherit] bg-background"
    >
      {@render foot?.()}
    </div>
  </div>{:else}{@render children()}{/if}
