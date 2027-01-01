<script lang="ts">
  /** What the review of the room's doc found. */
  let { notes, lang }: { notes: readonly string[]; lang: string } = $props();
</script>

<aside
  aria-label={lang === "en" ? "Document review" : "Revisão do documento"}
  class="mb-3 space-y-1 rounded-control border border-border bg-muted p-3 text-sm text-muted-foreground"
>
  {#each notes as note, index (index)}<p class="m-0">{note}</p>{/each}
</aside>
