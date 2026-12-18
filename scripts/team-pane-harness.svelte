<script lang="ts">
  import type { ComponentProps } from "svelte";
  import AgentFoot from "../web/features/agents/AgentFoot.svelte";
  import PhoneRoomSection from "../web/features/room-shell/PhoneRoomSection.svelte";
  // Equipe as RoomScene mounts it: the members list, "Conectar agent" under your row (AgentFoot connect), and your
  // agents with their switches when your row is clicked.
  let open = $state(false),
    anchor = $state<HTMLElement | null>(null);
  let {
    sidebar,
    owner,
    phone = false,
  }: {
    sidebar: ComponentProps<typeof PhoneRoomSection>["sidebar"];
    owner: ComponentProps<typeof AgentFoot>["owner"];
    phone?: boolean;
  } = $props();
</script>

{#snippet mine()}<div data-team-mine>
    <AgentFoot
      {owner}
      onopen={() => {}}
      origin="https://chat.decocms.com"
      lang="en"
      connect
      bind:mine={open}
      {anchor}
      room="Room"
    />
  </div>{/snippet}
<PhoneRoomSection
  part="people"
  {sidebar}
  members
  {phone}
  {mine}
  onself={(row) => {
    anchor = row;
    open = true;
  }}
/>
