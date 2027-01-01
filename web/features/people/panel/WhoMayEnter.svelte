<script lang="ts">
  import { companyDomain, inOrgRoom } from "../access";
  import type { PeopleRoom } from "../model";
  import OpenToCompany from "../OpenToCompany.svelte";
  import OpenToOrg from "../OpenToOrg.svelte";
  import type { ChatBridge } from "../../../app/chatTypes";

  /** The switches that open the room to your company's domain and to its organization. */
  let {
    room,
    t,
    class: className,
  }: { room: PeopleRoom; t: ChatBridge["t"]; class: string } = $props();
  const domain = $derived(companyDomain(room));
</script>

{#if domain}<OpenToCompany
    roomId={room.id}
    {domain}
    {t}
    class={className}
  />{/if}{#if inOrgRoom(room)}<OpenToOrg
    roomId={room.id}
    {t}
    class={className}
  />{/if}
