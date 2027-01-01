<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";
  import { drawerSurfaceClass, type DrawerSide } from "./drawer";
  import DrawerHandle from "./DrawerHandle.svelte";
  import { cn } from "./cn";

  /** What a finger drags: the drawer's surface with its content, and its grab bar on the side that it opens to. */
  let {
    side,
    closeLabel,
    surfaceClass,
    class: className,
    onclose,
    ref = $bindable(null),
    children,
  }: {
    side: DrawerSide;
    closeLabel: string;
    surfaceClass?: string;
    class?: ClassValue | null;
    onclose: () => void;
    ref?: HTMLElement | null;
    children?: Snippet;
  } = $props();
</script>

<div
  bind:this={ref}
  data-drawer-surface
  class={drawerSurfaceClass(side, surfaceClass)}
>
  {#if side === "bottom"}<DrawerHandle
      label={closeLabel}
      onclick={onclose}
    />{/if}
  <div class={cn("flex min-h-0 flex-1 flex-col", className)}>
    {@render children?.()}
  </div>
  {#if side === "top"}<DrawerHandle label={closeLabel} onclick={onclose} />{/if}
</div>
