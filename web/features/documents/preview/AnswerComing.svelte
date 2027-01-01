<script lang="ts" module>
  const LINES = ["w-full", "w-full", "w-full", "w-1/2"];
</script>

<script lang="ts">
  /** The answer that this doc will have is on its way. */
  let { who, lang }: { who: string; lang: string } = $props();
</script>

<div role="status" data-doc-writing class="my-4 grid gap-2">
  <b class="text-sm font-semibold text-primary"
    >✻ {lang === "en"
      ? `${who} is writing the answer…`
      : `${who} está escrevendo a resposta…`}</b
  >
  {#each LINES as width, line (line)}<i
      class="block h-3 animate-pulse rounded-md bg-muted {width}"
    ></i>{/each}
</div>
