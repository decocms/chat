<script lang="ts">
  import PhoneRoomTop from "../../phone-bar/PhoneRoomTop.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The row at the top of a conversation, with the phone's one bar. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const search = () => scene.showPane("search");
</script>

<PhoneRoomTop
  presentation={scene.props.presentation}
  header={view.header}
  layout={scene.room.layout}
  current={scene.room.current}
  back={scene.way.back}
  panes={scene.panel.items}
  solo={scene.kind.smart}
  waits={scene.writing.waits}
  threadsPage={scene.writing.tabsPage === "threads"}
  onnewthread={!scene.archive.on && scene.kind.member
    ? scene.way.newThread
    : undefined}
  agentsOnline={scene.agentsOnline}
  onsearch={search}
/>
