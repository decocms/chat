<script lang="ts">
  import type { ProfileResult } from "../../../shared/schemas";
  import { agentFullName, ownerHandle } from "../../../shared/refs/format";
  import { isBotOwner } from "../chat/model";
  import AgentCardFace from "./AgentCardFace.svelte";
  import AgentCardLive from "./AgentCardLive.svelte";
  import AgentCardOwner from "./AgentCardOwner.svelte";
  import type { AgentCardProps } from "./card";

  /** `person`: the agent's person; null while their profile loads, and for a bot. */
  let { card, person }: { card: AgentCardProps; person: ProfileResult | null } =
    $props();
  const bot = $derived(isBotOwner(card.owner));
  const handle = $derived(person?.handle ?? ownerHandle(card.owner, null));
  const fullName = $derived(
    bot ? card.name : (card.full ?? agentFullName(card.name, handle)),
  );
</script>

<AgentCardFace {card} {fullName} />

<div class="relative mt-3 flex flex-col gap-1.5 text-xs">
  {#if card.live}<AgentCardLive {card} live={card.live} />{/if}
</div>

<div class="relative z-20 mt-auto flex justify-center pt-3">
  {#if !bot}<AgentCardOwner {card} {person} {handle} />{/if}
</div>
