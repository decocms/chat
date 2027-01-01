<script lang="ts">
  import InboxSearchResults from "../InboxSearchResults.svelte";
  import InboxSkeleton from "../InboxSkeleton.svelte";
  import type { ThreadList } from "./list.svelte";
  import ListRows from "./ListRows.svelte";
  import NothingForYou from "./NothingForYou.svelte";
  import { bodyClass } from "./rowClass";
  import type { InboxListProps } from "./types";
  /** What is under the bar: the search's results, the threads, or why there are none. */
  let { list, at }: { list: ThreadList; at: InboxListProps } = $props();
  const jump = (id: number, thread: string) =>
    at.onjump ? at.onjump(id, thread) : at.onopen(thread);
  const showAll = () => list.pill.pick("all");
  const nothing = () =>
    at.room.epics.length
      ? at.vb.t("Nenhuma thread aqui.")
      : at.vb.t("Nenhuma conversa ainda");
</script>

<div class={bodyClass(list.centered)}>
  {#if list.state === "search"}<InboxSearchResults
      value={list.words}
      room={at.room}
      vb={at.vb}
      thread={at.thread}
      threads={list.threads.rows}
      onopen={at.onopen}
      search={at.search}
      onjump={jump}
    />{:else if list.state === "loading"}<InboxSkeleton
    />{:else if list.state === "rows"}<ListRows
      {list}
      {at}
    />{:else if list.state === "failed"}<p
      class="px-3 py-6 text-center text-[13px] text-muted-foreground"
    >
      {at.vb.t("Não deu para carregar as threads.")}
    </p>{:else if list.open}<NothingForYou
      count={list.open.count}
      faces={list.open.faces}
      onall={showAll}
      vb={at.vb}
    />{:else}<p
      data-inbox-empty
      class="px-3 py-6 text-center text-[13px] text-muted-foreground"
    >
      {nothing()}
    </p>{/if}
</div>
