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
  const props: {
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
      avatarColor(props.fallback, props.muted ?? false, props.tone),
    ),
  );
</script>

{#if props.url?.startsWith("icon://")}
  <div class={tile}>
    <Icon icon="user-01" size={ICON_SIZES[props.size]} />
  </div>
{:else}
  {#if props.url}
    {#key props.attempt}
      <AvatarImage
        src={props.url}
        loading="lazy"
        alt="Avatar"
        class={avatarImageClass(props.objectFit ?? "cover")}
      />
    {/key}
  {/if}
  <AvatarTileFallback
    url={props.url}
    known={props.known}
    fallback={props.fallback}
    {tile}
  />
{/if}
