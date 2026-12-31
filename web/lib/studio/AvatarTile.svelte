<script lang="ts" module>
  import { writable } from "svelte/store";
  /** Bumped when the page is back online: a picture that failed (a room icon while offline) is asked for once more.
   *  The primitive never retries an image by itself, so it kept the marble until a reload. */
  const retry = writable(0);
  if (typeof window !== "undefined")
    window.addEventListener("online", () => retry.update((n) => n + 1));
</script>

<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { avatarShown, markAvatarShown } from "./avatar";
  import { createPictureRetry } from "./avatarRetry.svelte";
  import AvatarTileContent from "./AvatarTileContent.svelte";
  import AvatarTileFrame from "./AvatarTileFrame.svelte";

  /** The design system's avatar tile: the image, or the name's initials on its colour; circle for people, square
   *  otherwise. The app draws it only through `lib/components/Avatar.svelte`, which picks the picture and the fallback. */
  type Frame = ComponentProps<typeof AvatarTileFrame>;
  type Content = ComponentProps<typeof AvatarTileContent>;
  let {
    shape = "square",
    size = "base",
    url,
    fallback,
    objectFit,
    muted,
    tone,
    ref = $bindable(null),
    ...frame
  }: Omit<
    Frame,
    "shape" | "size" | "picture" | "loaded" | "onstatus" | "children"
  > &
    Omit<Content, "known" | "attempt" | "tone" | "size"> &
    Partial<Pick<Content, "tone" | "size"> & Pick<Frame, "shape">> = $props();

  // Shown before on this page: the image is in the cache, so the tile starts as loaded (no empty frame, no fallback).
  const known = $derived(url ? avatarShown(url) : false);
  const picture = createPictureRetry();
  $effect(() => {
    void url;
    picture.reset();
  });
  $effect(() => {
    return retry.subscribe(picture.again);
  });
  const note: Frame["onstatus"] = (status) => {
    if (status === "loaded" && url) markAvatarShown(url);
    if (status === "error") picture.fail();
  };
</script>

<AvatarTileFrame
  {...frame}
  bind:ref
  {shape}
  {size}
  picture={Boolean(url)}
  loaded={known}
  onstatus={note}
>
  <!-- A circle (a person) is solid when the caller says nothing. -->
  <AvatarTileContent
    {url}
    {fallback}
    {objectFit}
    {muted}
    tone={tone ?? (shape === "circle" ? "solid" : "tint")}
    {size}
    {known}
    attempt={picture.attempt}
  />
</AvatarTileFrame>
