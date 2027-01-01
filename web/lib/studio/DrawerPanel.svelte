<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext } from "svelte";
  import {
    DRAWER_CONTEXT,
    drawerPlaceClass,
    type DrawerContext,
    type DrawerGrow,
    type DrawerSide,
  } from "./drawer";
  import { followDrawer } from "./drawerMotion.svelte";
  import { selectTextOnAutoFocus } from "./overlay";

  /** The scrim and the panel of a drawer that is on the page, and the one engine that slides and drags them. */
  let {
    side,
    fill = false,
    surface,
    lift,
    grow,
    overlayProps = {},
    onpresented,
    onOpenAutoFocus,
    ref = $bindable(null),
    ...rest
  }: Omit<DrawerPrimitive.ContentProps, "child" | "forceMount" | "class"> & {
    side: DrawerSide;
    fill?: boolean;
    /** What a finger drags (DrawerSurface). */
    surface: HTMLElement | null;
    /** The shadow of a drawer that grows (DrawerContent). */
    lift: HTMLElement | null;
    grow?: DrawerGrow;
    /** Test hooks and a name for the scrim (`data-room-scrim`, `aria-label`). */
    overlayProps?: Partial<Record<`data-${string}` | "aria-label", string>>;
    /** False once it is fully closed. */
    onpresented: (shown: boolean) => void;
  } = $props();

  const drawer = getContext<DrawerContext>(DRAWER_CONTEXT);
  const close = () => drawer.close();
  let overlay = $state.raw<HTMLElement | null>(null);
  followDrawer(drawer, {
    side: () => side,
    panel: () => ref,
    scrim: () => overlay,
    surface: () => surface,
    lift: () => lift,
    presented: (shown) => onpresented(shown),
  });
  function focusOnOpen(event: Event) {
    onOpenAutoFocus?.(event);
    if (!event.defaultPrevented) selectTextOnAutoFocus(ref);
  }
</script>

<DrawerPrimitive.Overlay
  bind:ref={overlay}
  forceMount
  data-slot="drawer-overlay"
  onclick={close}
  class="fixed inset-0 z-50 animate-drawer-scrim touch-none bg-scrim"
  {...overlayProps}
/>
<DrawerPrimitive.Content
  bind:ref
  forceMount
  data-slot="drawer-content"
  data-side={side}
  interactOutsideBehavior="ignore"
  onOpenAutoFocus={focusOnOpen}
  class={drawerPlaceClass(side, fill, grow)}
  {...rest}
/>
