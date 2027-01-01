<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../../app/chatTypes";
  import SectionHeader from "../../room-sidebar/SectionHeader.svelte";
  import { invitedTo, type PeopleRoom } from "../model";

  /** The sidebar's list: everyone in the room, then who was invited. */
  let {
    joined,
    room,
    t,
    member,
  }: {
    joined: readonly string[];
    room: PeopleRoom;
    t: ChatBridge["t"];
    /** One person's row. */
    member: Snippet<[string]>;
  } = $props();
  const invited = $derived(invitedTo(room));
</script>

{#each joined as email (email)}{@render member(email)}{/each}
{#if invited.length}<SectionHeader title={t("Convidados")} level={4} />
  {#each invited as email (email)}{@render member(email)}{/each}{/if}
