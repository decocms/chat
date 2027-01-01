<script lang="ts">
  import type { ProfileResult } from "../../../shared/schemas";
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { AgentCardProps } from "./card";
  import { profileText } from "./copy";

  /** "de @ana" with the person's face. */
  let {
    card,
    person,
    handle,
  }: {
    card: AgentCardProps;
    person: ProfileResult | null;
    handle: string;
  } = $props();
  const byOwner = () => profileText(card.lang, "agentBy", { owner: handle });
</script>

{#snippet face()}<span
    data-agent-card-owner={card.owner}
    class="inline-flex items-center gap-1.5 text-xs text-holo-muted"
    ><Avatar
      subject={{
        kind: "person",
        name: person?.name ?? handle,
        picture: person?.avatar,
      }}
      size="xs"
      class="size-5"
    />{byOwner()}</span
  >{/snippet}
{#if card.ownerTrigger}{@render card.ownerTrigger(
    face,
    handle,
  )}{:else}{@render face()}{/if}
