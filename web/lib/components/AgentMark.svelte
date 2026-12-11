<script lang="ts">
  import Avatar from "../studio/Avatar.svelte";
  import { cn } from "../studio/utils";
  import { AGENT_TILES, agentMark, agentProvider } from "./agent";
  let {
    via,
    mark,
    url,
    size = "sm",
    tint = true,
    spin = false,
    class: className,
  }: {
    /** The agent's model or client name; picks its mark. */
    via?: string | null;
    /** The agent's own picture (shared/avatar.ts agentAvatarUrl); its kind's tile shows until it loads and when it has none. */
    url?: string;
    /** An explicit glyph (✦ for @vibe) instead of the one `via` picks. */
    mark?: string;
    size?: "3xs" | "2xs" | "xs" | "sm" | "base" | "xl";
    /** Color the tile by provider (Claude orange, Codex black, Gemini blue…). On by default: an agent's avatar is
     *  always its kind's tile. Off only for a status light that borrows the shape (the ✻ in Agents). */
    tint?: boolean;
    /** The glyph turns slowly (the agent is working). */
    spin?: boolean;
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
  {url}
  muted
  class={cn("shrink-0 font-normal", className)}
>
  {#snippet fallback()}{#if tint}<span
        data-agent-tile={provider}
        class={cn(
          // leading-none: the inherited line height pushed the glyph below the tile's center (most visible in the tiny badges).
          "grid size-full place-items-center leading-none",
          AGENT_TILES[provider],
        )}
        ><span
          class={spin
            ? "inline-block animate-[spin_3s_linear_infinite] motion-reduce:animate-none"
            : undefined}>{glyph}</span
        ></span
      >{:else}{glyph}{/if}{/snippet}
</Avatar>
