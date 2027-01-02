<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import { homeText } from "../copy";
  import HomeSearch from "../HomeSearch.svelte";
  import { leaveHomeSearch } from "../search/searchPlace.svelte";
  import { HOME_BAR, HOME_HEAD } from "../shape";
  import type { HomeBridge } from "../types";
  import type { PhoneInbox, ThreadsPill } from "./inbox.svelte";
  import { TITLES } from "./PhoneHomeBar.svelte";
  /** The start of the home's list, for the people who have the phone's bar: the list's name and its filter, which scroll
   *  away. The bar's Buscar puts the search's field here, and it stays at the top. */
  const {
    home,
    inbox,
    t,
  }: { home: HomeBridge; inbox: PhoneInbox; t: Translate } = $props();
  const { pills, search } = untrack(() => home);
  const found = search?.state;
  const searching = $derived(!!found?.current.open && found.current.inline);
  const title = () =>
    home.smartTab
      ? t(TITLES[home.smartTab])
      : homeText(home.lang, "chatsTitle");
  const filters = $derived(home.smartTab === "threads" && !home.away);
  const here = {
    get pills() {
      return inbox.pills(t);
    },
    get active() {
      return inbox.pill;
    },
    pick: (id: string) => inbox.pick(id as ThreadsPill),
  };
  $effect(() => (filters ? pills?.show(here) : undefined));
  const leave = () => {
    if (search) leaveHomeSearch(search);
  };
</script>

<header
  data-home-bar
  class={searching
    ? [
        HOME_BAR,
        "flex items-center gap-1 pt-[max(0.5rem,env(safe-area-inset-top))]",
      ]
    : undefined}
>
  <div class={searching ? "sr-only" : HOME_HEAD}>
    <h1 class="m-0 text-xl leading-7 font-semibold">{title()}</h1>
    {#if filters}<p
        data-home-filter
        class="m-0 min-w-0 truncate text-sm leading-6 text-muted-foreground"
      >
        {pills?.label ?? ""}
      </p>{/if}
  </div>
  {#if searching}<IconButton
      label={t("Voltar")}
      size="icon"
      data-home-search-back
      class="-ml-2 size-11 shrink-0 rounded-full"
      onclick={leave}><Icon icon="arrow-left" size={22} /></IconButton
    >{/if}
  <!-- It is always there: it follows the browser's history. -->
  {#if search}<div class={searching ? "min-w-0 flex-1" : "hidden"}>
      <HomeSearch {search} lang={home.lang} away={home.away} stays />
    </div>{/if}
</header>
