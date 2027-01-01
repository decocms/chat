<script lang="ts">
  import type { Suggestion } from "../../../shared/room";
  import type { SuggestionPreviewProps } from "./types";
  import { suggestionIdentity } from "./model";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import SuggestionCard from "./thread/SuggestionCard.svelte";
  let { room, index, owner, vb }: SuggestionPreviewProps = $props();
  const suggestion = $derived(room.suggestions[index]);
  /** Accepted or dismissed: drawn as answered until the room drops it (optimistic). */
  const busy = $derived(
    !!suggestion && !!owner.suggestionIntent(suggestionIdentity(suggestion)),
  );
  /** The answer goes with the suggestion as it was drawn. */
  const answerOf = (shown: Suggestion) => (accept: boolean) => {
    if (busy || !suggestion || !room.members.includes(room.me)) return;
    void owner.suggestion(index, accept, shown);
  };
</script>

{#if suggestion}{#key suggestionIdentity(suggestion)}<Snapshot
      value={suggestion}
      >{#snippet children(shown)}
        <SuggestionCard
          {suggestion}
          {busy}
          {owner}
          {vb}
          answer={answerOf(shown)}
        />{/snippet}</Snapshot
    >{/key}{/if}
