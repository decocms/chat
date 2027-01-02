<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import CallStage from "../../call/CallStage.svelte";
  import type { Scene } from "./scene.svelte";

  /** The room's call stage. `fill`: beside the chat, on a computer. */
  const {
    scene,
    room,
    fill = false,
  }: { scene: Scene; room: Room; fill?: boolean } = $props();
  const call = $derived(scene.call);
</script>

<CallStage
  {room}
  call={call.session}
  send={call.send}
  open={scene.room.browser.openExternal}
  avatar={call.avatar}
  title={call.title}
  {fill}
  staged={call.staged}
  bind:cameraOpen={call.cameraOpen}
  chatHidden={fill ? call.chatHidden : undefined}
  onchat={call.toggleChat}
  onclose={fill ? call.closeStage : undefined}
  t={scene.services.t}
/>
