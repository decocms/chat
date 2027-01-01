<script lang="ts">
  import PhoneRoomSection from "../PhoneRoomSection.svelte";
  import RoomAgents from "./RoomAgents.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** Equipe beside the chat (desktop), or in the doc sheet (phone), like Discord's member list: each person with their
   *  agents as marks on the right of the row, and only "Adicionar agent" under yours. A click on your row opens your
   *  agents with their switches (mock v4); the queue is in "Adicionar agent" (Pamela, mock v3). */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const dialogs = $derived(scene.dialogs);
</script>

{#snippet mine()}<div data-team-mine class="ml-11">
    <RoomAgents
      {view}
      phone={scene.phone}
      connect
      bind:mine={dialogs.self}
      anchor={dialogs.selfFrom}
      room={view.sidebar.room.book.title}
    />
  </div>{/snippet}
<div data-pane-people class="min-h-0">
  <PhoneRoomSection
    part="people"
    sidebar={view.sidebar}
    members
    phone={scene.phone}
    mine={view.trigger ? mine : undefined}
    onself={view.trigger ? dialogs.openSelf : undefined}
  />
</div>
