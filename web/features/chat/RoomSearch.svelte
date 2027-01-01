<script lang="ts" module>
  import type { RoomSearchResult } from "../../../shared/schemas";
  import type { SearchFilter } from "./roomSearch";
  import type { Hit, SearchThread, SearchWords } from "./search/hits";
  /** A group's name, when the list has threads and messages. */
  const GROUP =
    "px-2.5 pt-2 pb-0.5 text-xs font-semibold text-muted-foreground";
  const NO_THREADS: readonly SearchThread[] = [];
  type RoomSearchProps = {
    roomId: string;
    messages: readonly Hit[];
    me: string;
    /** A phone: the pane says what to do while the search is empty, and what to do when the server's search failed. */
    phone?: boolean;
    /** The room's threads, found by their title (a phone; a person has no titles). */
    threads?: readonly SearchThread[];
    onopen?: (thread: string) => void;
    epicTitle: (thread: string) => string | null;
    vb: SearchWords;
    /** The room's roster by agent id: an agent's own picture comes from it. */
    agentsById?: Readonly<Record<string, { avatar?: number | null }>>;
    search: (
      filter: SearchFilter & { before?: number },
      signal: AbortSignal,
    ) => Promise<RoomSearchResult>;
    onjump: (id: number, thread: string) => void;
  };
</script>

<script lang="ts">
  import { agentPictureOf } from "../../lib/components/avatar";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import {
    mergeHits,
    roomSearch,
    searchActive,
    searchOf,
    searchLoaded,
  } from "./roomSearch";
  import HitRow from "./search/HitRow.svelte";
  import { countText, titlesOf } from "./search/hits";
  import { createSearchPages } from "./search/pages.svelte";
  import SearchEnd from "./search/SearchEnd.svelte";
  import ThreadHit from "./search/ThreadHit.svelte";
  /**
   * The room's message search, in the pane beside the chat (like Discord's): by words, by a person, or both. It lists
   * the matches this room has loaded and the server's pages of the room's history, newest first, with "Mostrar mais"
   * for the next page. A click jumps to the message. On a phone it is the room's one search: the field is in the top bar
   * (RoomHeader), and the threads whose title matches come first, as in the computer's sidebar (InboxSearchResults).
   */
  const props: RoomSearchProps = $props();
  const filter = $derived(searchOf($roomSearch, props.roomId));
  const active = () => searchActive(filter);
  const threads = () => props.threads ?? NO_THREADS;
  const pages = createSearchPages(
    () => filter,
    () => props,
  );
  const hits = $derived(
    mergeHits(searchLoaded(props.messages, filter), pages.hits, pages.more),
  );
  const titles = $derived(titlesOf(threads(), filter));
  const found = () => titles.length + hits.length;
</script>

<section
  data-room-search
  aria-label={props.vb.t("Buscar nesta sala")}
  class="flex min-h-0 flex-1 flex-col font-sans text-sm text-foreground"
>
  <!-- Desktop: the field is in the top bar; here only how many it found (like Discord's "N Results"). -->
  {#if active()}<p
      role="status"
      class="m-0 flex shrink-0 items-center gap-2 px-4 pt-3 pb-1 text-xs font-semibold text-muted-foreground"
    >
      {countText(props.vb, found(), pages.more)}{#if pages.loading}<Spinner
          size="xs"
        />{/if}
    </p>{:else if props.phone}<p
      class="m-0 px-4 py-10 text-center text-sm text-muted-foreground"
    >
      {props.vb.t(
        threads().length
          ? "Busque por threads e mensagens, ou escolha uma pessoa."
          : "Busque por palavras ou escolha uma pessoa.",
      )}
    </p>{/if}
  <ol
    class="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-2"
  >
    {#if titles.length}<li class={GROUP}>{props.vb.t("Threads")}</li>
      {#each titles as thread (thread.id)}<ThreadHit
          {thread}
          query={filter.text}
          vb={props.vb}
          onopen={props.onopen}
        />{/each}
      {#if hits.length}<li class={GROUP}>
          {props.vb.t("Mensagens")}
        </li>{/if}{/if}
    {#each hits as hit (hit.id)}<HitRow
        {hit}
        roomId={props.roomId}
        picture={agentPictureOf(props.roomId, hit.agent_id, props.agentsById)}
        query={filter.text}
        epicTitle={props.epicTitle}
        vb={props.vb}
        onjump={props.onjump}
      />{/each}
    <SearchEnd
      {pages}
      empty={active() && !found()}
      phone={!!props.phone}
      vb={props.vb}
    />
  </ol>
</section>
