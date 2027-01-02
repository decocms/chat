<script lang="ts" module>
  /** What the foot bar calls each list. */
  export const TITLES = {
    threads: "Inbox",
    dms: "DMs",
    rooms: "Salas",
  } as const;
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import ListPills from "../../list-pills/ListPills.svelte";
  import { homeText } from "../copy";
  import HomeSearch from "../HomeSearch.svelte";
  import { HOME_BAR, HOME_SEARCH } from "../shape";
  import type { HomeBridge } from "../types";
  import type { PhoneInbox, ThreadsPill } from "./inbox.svelte";
  /**
   * Only search on top (Gimenes, df22340d msg 3388): no title (the foot bar names the list; the h1 stays for screen
   * readers), no buttons. + is the floating button at the bottom right, you are the foot bar's last item (PhoneTabs),
   * and "Salas da empresa" is a row of the announcements under the search.
   */
  let {
    home,
    inbox,
    t,
    found,
  }: {
    home: HomeBridge;
    inbox: PhoneInbox;
    t: Translate;
    /** The search shows its results: the pills wait, hidden. */
    found: boolean;
  } = $props();
  const title = () =>
    home.smartTab
      ? t(TITLES[home.smartTab])
      : homeText(home.lang, "chatsTitle");
  const openSearch = () => home.onsearch();
  const pick = (pill: ThreadsPill) => inbox.pick(pill);
</script>

<header data-home-bar class={HOME_BAR}>
  <h1 class="sr-only">
    {title()}
  </h1>
  {#if home.search}<HomeSearch
      search={home.search}
      lang={home.lang}
      away={home.away}
    />{:else}<button
      type="button"
      data-home-search
      class={[
        HOME_SEARCH,
        "cursor-pointer outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
      ]}
      onclick={openSearch}
      ><Icon icon="search-md" class="size-5 shrink-0" /><span
        class="min-w-0 truncate"
        >{homeText(home.lang, "searchPlaceholder")}</span
      ></button
    >{/if}
  <!-- The pills are in the sticky bar: they stay on top with the search while the list scrolls (Gimenes,
    df22340d msg 4928). -->
  {#if home.smartTab === "threads"}<ListPills
      pills={inbox.pills(t)}
      active={inbox.pill}
      onpick={pick}
      label={t("Lista da barra lateral")}
      class={found ? "hidden" : "-mx-4 mt-1 px-4"}
    />{/if}
</header>
