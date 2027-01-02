<script lang="ts">
  import type { Snippet } from "svelte";
  import { FALLBACK_DELAY_MS, getInitials } from "./avatar";
  import AvatarFallback from "./AvatarFallback.svelte";
  import { cn } from "./cn";

  /** What a tile shows while it has no picture: the name's initials, or the caller's own drawing. */
  let {
    url,
    here,
    fallback,
    tile,
  }: {
    url: string | undefined;
    /** The picture is here, or was shown before on this page (it is in the cache): there is nothing to wait for. */
    here: boolean;
    fallback: string | Snippet;
    tile: string;
  } = $props();

  // The fallback waits a beat for each image (a cached one lands without a flash of initials). The wait starts over
  // when the URL changes (a new picture version), so a tile drawn earlier behaves like one drawn now.
  let waited = $state(false);
  const show = () => {
    waited = true;
  };
  $effect(() => {
    waited = false;
    if (url) {
      const timer = setTimeout(show, FALLBACK_DELAY_MS);
      return () => clearTimeout(timer);
    }
  });
</script>

{#if !url || (waited && !here)}
  <AvatarFallback class={cn(tile, "rounded-none")}>
    {#if typeof fallback === "string"}{getInitials(
        fallback,
      )}{:else}{@render fallback()}{/if}
  </AvatarFallback>
{/if}
