<script lang="ts" module>
  import { writable } from "svelte/store";
  /** Bumped when the page is back online: a picture that failed (a room icon while offline) is asked for once more.
   *  The primitive never retries an image by itself, so it kept the marble until a reload. */
  const retry = writable(0);
  if (typeof window !== "undefined")
    window.addEventListener("online", () => retry.update((n) => n + 1));
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    avatarBox,
    avatarColor,
    avatarFirstStatus,
    avatarImageClass,
    avatarShown,
    ICON_SIZES,
    markAvatarShown,
    type AvatarSize,
    type AvatarTone,
  } from "./avatar";
  import { createPictureRetry } from "./avatarRetry.svelte";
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
    objectFit = "cover",
    class: className,
    muted = false,
    tone,
    selected = false,
    ref = $bindable(null),
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "style" | "class" | "children"> & {
    /** Image URL, or `icon://…` for the generic person icon. */
    url?: string;
    /** A name, shown as its initials, or any snippet. Shown until the image loads. */
    fallback: string | Snippet;
    objectFit?: "contain" | "cover";
    /** Grey instead of the name's colour: a deleted user, an org in the rail. */
    muted?: boolean;
    /** `solid` fills the tile with the brand colour instead of its tint; circles default to it. */
    tone?: AvatarTone;
    /** An ink ring outside the tile: the current org in the rail. */
    selected?: boolean;
    shape?: "circle" | "square";
    size?: AvatarSize;
    class?: string;
    ref?: HTMLElement | null;
  } = $props();

  const tile = () =>
    cn(
      "flex size-full items-center justify-center",
      avatarColor(
        fallback,
        muted,
        tone ?? (shape === "circle" ? "solid" : "tint"),
      ),
    );
  // Shown before on this page: the image is in the cache, so the tile starts as loaded (no empty frame, no fallback).
  const known = $derived(url ? avatarShown(url) : false);
  const firstStatus = $derived(avatarFirstStatus(url, known));
  // Typed loosely on the way through: the primitive's prop union is too large for TypeScript to re-check after a spread.
  const passthrough = $derived<Record<string, unknown>>(rest);
  const picture = createPictureRetry();
  $effect(() => {
    void url;
    picture.reset();
  });
  $effect(() => {
    return retry.subscribe(picture.again);
  });
  function noteStatus(status: "loading" | "loaded" | "error") {
    if (status === "loaded" && url) markAvatarShown(url);
    if (status === "error") picture.fail();
  }
</script>

<AvatarRoot
  bind:ref
  {...passthrough}
  loadingStatus={firstStatus}
  onLoadingStatusChange={noteStatus}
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
  {:else}
    {#if url}
      {#key picture.attempt}
        <AvatarImage
          src={url}
          loading="lazy"
          alt="Avatar"
          class={avatarImageClass(objectFit)}
        />
      {/key}
    {/if}
    <AvatarTileFallback {url} {known} {fallback} tile={tile()} />
  {/if}
</AvatarRoot>
