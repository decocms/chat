<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { DrawerGrow, DrawerSide } from "./drawer";

  type DrawerContentProps = Omit<
    DrawerPrimitive.ContentProps,
    "child" | "children" | "forceMount"
  > & {
    side?: DrawerSide;
    fill?: boolean;
    closeLabel: string;
    surfaceClass?: string;
    grow?: DrawerGrow;
    /** Test hooks and a name for the scrim (`data-room-scrim`, `aria-label`). */
    overlayProps?: Partial<Record<`data-${string}` | "aria-label", string>>;
    children?: Snippet;
  };
</script>

<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext } from "svelte";
  import {
    DRAWER_CONTEXT,
    drawerPlaceClass,
    type DrawerContext,
  } from "./drawer";
  import DrawerPanel from "./DrawerPanel.svelte";
  import DrawerSurface from "./DrawerSurface.svelte";
  import { cn } from "./cn";

  /**
   * Every phone drawer (Gimenes #6174, #6221). One engine (startDrawerMotion) slides it and drags it, from the panel,
   * the grab bar or the scrim, on any side; only `side` changes the look. Put it in a `Drawer`.
   * - `closeLabel` names the grab bar (top and bottom; on the left and the right the drag is enough).
   * - `class` styles the content (padding, gap, scroll); `surfaceClass` the panel (its colors); `fill` makes it as
   *   tall as it may be. `overlayProps` go on the scrim.
   * - `grow` makes a bottom drawer grow from a bar 60px tall and shrink back into it.
   */
  let {
    side = "bottom",
    fill = false,
    closeLabel,
    surfaceClass,
    grow,
    class: className,
    children,
    ref = $bindable(null),
    ...panel
  }: DrawerContentProps = $props();

  const drawer = getContext<DrawerContext>(DRAWER_CONTEXT);
  let surface = $state.raw<HTMLElement | null>(null),
    lift = $state.raw<HTMLElement | null>(null),
    presented = $state(false);
  // Mounted while open or still sliding out; the engine says when it is fully closed.
  const mounted = $derived(drawer.open() || presented);
  const close = () => drawer.close();
  const present = (shown: boolean) => {
    presented = shown;
  };
</script>

{#if mounted}<DrawerPrimitive.Portal>
    <DrawerPanel
      {...panel}
      bind:ref
      {side}
      {surface}
      {lift}
      class={drawerPlaceClass(side, fill, grow)}
      onpresented={present}
    >
      {#if grow}<div
          bind:this={lift}
          aria-hidden="true"
          class={cn(
            "pointer-events-none absolute inset-0 animate-drawer-lift rounded-[inherit]",
            grow.lift,
          )}
        ></div>
        <div class="flex min-w-0 flex-1 overflow-clip rounded-[inherit]">
          {@render body()}
        </div>{:else}{@render body()}{/if}
    </DrawerPanel>
  </DrawerPrimitive.Portal>{/if}

{#snippet body()}<DrawerSurface
    bind:ref={surface}
    {side}
    {closeLabel}
    {surfaceClass}
    {grow}
    class={className}
    onclose={close}
    {children}
  />{/snippet}
