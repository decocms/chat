<script lang="ts">
  import type { ComponentProps } from "svelte";
  import AgentFoot from "../web/features/agents/AgentFoot.svelte";
  import PhoneRoomSection from "../web/features/room-shell/PhoneRoomSection.svelte";
  // Equipe as RoomScene mounts it: the members list, and "Conectar agent" under your row (AgentFoot connect).
  let {
    sidebar,
    owner,
  }: {
    sidebar: ComponentProps<typeof PhoneRoomSection>["sidebar"];
    owner: ComponentProps<typeof AgentFoot>["owner"];
  } = $props();
</script>

{#snippet mine()}<div data-team-mine>
    <AgentFoot
      {owner}
      onopen={() => {}}
      origin="https://chat.decocms.com"
      lang="en"
      connect
    />
  </div>{/snippet}
<PhoneRoomSection part="people" {sidebar} members {mine} />
