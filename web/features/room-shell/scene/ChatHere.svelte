<script lang="ts">
  import Chat from "../../chat/Chat.svelte";
  import SuggestionPreview from "../../room-sidebar/SuggestionPreview.svelte";
  import type { SceneView } from "./types";

  /** The open thread's chat, or the thread that somebody suggests. */
  const { view }: { view: SceneView } = $props();
</script>

{#if view.suggestion}<SuggestionPreview
    {...view.suggestion}
  />{:else if view.chat}<Chat {...view.chat} />{/if}
