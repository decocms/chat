<script lang="ts" module>
  import type { SearchFilter } from "../chat/roomSearch";
  import type { InboxRow } from "./inbox";
  import type { SearchRoom, SearchWords } from "./search/hits";
  import type { SearchRequest } from "./search/pages.svelte";
  type InboxSearchProps = {
    value: SearchFilter;
    room: SearchRoom;
    vb: SearchWords;
    thread?: string;
    threads?: readonly InboxRow[];
    onopen?: (id: string) => void;
    search?: SearchRequest;
    onjump: (id: number, thread: string) => void;
  };
  const NO_THREADS: readonly InboxRow[] = [];
</script>

<script lang="ts">
  import { searchActive } from "../chat/roomSearch";
  import InboxSkeleton from "./InboxSkeleton.svelte";
  import {
    messagesFound,
    threadName,
    threadsFound,
    trimmed,
  } from "./search/hits";
  import MessageResult from "./search/MessageResult.svelte";
  import { createInboxPages } from "./search/pages.svelte";
  import ResultsEnd from "./search/ResultsEnd.svelte";
  import ResultsTitle from "./search/ResultsTitle.svelte";
  import ThreadResult from "./search/ThreadResult.svelte";
  /** What the search of a list finds: the threads by their title, then the messages. */
  const props: InboxSearchProps = $props();
  const filter = $derived(trimmed(props.value));
  const pages = createInboxPages(
    () => filter,
    () => props,
  );
  const threads = $derived(threadsFound(props.threads ?? NO_THREADS, filter));
  const messages = $derived(messagesFound(props.room.messages, filter, pages));
  const nothing = () =>
    filter.text
      ? props.vb.t("Nada para “{q}”", { q: filter.text })
      : props.vb.t("Nenhum resultado");
  const openOf = (id: string) => () => props.onopen?.(id);
</script>

{#if !searchActive(filter)}<p
    class="px-3 py-6 text-center text-[13px] text-muted-foreground"
  >
    {props.vb.t(
      props.onopen
        ? "Busque por título de thread ou texto de mensagem."
        : "Busque por texto de mensagem.",
    )}
  </p>{:else if threads.length || messages.length}{#if threads.length}<ResultsTitle
      title={props.vb.t("Threads")}
      count={threads.length}
    />
    {#each threads as row (row.epic.id)}<ThreadResult
        {row}
        selected={props.thread === row.epic.id}
        query={filter.text}
        when={row.at ? props.vb.ago(row.at) : ""}
        onopen={openOf(row.epic.id)}
      />{/each}{/if}{#if messages.length}<ResultsTitle
      title={props.vb.t("Mensagens")}
      count={messages.length}
    />
    {#each messages as hit (hit.id)}<MessageResult
        {hit}
        me={props.room.me}
        place={threadName(props.room, hit.thread)}
        query={filter.text}
        vb={props.vb}
        onjump={props.onjump}
      />{/each}{/if}{:else if pages.loading}<InboxSkeleton
    rows={3}
  />{:else if !pages.failed}<p
    data-inbox-search-empty
    class="px-3 py-6 text-center text-[13px] text-muted-foreground"
  >
    {nothing()}
  </p>{/if}
<ResultsEnd {pages} t={props.vb.t} />
