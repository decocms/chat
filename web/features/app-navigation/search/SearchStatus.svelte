<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { homeIssue, homeText, type HomeLanguage } from "../../home/copy";
  import type { SearchSession } from "../search";
  /** Under the results of Cmd+K: nothing found, on its way, only a part came, or it failed (with "Tentar de novo"). */
  let {
    search,
    lang,
    empty,
    live,
  }: {
    search: SearchSession;
    lang: HomeLanguage;
    /** There is no result to show. */
    empty: boolean;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
  } = $props();
  const view = $derived(search.state);
  const { query, loading, result, error } = $derived(view.current);
  const nothing = () =>
    homeText(lang, query.trim().length >= 2 ? "noConversations" : "noMatches");
  const retry = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (live() && event.currentTarget.isConnected) search.edit(query);
  };
</script>

{#snippet again()}<Button variant="outline" size="sm" onclick={retry}
    >{homeText(lang, "retry")}</Button
  >{/snippet}

{#if empty && !loading}<div
    class="flex flex-col items-center gap-2 px-4 py-10 text-center text-muted-foreground"
  >
    <Icon icon="search-md" class="size-6" />
    <p class="m-0">{nothing()}</p>
  </div>{/if}
{#if loading && empty}<p
    role="status"
    class="m-0 px-4 py-10 text-center text-muted-foreground"
  >
    {homeText(lang, "searching")}
  </p>{:else if loading}<p role="status" class="sr-only">
    {homeText(lang, "searching")}
  </p>{/if}
{#if result?.failed}<div
    class="flex items-center gap-3 px-2.5 py-2 text-muted-foreground"
  >
    <p role="status" class="m-0 flex-1">{homeText(lang, "partial")}</p>
    {@render again()}
  </div>{/if}
{#if error}<div class="flex items-center gap-3 px-2.5 py-2">
    <p role="alert" class="m-0 flex-1 break-words text-destructive-text">
      {homeIssue(lang, error, "Não deu para buscar.")}
    </p>
    {@render again()}
  </div>{/if}
