<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import RailPill from "../RailPill.svelte";
  import type { Snippet } from "svelte";
  import type { IconName } from "../../../lib/studio/icons";
  /** What a rail action draws: its tile or icon with the bar and the badge, and its name on the rail with names. */
  let {
    icon,
    current,
    children,
    badge,
    name,
    muted,
  }: {
    icon?: IconName;
    current: boolean;
    /** The tile, in place of an icon. */
    children?: Snippet;
    badge?: Snippet;
    name?: string;
    muted: boolean;
  } = $props();
</script>

{#snippet mark()}{#if current}<RailPill state="selected" />{/if}{#if icon}<Icon
      {icon}
      class="size-4"
    />{/if}{@render children?.()}{@render badge?.()}{/snippet}

{#if name}<span
    class={cn(
      "relative flex shrink-0 items-center justify-center",
      children ? "size-9 rounded-xl" : "size-8 text-muted-foreground",
    )}>{@render mark()}</span
  ><span class={cn("min-w-0 truncate", muted && "text-muted-foreground")}
    >{name}</span
  >{:else}{@render mark()}{/if}
