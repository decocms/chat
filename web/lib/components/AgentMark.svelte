<script lang="ts">
  import Avatar from "../studio/Avatar.svelte";
  import { cn } from "../studio/utils";
  import { AGENT_TILES, agentMark, agentProvider } from "./agent";
  let {
    via,
    mark,
    size = "sm",
    tint = true,
    class: className,
  }: {
    /** The agent's model or client name; picks its mark. */
    via?: string | null;
    /** An explicit glyph (✦ for @vibe) instead of the one `via` picks. */
    mark?: string;
    size?: "3xs" | "2xs" | "xs" | "sm" | "base" | "xl";
    /** Color the tile by provider (Claude orange, Codex black, Gemini blue…). On by default: an agent's avatar is
     *  always its kind's tile. Off only for a status light that borrows the shape (the ✻ in Agents). */
    tint?: boolean;
    class?: string;
  } = $props();
  const glyph = $derived(mark ?? agentMark(via));
  const provider = $derived(agentProvider(via));
</script>

<Avatar
  aria-hidden="true"
  data-avatar="agent"
  data-agent-kind={tint ? provider : undefined}
  shape="square"
  {size}
  muted
  class={cn("shrink-0 font-normal", className)}
>
  {#snippet fallback()}{#if tint}<span
        data-agent-tile={provider}
        class={cn(
          // leading-none: the inherited line height pushed the glyph below the tile's center (most visible in the tiny badges).
          "grid size-full place-items-center leading-none",
          AGENT_TILES[provider],
        )}>{glyph}</span
      >{:else}{glyph}{/if}{/snippet}
</Avatar>
