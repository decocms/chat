<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    avatarColor,
    avatarImageClass,
    ICON_SIZES,
    type AvatarSize,
    type AvatarTone,
  } from "./avatar";
  import AvatarImage from "./AvatarImage.svelte";
  import AvatarTileFallback from "./AvatarTileFallback.svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** What is in the box of an avatar tile: the picture and, until it loads, the fallback. */
  let {
    url,
    fallback,
    objectFit = "cover",
    muted = false,
    tone,
    size,
    known,
    attempt,
  }: {
    /** Image URL, or `icon://…` for the generic person icon. */
    url?: string;
    /** A name, shown as its initials, or any snippet. Shown until the image loads. */
    fallback: string | Snippet;
    objectFit?: "contain" | "cover";
    /** Grey instead of the name's colour: a deleted user, an org in the rail. */
    muted?: boolean;
    /** `solid` fills the tile with the brand colour instead of its tint. */
    tone: AvatarTone;
    size: AvatarSize;
    known: boolean;
    /** A new number asks for the picture once more. */
    attempt: number;
  } = $props();

  const tile = $derived(
    cn(
      "flex size-full items-center justify-center",
      avatarColor(fallback, muted, tone),
    ),
  );
</script>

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
        class={avatarImageClass(objectFit)}
      />
    {/key}
  {/if}
  <AvatarTileFallback {url} {known} {fallback} {tile} />
{/if}
