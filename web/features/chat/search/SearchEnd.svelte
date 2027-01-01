<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { nothingText, type SearchWords } from "./hits";
  import type { createSearchPages } from "./pages.svelte";
  /** The end of the list: the server's search failed (a phone says it), "Mostrar mais", or nothing was found. */
  let {
    pages,
    empty,
    phone,
    vb,
  }: {
    pages: ReturnType<typeof createSearchPages>;
    /** A search that lists nothing. */
    empty: boolean;
    phone: boolean;
    vb: SearchWords;
  } = $props();
  const broken = () => phone && pages.failed;
</script>

{#if broken()}<li
    data-search-error
    class="flex flex-col items-center gap-2 px-4 py-4 text-center"
  >
    <span role="status" class="text-muted-foreground"
      >{vb.t("Não deu para buscar.")}</span
    ><Button variant="outline" class="h-11" onclick={pages.retry}
      >{vb.t("Tentar de novo")}</Button
    >
  </li>{:else if pages.more && !pages.loading}<li
    class="flex justify-center p-2"
  >
    <Button
      variant="ghost"
      size="sm"
      data-search-more
      disabled={pages.paging}
      aria-busy={pages.paging || undefined}
      onclick={pages.showMore}
      >{#if pages.paging}<Spinner size="xs" />{/if}{vb.t(
        "Mostrar mais",
      )}</Button
    >
  </li>{/if}
{#if empty && !pages.loading && !broken()}<li
    class="px-4 py-10 text-center text-muted-foreground"
  >
    <span class="line-clamp-2 break-words"
      >{nothingText(vb, pages.searched)}</span
    >
  </li>{/if}
