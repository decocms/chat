<script lang="ts" module>
  import { createEvent } from "../event";
  /** The page is back online: a picture that failed (a room icon while offline) is asked for once more. The primitive
   *  never retries an image by itself, so it kept the marble until a reload. */
  const backOnline = createEvent<void>();
  if (typeof window !== "undefined")
    window.addEventListener("online", () => backOnline.tell());
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    avatarBox,
    avatarTileClass,
    ICON_SIZES,
    type AvatarSize,
    type AvatarTone,
  } from "./avatar";
  import { createTilePicture } from "./avatarPicture.svelte";
  import AvatarImage from "./AvatarImage.svelte";
  import AvatarRoot from "./AvatarRoot.svelte";
  import AvatarTileFallback from "./AvatarTileFallback.svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** The design system's avatar tile: the image, or the name's initials on its colour; circle for people, square
   *  otherwise. The app draws it only through `lib/components/Avatar.svelte`, which picks the picture and the fallback. */
  let {
    shape = "square",
    size = "base",
    url,
    fallback,
    class: className,
    muted = false,
    tone,
    selected = false,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "style" | "class" | "children"> & {
    /** Image URL, or `icon://…` for the generic person icon. */
    url?: string;
    /** A name, shown as its initials, or any snippet. Shown until the image loads. */
    fallback: string | Snippet;
    /** Grey instead of the name's colour: a deleted user, an org in the rail. */
    muted?: boolean;
    /** `solid` fills the tile with the brand colour instead of its tint; circles default to it. */
    tone?: AvatarTone;
    /** An ink ring outside the tile: the current org in the rail. */
    selected?: boolean;
    shape?: "circle" | "square";
    size?: AvatarSize;
    class?: string;
  } = $props();

  const tile = () => avatarTileClass(fallback, muted, tone, shape);
  // Typed loosely on the way through: the primitive's prop union is too large for TypeScript to re-check after a spread.
  const passthrough = $derived<Record<string, unknown>>(rest);
  const picture = createTilePicture(() => url, backOnline.on);
  // The image on the page. After its first picture the primitive does not follow the next ones, so they are heard here.
  const arrived = () => {
    picture.status = "loaded";
  };
  const missed = () => {
    picture.status = "error";
  };
</script>

<AvatarRoot
  {...passthrough}
  bind:loadingStatus={picture.status}
  class={cn(
    avatarBox(shape, size),
    // A picture, not text: its initials or agent glyph (✻, ✦) never join a copied selection.
    "select-none",
    // A hairline keeps a white logo from dissolving into the page.
    url && "outline-1 -outline-offset-1 outline-hairline",
    selected && "outline-2 outline-offset-0 outline-foreground",
    className,
  )}
>
  {#if url?.startsWith("icon://")}
    <div class={tile()}>
      <Icon icon="user-01" size={ICON_SIZES[size]} />
    </div>
  {:else if url}
    {#key picture.attempt}
      <AvatarImage
        src={url}
        loading="lazy"
        alt="Avatar"
        class="object-cover"
        onload={arrived}
        onerror={missed}
      />
    {/key}
    <AvatarTileFallback
      {url}
      here={picture.status === "loaded"}
      {fallback}
      tile={tile()}
    />
  {:else}
    <AvatarTileFallback {url} here={false} {fallback} tile={tile()} />
  {/if}
</AvatarRoot>
