<script lang="ts" module>
  import { writable } from "svelte/store";
  /** Pictures this page already showed. A tile drawn again (a sidebar remounted by a route change, a list rebuilt)
   *  shows its picture in the first frame: the primitive hides every new image until its own load event, so each
   *  remount blinked to empty (Gimenes: going from the Inbox to a DM "refreshes" the avatars). */
  const shown = new Set<string>();
  /** Tests: a picture this page has shown. */
  export const markAvatarShown = (url: string) => void shown.add(url);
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
    avatarImageVariants,
    avatarVariants,
    FALLBACK_DELAY_MS,
    getColorFromString,
    getInitials,
    ICON_SIZES,
    MUTED_COLOR,
    type AvatarSize,
    type AvatarTone,
  } from "./avatar";
  import AvatarFallback from "./AvatarFallback.svelte";
  import AvatarImage from "./AvatarImage.svelte";
  import AvatarRoot from "./AvatarRoot.svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./utils";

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
  }: Omit<HTMLAttributes<HTMLDivElement>, "style" | "class" | "children"> & {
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

  const color = $derived(
    muted
      ? MUTED_COLOR
      : getColorFromString(
          typeof fallback === "string" ? fallback : "",
          tone ?? (shape === "circle" ? "solid" : "tint"),
        ),
  );
  const tile = $derived(
    cn("flex size-full items-center justify-center", color),
  );

  // The fallback waits a beat for each image (a cached one lands without a flash of initials). The wait starts over
  // when the URL changes (a new picture version), so a tile drawn earlier behaves like one drawn now.
  let waited = $state(false);
  $effect(() => {
    waited = false;
    if (!url) return;
    const timer = setTimeout(() => {
      waited = true;
    }, FALLBACK_DELAY_MS);
    return () => clearTimeout(timer);
  });
  // Shown before on this page: the image is in the cache, so the tile starts as loaded (no empty frame, no fallback).
  const known = $derived(!!url && shown.has(url));
  // Typed loosely on the way through: the primitive's prop union is too large for TypeScript to re-check after a spread.
  const passthrough = $derived<Record<string, unknown>>(rest);
  // A failed image is drawn again (a new request) when the page comes back online; one that loaded is left alone.
  let failed = false,
    attempt = $state(0);
  $effect(() => {
    void url;
    failed = false;
  });
  $effect(() =>
    retry.subscribe(() => {
      if (failed) {
        failed = false;
        attempt++;
      }
    }),
  );
</script>

<AvatarRoot
  bind:ref
  {...passthrough}
  loadingStatus={known ? "loaded" : undefined}
  onLoadingStatusChange={(status) => {
    if (status === "loaded" && url) shown.add(url);
    if (status === "error") failed = true;
  }}
  class={cn(
    avatarVariants({ shape, size }),
    // A picture, not text: its initials or agent glyph (✻, ✦) never join a copied selection.
    "select-none",
    // A hairline keeps a white logo from dissolving into the page.
    url && "outline-1 -outline-offset-1 outline-hairline",
    selected && "outline-2 outline-offset-0 outline-foreground",
    className,
  )}
>
  {#if url?.startsWith("icon://")}
    <div class={tile}>
      <Icon icon="user-01" size={ICON_SIZES[size]} />
    </div>
  {:else}
    {#if url}
      {#key attempt}
        <AvatarImage
          src={url}
          loading="lazy"
          alt="Avatar"
          class={avatarImageVariants({ objectFit })}
        />
      {/key}
    {/if}
    {#if !url || (waited && !known)}
      <AvatarFallback class={cn(tile, "rounded-none")}>
        {#if typeof fallback === "string"}{getInitials(
            fallback,
          )}{:else}{@render fallback()}{/if}
      </AvatarFallback>
    {/if}
  {/if}
</AvatarRoot>
