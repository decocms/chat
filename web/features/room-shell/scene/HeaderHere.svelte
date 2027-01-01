<script lang="ts">
  import CallPanelHere from "./CallPanelHere.svelte";
  import RoomBar from "./RoomBar.svelte";
  import type { Scene } from "./scene.svelte";

  /** Over the page: the room's top bar and, with the phone's one bar, the way back to the call. */
  const { scene }: { scene: Scene } = $props();
  const view = $derived(scene.read.view);
</script>

{#if scene.writing.bar && scene.call.aside}<!-- Over everything, an open pane too: the way back to the call. -->
  <div class="px-4 py-2">
    <CallPanelHere call={scene.call} t={scene.services.t} />
  </div>{/if}{#if view}<RoomBar {scene} {view} />{/if}
