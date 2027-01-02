<script lang="ts">
  import PhoneRoomRow from "../../phone-bar/PhoneRoomRow.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The phone's bar of this room: alone, in the field's pill, or at the foot of the drawer. */
  const {
    scene,
    view,
    within,
    returns,
  }: {
    scene: Scene;
    view: SceneView;
    within?: "field" | "drawer";
    returns?: boolean;
  } = $props();
  const writing = $derived(scene.writing);
</script>

<PhoneRoomRow
  presentation={scene.props.presentation}
  header={view.header}
  layout={scene.room.layout}
  current={scene.room.current}
  back={scene.way.back}
  panes={scene.panel.items}
  solo={scene.kind.smart}
  filter={scene.pills.label}
  agentsOnline={scene.agentsOnline}
  composer={view.composer}
  writes={writing.writes}
  recording={writing.recording}
  waits={writing.waits}
  oncompose={writing.compose}
  onPane={scene.showPane}
  guard={scene.rowGuard}
  {within}
  {returns}
/>
