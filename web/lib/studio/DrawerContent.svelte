<script lang="ts">
  import { Dialog as DrawerPrimitive } from "bits-ui";
  import { getContext, untrack, type Snippet } from "svelte";
  import DrawerHandle from "./DrawerHandle.svelte";
  import {
    aboveKeyboard,
    createDrawerMotion,
    DRAWER_ANIMATION,
    DRAWER_CONTEXT,
    drawerPanel,
    type DrawerContext,
    type DrawerMotion,
    type DrawerSide,
  } from "./drawer";
  import { selectTextOnAutoFocus } from "./overlay";
  import { cn } from "./cn";

  /**
   * Every phone drawer (Gimenes #6174, #6221). One engine (createDrawerMotion) slides it and drags it, from the panel,
   * the grab bar or the scrim, on any side; only `side` changes the look. Put it in a `Drawer`.
   * - `closeLabel` names the grab bar (top and bottom; on the left and the right the drag is enough).
   * - `class` styles the content (padding, gap, scroll); `surfaceClass` the panel (its colors); `fill` makes it as
   *   tall as it may be. `overlayProps` go on the scrim.
   */
  let {
    class: className,
    surfaceClass,
    children,
    side = "bottom",
    fill = false,
    closeLabel,
    grow,
    overlayProps = {},
    onOpenAutoFocus,
    ref = $bindable(null),
    ...rest
  }: Omit<DrawerPrimitive.ContentProps, "child" | "children" | "forceMount"> & {
    side?: DrawerSide;
    fill?: boolean;
    closeLabel: string;
    surfaceClass?: string;
    /** A bottom drawer that grows from a bar 60px tall and shrinks back into it: the classes of its place (the bar's),
     *  of its surface, and of what lifts it off the page (the shadow, which comes when it is open). */
    grow?: { place: string; surface: string; lift: string };
    /** Test hooks and a name for the scrim (`data-room-scrim`, `aria-label`). */
    overlayProps?: Partial<Record<`data-${string}` | "aria-label", string>>;
    children?: Snippet;
  } = $props();

  const drawer = getContext<DrawerContext>(DRAWER_CONTEXT);
  const panel = $derived(drawerPanel({ side, fill }));
  let overlay = $state<HTMLElement | null>(null),
    surface = $state<HTMLElement | null>(null),
    lift = $state.raw<HTMLElement | null>(null),
    presented = $state(false),
    motion: DrawerMotion | null = null;
  // Mounted while open or still sliding out; the engine says when it is fully closed.
  const mounted = $derived(drawer.open() || presented);

  $effect(() => {
    if (!ref || !overlay || !surface) return;
    const place = ref,
      scrim = overlay,
      body = surface;
    const engine = createDrawerMotion({
      side: () => side,
      panel: place,
      scrim,
      growing: lift ? { surface: body, lift } : undefined,
      request: (open) => {
        if (!open) drawer.close();
      },
      presented: (shown) => (presented = shown),
    });
    const offs = [
      engine.bind(body, "panel"),
      engine.bind(scrim, "scrim"),
      ...[...body.querySelectorAll<HTMLElement>("[data-drawer-handle]")].map(
        (handle) => engine.bind(handle, "handle"),
      ),
    ];
    motion = engine;
    untrack(() => engine.sync(drawer.open()));
    return () => {
      for (const off of offs) off();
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
</script>

{#if mounted}<DrawerPrimitive.Portal>
    <DrawerPrimitive.Overlay
      bind:ref={overlay}
      forceMount
      data-slot="drawer-overlay"
      onclick={() => drawer.close()}
      class="fixed inset-0 z-50 animate-drawer-scrim touch-none bg-scrim"
      {...overlayProps}
    />
    <DrawerPrimitive.Content
      bind:ref
      forceMount
      data-slot="drawer-content"
      data-side={side}
      interactOutsideBehavior="ignore"
      onOpenAutoFocus={(event) => {
        onOpenAutoFocus?.(event);
        if (!event.defaultPrevented) selectTextOnAutoFocus(ref);
      }}
      class={grow
        ? cn("fixed inset-x-0 z-50 flex outline-none", grow.place)
        : cn(panel.place(), "fixed z-50 outline-none", DRAWER_ANIMATION[side])}
      {...rest}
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
    </DrawerPrimitive.Content>
  </DrawerPrimitive.Portal>{/if}

{#snippet body()}<div
    bind:this={surface}
    data-drawer-surface
    class={grow
      ? cn(
          "flex min-h-0 w-full flex-1 animate-drawer-grow flex-col",
          grow.surface,
          surfaceClass,
        )
      : panel.surface({ class: surfaceClass })}
  >
    {#if side === "bottom"}<DrawerHandle
        label={closeLabel}
        onclick={() => drawer.close()}
      />{/if}
    <div class={cn("flex min-h-0 flex-1 flex-col", className)}>
      {@render children?.()}
    </div>
    {#if side === "top"}<DrawerHandle
        label={closeLabel}
        onclick={() => drawer.close()}
      />{/if}
  </div>{/snippet}
