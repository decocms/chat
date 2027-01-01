<script lang="ts">
  import { oneLine } from "./row";
  import RowDraft from "./RowDraft.svelte";
  import RowWho from "./RowWho.svelte";
  import type { InboxRowProps } from "./types";
  /** The row's second line: the place, then what waits on you, else your draft, else the last message. */
  let {
    place,
    reason,
    draft,
    preview,
    you,
  }: Pick<InboxRowProps, "place" | "draft" | "preview"> & {
    /** Why it waits on you. */
    reason: string | undefined;
    you: string;
  } = $props();
  /** Between the place and the preview. A text at the edge of an {#if} loses its spaces; an expression keeps them. */
  const DOT = " · ";
</script>

<span class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
  >{#if place}<span data-inbox-place class="font-medium text-foreground/70"
      >{place}</span
    >{DOT}{/if}{#if reason !== undefined}<span
      data-inbox-reason
      class="font-medium text-foreground/80">{reason}</span
    >{:else if draft}<RowDraft {...draft} />{:else if preview}<RowWho
      who={preview.who}
      {you}
    /><span data-inbox-preview-text>{oneLine(preview.text)}</span>{/if}</span
>
