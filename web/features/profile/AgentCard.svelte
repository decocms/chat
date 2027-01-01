<script lang="ts">
  import { isBotOwner } from "../chat/model";
  import AgentCardBody from "./AgentCardBody.svelte";
  import AgentCardShell from "./AgentCardShell.svelte";
  import AgentCardSkeleton from "./AgentCardSkeleton.svelte";
  import { fetchProfile } from "./api";
  import type { AgentCardProps } from "./card";

  /** An agent's own card (Gimenes, thread 01699c39): the person card's shell (ProfileCard) with the agent in it, its
   *  @full name, its account (email · plan) and model and machine chips, how it is here (on/off, working, its current task, context, last seen: what
   *  the room already knows, `live`) and its person, whose card `owner` opens. No "send a message": you talk to an
   *  agent in a room. The skeleton is the same shell, so the card does not jump when its person's profile arrives. */
  const card: AgentCardProps = $props();
  const noPerson = $derived(isBotOwner(card.owner) || card.owner === "ai");
</script>

{#await noPerson ? Promise.resolve(null) : (card.loadProfile ?? fetchProfile)(card.owner)}<!-- In a drawer, the size is right from the start: what the room knows shows before its person's name. --><AgentCardShell
    {card}
    >{#if card.sheet}<AgentCardBody
        {card}
        person={null}
      />{:else}<AgentCardSkeleton />{/if}</AgentCardShell
  >{:then person}<AgentCardShell {card}
    ><AgentCardBody {card} {person} /></AgentCardShell
  >
{/await}
