<script lang="ts">
  import type { Snippet } from "svelte";
  import AgentCardSystem from "./AgentCardSystem.svelte";
  import type { AgentCardProps } from "./card";
  import { holo } from "./holo";
  import { HOLO_SHEET } from "./sheet";

  /** The card's box with its foil and its glare. deco.chat's own card ("ai") has its text in it, any other its body. */
  let { card, children }: { card: AgentCardProps; children: Snippet } =
    $props();
  const layer = "pointer-events-none absolute inset-0 z-10";
</script>

<div class={card.sheet ? "" : "perspective-[1100px]"}>
  <div
    data-agent-card={card.name}
    data-agent-owner={card.owner}
    use:holo
    class={[
      card.sheet
        ? [HOLO_SHEET, "min-h-52"]
        : "relative isolate flex aspect-[5/7] flex-col overflow-clip rounded-3xl bg-[linear-gradient(160deg,var(--color-holo-from),var(--color-holo-to))] p-4 text-holo-foreground shadow-[0_30px_60px_-24px_var(--color-holo-shadow)] ring-1 ring-holo-line [--active:0] [--mx:50%] [--my:50%] [--posx:50%] [--posy:50%] [--rx:0deg] [--ry:0deg] [transform-style:preserve-3d] [transform:rotateX(var(--rx))_rotateY(var(--ry))] motion-reduce:[transform:none]",
      card.large && "p-6",
    ]}
  >
    <span
      aria-hidden="true"
      class="{layer} bg-(image:--vb-holo-rainbow) bg-size-[260%_260%] bg-position-[var(--posx)_var(--posy)] opacity-[calc(.3+var(--active)*.6)] mix-blend-color-dodge [mask-image:radial-gradient(circle_at_var(--mx)_var(--my),black_0%,rgb(0_0_0/.33)_32%,transparent_62%)]"
    ></span>
    <span
      aria-hidden="true"
      class="{layer} bg-[radial-gradient(circle_at_var(--mx)_var(--my),var(--color-holo-glare),transparent_43%)] opacity-[calc(var(--active)*.9)] mix-blend-soft-light motion-reduce:hidden"
    ></span>
    {#if card.owner === "ai"}<AgentCardSystem
        lang={card.lang}
      />{:else}{@render children()}{/if}
  </div>
</div>
