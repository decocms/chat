<script lang="ts">
  import type { BroadcastPreviewResult } from "../../../shared/schemas";
  import BroadcastExcludedRow from "./BroadcastExcludedRow.svelte";
  import {
    excludedLabel,
    excludedSummary,
    othersOut,
    type Copy,
  } from "./model";

  /** Who is left out and why, with "Desfazer" on the ones you took out. */
  let {
    preview,
    onrestore,
    t,
  }: {
    preview: BroadcastPreviewResult;
    onrestore: (email: string) => void;
    t: Copy;
  } = $props();
  const others = $derived(othersOut(preview));
</script>

{#if excludedSummary(preview, t)}<div
    data-broadcast-excluded
    class="flex flex-col gap-1 rounded-control bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground"
  >
    <p class="m-0">{excludedSummary(preview, t)}</p>
    {#if others.length}<ul class="m-0 flex list-none flex-col gap-0.5 p-0">
        {#each others as person (person.email)}<BroadcastExcludedRow
            {person}
            {onrestore}
            {t}
          />{/each}
      </ul>{/if}
  </div>{/if}
