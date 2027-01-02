<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext } from "svelte";
  import {
    DRAWER_CONTEXT,
    type DrawerContext,
    type DrawerSide,
  } from "./drawer";
  import { followDrawer } from "./drawerMotion.svelte";
  import { selectTextOnAutoFocus } from "./overlay";

  /** The scrim and the panel of a drawer that is on the page, and the one engine that slides and drags them. */
  let {
    side,
    surface,
    lift,
    overlayProps = {},
    onpresented,
    onOpenAutoFocus,
    ref = $bindable(null),
    ...rest
  }: Omit<DrawerPrimitive.ContentProps, "child" | "forceMount"> & {
    side: DrawerSide;
    /** What a finger drags (DrawerSurface). */
    surface: HTMLElement | null;
    /** The shadow of a drawer that grows (DrawerContent). */
    lift: HTMLElement | null;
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
    if (event.defaultPrevented) return;
    if (lift && ref) {
      // It grows from a bar, and a finger can pull it up: on the grab bar the browser would draw a ring under the finger.
      event.preventDefault();
      ref.focus({ preventScroll: true });
    } else selectTextOnAutoFocus(ref);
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
  {...rest}
/>
