<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext, type Snippet } from "svelte";
  import {
    DRAWER_CONTEXT,
    type DrawerContext,
    type DrawerSide,
  } from "./drawer";
  import DrawerPanel from "./DrawerPanel.svelte";
  import DrawerSurface from "./DrawerSurface.svelte";

  /**
   * Every phone drawer (Gimenes #6174, #6221). One engine (startDrawerMotion) slides it and drags it, from the panel,
   * the grab bar or the scrim, on any side; only `side` changes the look. Put it in a `Drawer`.
   * - `closeLabel` names the grab bar (top and bottom; on the left and the right the drag is enough).
   * - `class` styles the content (padding, gap, scroll); `surfaceClass` the panel (its colors); `fill` makes it as
   *   tall as it may be. `overlayProps` go on the scrim.
   */
  let {
    side = "bottom",
    closeLabel,
    surfaceClass,
    class: className,
    children,
    ref = $bindable(null),
    ...panel
  }: Omit<DrawerPrimitive.ContentProps, "child" | "children" | "forceMount"> & {
    side?: DrawerSide;
    fill?: boolean;
    closeLabel: string;
    surfaceClass?: string;
    /** Test hooks and a name for the scrim (`data-room-scrim`, `aria-label`). */
    overlayProps?: Partial<Record<`data-${string}` | "aria-label", string>>;
    children?: Snippet;
  } = $props();

  const drawer = getContext<DrawerContext>(DRAWER_CONTEXT);
  let surface = $state.raw<HTMLElement | null>(null),
    presented = $state(false);
  // Mounted while open or still sliding out; the engine says when it is fully closed.
  const mounted = $derived(drawer.open() || presented);
  const close = () => drawer.close();
  const present = (shown: boolean) => {
    presented = shown;
  };
</script>

{#if mounted}<DrawerPrimitive.Portal>
    <DrawerPanel {...panel} bind:ref {side} {surface} onpresented={present}>
      <DrawerSurface
        bind:ref={surface}
        {side}
        {closeLabel}
        {surfaceClass}
        class={className}
        onclose={close}
        {children}
      />
    </DrawerPanel>
  </DrawerPrimitive.Portal>{/if}
