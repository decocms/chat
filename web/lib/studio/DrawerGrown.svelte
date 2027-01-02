<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "./cn";
  /** The box of a drawer that grows from a bar (DrawerContent `grow`): its edge and shadow, which grow with it, and the
   *  bar at its foot. */
  let {
    lift = $bindable(null),
    look,
    foot,
    children,
  }: {
    lift?: HTMLElement | null;
    look: string;
    foot?: Snippet;
    children: Snippet;
  } = $props();
</script>

<div
  bind:this={lift}
  aria-hidden="true"
  class={cn(
    "pointer-events-none absolute inset-0 animate-drawer-lift rounded-[inherit]",
    look,
  )}
></div>
<div class="flex min-w-0 flex-1 overflow-clip rounded-[inherit]">
  {@render children()}{#if foot}<div
      data-drawer-handle
      class="absolute inset-x-0 bottom-0 touch-none rounded-b-[inherit] bg-background"
    >
      {@render foot()}
    </div>{/if}
</div>
