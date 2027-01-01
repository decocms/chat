<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { homeIssue, homeText, type HomeLanguage } from "../copy";
  /** What the search says under its rows: it looks, it found nothing, a part did not come, or it failed. */
  let {
    view,
    empty,
    lang,
    onretry,
  }: {
    view: {
      query: string;
      loading: boolean;
      error: string;
      result: { failed?: unknown } | null;
    };
    /** No rows are drawn. */
    empty: boolean;
    lang: HomeLanguage;
    onretry: () => void;
  } = $props();
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
</script>

{#if empty && !view.loading}<p
    data-home-search-empty
    class="m-0 px-4 py-10 text-center text-muted-foreground"
  >
    {text(view.query.trim().length >= 2 ? "noConversations" : "noMatches")}
  </p>{/if}
{#if view.loading && empty}<p
    role="status"
    class="m-0 px-4 py-10 text-center text-muted-foreground"
  >
    {text("searching")}
  </p>{:else if view.loading}<p role="status" class="sr-only">
    {text("searching")}
  </p>{/if}
{#if view.result?.failed}<div
    class="flex items-center gap-3 px-4 py-2 text-muted-foreground"
  >
    <p role="status" class="m-0 flex-1">{text("partial")}</p>
    <Button variant="outline" size="sm" onclick={onretry}
      >{text("retry")}</Button
    >
  </div>{/if}
{#if view.error}<div class="flex items-center gap-3 px-4 py-2">
    <p role="alert" class="m-0 flex-1 break-words text-destructive-text">
      {homeIssue(lang, view.error, "Não deu para buscar.")}
    </p>
    <Button variant="outline" size="sm" onclick={onretry}
      >{text("retry")}</Button
    >
  </div>{/if}
