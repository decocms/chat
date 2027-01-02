<script lang="ts">
  import PhoneRoomBar from "../../phone-bar/PhoneRoomBar.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The phone's one bar, in this room. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const kind = $derived(scene.kind);
  const writing = $derived(scene.writing);
  const agents = () => {
    if (!view.trigger || kind.conversation) return undefined;
    return kind.smart ? scene.dialogs.openAgents : scene.showSelf;
  };
</script>

<PhoneRoomBar
  presentation={scene.props.presentation}
  header={view.header}
  layout={scene.room.layout}
  current={scene.room.current}
  back={scene.way.back}
  panes={scene.panel.items}
  composer={view.composer}
  writes={writing.writes}
  composing={writing.composing}
  recording={writing.recording}
  waits={writing.waits}
  solo={kind.smart}
  agentsOnline={scene.agentsOnline}
  oncompose={writing.compose}
  onnewthread={kind.member ? scene.way.newThread : undefined}
  onPane={scene.showPane}
  onagents={agents()}
  onstartcall={scene.call.start}
  onstartcallplain={scene.call.startPlain}
/>
