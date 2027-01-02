<script lang="ts">
  import CallPanelHere from "./CallPanelHere.svelte";
  import PhoneStripHere from "./PhoneStripHere.svelte";
  import PhoneTopHere from "./PhoneTopHere.svelte";
  import RoomBar from "./RoomBar.svelte";
  import type { Scene } from "./scene.svelte";

  /** Over the page: the room's top bar and, with the phone's one bar, the way back to the call and the row of a
   *  conversation. */
  const { scene }: { scene: Scene } = $props();
  const view = $derived(scene.read.view);
  /** The search has the top of the page for its field. */
  const searching = $derived(
    scene.read.layout.sheet === "doc" && scene.read.layout.pane === "search",
  );
</script>

{#if scene.writing.bar && scene.call.aside}<!-- Over everything, an open pane too: the way back to the call. -->
  <div class="px-4 py-2">
    <CallPanelHere call={scene.call} t={scene.services.t} />
  </div>{/if}{#if scene.writing.bar && view}<PhoneTopHere
    {scene}
    {view}
  />{#if !searching}<PhoneStripHere
      {scene}
      {view}
    />{/if}{/if}{#if view}<RoomBar {scene} {view} />{/if}
