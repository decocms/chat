<script lang="ts" module>
  const widest = (rows: readonly string[][]) =>
    rows.reduce((count, row) => Math.max(count, row.length), 0);
  /** One header per column of the widest row, with the words of the file's first row. */
  const headersOf = (rows: readonly string[][]) =>
    Array.from({ length: widest(rows) }, (_, index) => rows[0]?.[index] ?? "");
</script>

<script lang="ts">
  import { viewerText } from "../copy";
  let {
    rows,
    from,
    to,
    lang,
  }: {
    /** The whole file, its header first. */
    rows: readonly string[][];
    from: number;
    to: number;
    lang: "pt" | "en";
  } = $props();
  const headers = $derived(headersOf(rows));
  const shown = () => rows.slice(from, to);
  const nameless = (cell: string, index: number) =>
    cell.trim() ? undefined : `${viewerText(lang, "column")} ${index + 1}`;
</script>

<div class="max-w-full overflow-auto">
  <table class="w-full border-collapse text-left text-sm">
    <thead
      ><tr
        >{#each headers as cell, index (index)}<th
            scope="col"
            aria-label={nameless(cell, index)}
            class="whitespace-pre-wrap border border-border p-2 font-semibold"
            >{cell}</th
          >{/each}</tr
      ></thead
    >
    <tbody
      >{#each shown() as row, index (index)}<tr
          >{#each row as cell, column (column)}<td
              class="whitespace-pre-wrap border border-border p-2">{cell}</td
            >{/each}</tr
        >{/each}</tbody
    >
  </table>
</div>
