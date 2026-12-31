<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext, untrack } from "svelte";
  import {
    aboveKeyboard,
    DRAWER_CONTEXT,
    drawerPlaceClass,
    startDrawerMotion,
    type DrawerContext,
    type DrawerMotion,
    type DrawerSide,
  } from "./drawer";
  import { selectTextOnAutoFocus } from "./overlay";

  /** The scrim and the panel of a drawer that is on the page, and the one engine that slides and drags them. */
  let {
    side,
    fill = false,
    surface,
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
    /** Test hooks and a name for the scrim (`data-room-scrim`, `aria-label`). */
    overlayProps?: Partial<Record<`data-${string}` | "aria-label", string>>;
    /** False once it is fully closed. */
    onpresented: (shown: boolean) => void;
  } = $props();

  const drawer = getContext<DrawerContext>(DRAWER_CONTEXT);
  const close = () => drawer.close();
  let overlay = $state.raw<HTMLElement | null>(null),
    motion: DrawerMotion | null = null;

  $effect(() => {
    if (!(ref && overlay && surface)) return;
    const engine = startDrawerMotion({
      side: () => side,
      panel: ref,
      scrim: overlay,
      surface,
      request: (open) => (open ? undefined : close()),
      presented: onpresented,
    });
    motion = engine;
    untrack(() => engine.sync(drawer.open()));
    return () => {
      engine.dispose();
      if (motion === engine) motion = null;
    };
  });
  // A bottom drawer follows the phone's keyboard up, so its field stays in sight (Gui #9303).
  $effect(() => {
    if (side === "bottom" && ref) return aboveKeyboard(ref);
  });
  $effect(() => {
    const open = drawer.open();
    motion?.sync(open);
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
  class={drawerPlaceClass(side, fill)}
  {...rest}
/>
