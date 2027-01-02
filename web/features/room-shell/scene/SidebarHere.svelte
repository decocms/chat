<script lang="ts">
  import CallSidebarRow from "../../call/CallSidebarRow.svelte";
  import Sidebar from "../../room-sidebar/Sidebar.svelte";
  import CallPanelHere from "./CallPanelHere.svelte";
  import type { Scene } from "./scene.svelte";
  import SidebarFoot from "./SidebarFoot.svelte";
  import type { SceneView } from "./types";

  /** The room's sidebar: its threads, its call, and at the foot your notices and your agents. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const call = $derived(scene.call);
  const t = $derived(scene.services.t);
</script>

{#snippet callPanel()}<CallPanelHere {call} {t} />{/snippet}
{#snippet callRow()}<CallSidebarRow
    call={call.session}
    peers={view.header.room.call}
    avatar={call.avatar}
    name={call.name}
    {t}
  />{/snippet}
<Sidebar
  {...view.sidebar}
  scopedForYou={scene.threads.forYou}
  search={scene.search}
  onjump={scene.jump}
  call={view.header.room.call?.length ? callRow : undefined}
  callPanel={call.on || call.elsewhere ? callPanel : undefined}
>
  {#snippet footer(rows)}<SidebarFoot {scene} {view} {rows} />{/snippet}
</Sidebar>
