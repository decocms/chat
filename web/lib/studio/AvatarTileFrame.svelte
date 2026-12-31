<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { avatarBox, type AvatarSize } from "./avatar";
  import AvatarRoot from "./AvatarRoot.svelte";
  import { cn } from "./cn";

  /** The box of an avatar tile: its shape, its size and the lines around it. */
  let {
    shape,
    size,
    picture,
    selected = false,
    loaded,
    onstatus,
    class: className,
    ref = $bindable(null),
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "style" | "class" | "children"> & {
    shape: "circle" | "square";
    size: AvatarSize;
    /** The tile has a picture. */
    picture: boolean;
    /** An ink ring outside the tile: the current org in the rail. */
    selected?: boolean;
    /** The picture is in the cache: the tile starts as loaded. */
    loaded: boolean;
    onstatus: (status: "loading" | "loaded" | "error") => void;
    class?: string;
    ref?: HTMLElement | null;
    children: Snippet;
  } = $props();

  // Typed loosely on the way through: the primitive's prop union is too large for TypeScript to re-check after a spread.
  const passthrough = $derived<Record<string, unknown>>(rest);
</script>

<AvatarRoot
  bind:ref
  {...passthrough}
  loadingStatus={loaded ? "loaded" : undefined}
  onLoadingStatusChange={onstatus}
  class={cn(
    avatarBox(shape, size),
    // A picture, not text: its initials or agent glyph (✻, ✦) never join a copied selection.
    "select-none",
    // A hairline keeps a white logo from dissolving into the page.
    picture && "outline-1 -outline-offset-1 outline-hairline",
    selected && "outline-2 outline-offset-0 outline-foreground",
    className,
  )}
/>
