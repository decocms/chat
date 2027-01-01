<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { createInboxPages } from "./pages.svelte";
  /** The end of the results: the server's search failed, or it has more. */
  let {
    pages,
    t,
  }: {
    pages: ReturnType<typeof createInboxPages>;
    t: (text: string) => string;
  } = $props();
</script>

{#if pages.failed}
  <div
    data-inbox-search-error
    class="flex flex-col items-center gap-2 px-3 py-4 text-center"
  >
    <p role="status" class="m-0 text-[13px] text-muted-foreground">
      {t("Não deu para buscar.")}
    </p>
    <Button variant="outline" size="sm" onclick={pages.retry}
      >{t("Tentar de novo")}</Button
    >
  </div>
{:else if pages.more}<Button
    variant="ghost"
    size="sm"
    class="my-2 self-center"
    disabled={pages.loading}
    onclick={pages.showMore}>{t("Mostrar mais")}</Button
  >{/if}
