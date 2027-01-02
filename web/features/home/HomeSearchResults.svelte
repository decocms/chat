<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import type { Facts } from "../../../shared/state/types";
  import type { SearchSession } from "../app-navigation/search";
  import { searchGroups, searchRows } from "../app-navigation/searchRows";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import ChatList from "./ChatList.svelte";
  import SearchHit from "./search/SearchHit.svelte";
  import SearchNotes from "./search/SearchNotes.svelte";
  import { homeText, type HomeLanguage } from "./copy";
  import type { RoomTarget } from "./model";
  /**
   * The phone home's search results, in the list's place (HomeSearch, Gimenes msg 4159): the rows and groups of Cmd+K
   * (searchRows.ts, the same session and data), each drawn with the home list's own row. A room or DM is its row of
   * the list (ChatList, with its last line and badges); a thread, a message or a pasted link is the list's InboxRow
   * with its room's avatar (SearchHit). A tap opens it as Cmd+K does.
   */
  const props: {
    search: SearchSession;
    me: MeResult;
    facts: Facts;
    now: number;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
    mentioned?: ReadonlySet<string>;
  } = $props();
  const view = $derived(props.search.state);
  const found = () => {
    const { query, result } = view.current;
    const link = props.search.link(query);
    return searchRows({
      me: props.me,
      lang: props.lang,
      query,
      recent: [],
      result,
      link,
    });
  };
  const groups = $derived(searchGroups(found(), props.lang));
  const roomsOf = (rows: (typeof groups)[number]["rows"]) =>
    rows.map(({ row }) => row.target.roomId);
  const open = (target: RoomTarget) => props.search.activateTarget(target);
  const retry = () => props.search.edit(view.current.query);
</script>

<section
  data-home-search-results
  aria-label={homeText(props.lang, "search")}
  aria-busy={view.current.loading || undefined}
  class="w-full"
>
  {#each groups as { group, label, rows } (group)}<h2
      class="m-0 px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground"
    >
      {label}
    </h2>
    {#if group === "rooms" || group === "dms"}<ChatList
        only={roomsOf(rows)}
        {label}
        me={props.me}
        facts={props.facts}
        now={props.now}
        lang={props.lang}
        ago={props.ago}
        onnavigate={open}
        onmenu={props.onmenu}
        mentioned={props.mentioned}
      />{:else}<ul class="m-0 w-full list-none px-2 py-0">
        {#each rows as { row } (row.key)}<SearchHit
            {row}
            me={props.me}
            lang={props.lang}
            ago={props.ago}
            onopen={open}
          />{/each}
      </ul>{/if}{/each}
  <SearchNotes
    view={view.current}
    empty={!groups.length}
    lang={props.lang}
    onretry={retry}
  />
</section>
