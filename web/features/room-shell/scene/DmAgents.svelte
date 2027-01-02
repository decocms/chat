<script lang="ts">
  import AgentFootSkeleton from "../../agents/AgentFootSkeleton.svelte";
  import AgentPresenceRows from "../../room-sidebar/AgentPresenceRows.svelte";
  import RoomAgents from "./RoomAgents.svelte";
  import type { Scene } from "./scene.svelte";

  /** The open conversation's agents, in the app shell's user center. */
  const { scene }: { scene: Scene } = $props();
  const view = $derived(scene.read.view);
  const nobody = { agents: [], sandboxes: [] };
</script>

{#if view?.trigger}<div data-document-pane="agents" data-agent-footer>
    <RoomAgents
      {view}
      phone={scene.phone}
      onsummary={scene.kind.smart ? scene.dialogs.openAgents : undefined}
    />
  </div>{:else if view}<div class="px-1.5 empty:hidden">
    <AgentPresenceRows
      presence={view.sidebar.presence ?? nobody}
      email={view.sidebar.room.me}
      me={view.sidebar.room.me}
      t={view.sidebar.vb.t}
      name={view.sidebar.vb.name}
      ago={view.sidebar.vb.ago}
      locale={view.sidebar.locale}
    />
  </div>{:else}<AgentFootSkeleton
    lang={scene.kind.lang}
    room={scene.room.id}
    summary={scene.kind.smart}
  />{/if}
