<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { Room } from "../../../shared/room";
  import type { RoomSearchResult } from "../../../shared/schemas";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/cn";
  import type { SidebarBridge } from "../../app/sidebar";
  import { isBot } from "../chat/model";
  import {
    matchesQuery,
    matchesSearch,
    mergeHits,
    searchActive,
    type SearchFilter,
  } from "../chat/roomSearch";
  import { markParts, type InboxRow } from "./inbox";
  import InboxSkeleton from "./InboxSkeleton.svelte";

  let {
    value,
    room,
    vb,
    thread,
    threads = [],
    onopen,
    search,
    onjump,
  }: {
    value: SearchFilter;
    room: Pick<Room, "id" | "me" | "messages" | "epics"> & {
      book: Pick<Room["book"], "title">;
    };
    vb: Pick<SidebarBridge, "t" | "name" | "ago">;
    thread?: string;
    threads?: readonly InboxRow[];
    onopen?: (id: string) => void;
    search?: (
      filter: SearchFilter & { before?: number },
      signal: AbortSignal,
    ) => Promise<RoomSearchResult>;
    onjump: (id: number, thread: string) => void;
  } = $props();
  type Hit = {
    id: number;
    thread: string;
    author: string;
    ts: number;
    text: string;
    kind?: string | null;
    agent_name?: string | null;
    agent_kind?: string | null;
    files?: readonly { name: string }[] | null;
  };
  let remote = $state<Hit[]>([]),
    searchLoading = $state(false),
    more = $state(false),
    failure = $state<{ before?: number } | null>(null);
  const filter = $derived({ text: value.text.trim(), person: value.person });
  const active = $derived(searchActive(filter));
  let controller: AbortController | undefined;
  const threadHits = $derived(
    active && filter.text && !filter.person
      ? threads
          .filter((row) => matchesQuery(row.epic.title, filter.text))
          .sort((a, b) => b.at - a.at)
      : [],
  );
  const messageHits = $derived.by(() => {
    if (!active) return [];
    const local = room.messages.filter((message) =>
      matchesSearch(message, filter),
    );
    return mergeHits<Hit>(local, remote, more);
  });
  async function load(
    next: SearchFilter,
    signal: AbortSignal,
    before?: number,
  ) {
    if (!search) return;
    searchLoading = true;
    failure = null;
    try {
      const page = await search({ ...next, before }, signal);
      if (signal.aborted) return;
      const hits = page.messages.map((message): Hit => ({
        id: message.id,
        thread: message.thread,
        author: message.author,
        ts: message.ts,
        text: message.snippet,
        kind: message.by_agent ? "agent" : null,
        agent_name: message.agent_name,
        agent_kind: message.agent_kind,
        files: message.files,
      }));
      remote = before ? [...remote, ...hits] : hits;
      more = page.more && hits.length > 0;
    } catch {
      if (!signal.aborted) failure = { before };
    } finally {
      if (!signal.aborted) searchLoading = false;
    }
  }
  // One value each: the room is a new object at each of its events, and that alone must not search again.
  const words = $derived(filter.text),
    person = $derived(filter.person),
    roomId = $derived(room.id),
    enabled = $derived(!!search && active);
  $effect(() => {
    const next = { text: words, person };
    void roomId;
    remote = [];
    more = false;
    failure = null;
    searchLoading = enabled;
    if (!enabled) return;
    const pending = new AbortController();
    controller = pending;
    const timer = setTimeout(() => void load(next, pending.signal), 300);
    return () => {
      clearTimeout(timer);
      pending.abort();
      controller = undefined;
    };
  });
  function showMore() {
    if (!searchLoading && controller && more)
      void load(
        filter,
        controller.signal,
        Math.min(...remote.map((hit) => hit.id)),
      );
  }
  function retry() {
    if (!searchLoading && controller && failure)
      void load(filter, controller.signal, failure.before);
  }
  const threadName = (id: string) =>
    room.epics.find((epic) => epic.id === id)?.title ??
    (id === "main" ? room.book.title : id);
</script>

{#snippet marked(
  text: string,
)}{#each markParts(text, filter.text) as part, index (index)}{#if part.hit}<mark
        class="rounded-[3px] bg-warning/20 px-px text-inherit">{part.text}</mark
      >{:else}{part.text}{/if}{/each}{/snippet}
{#if !active}<p class="px-3 py-6 text-center text-[13px] text-muted-foreground">
    {vb.t(
      onopen
        ? "Busque por título de thread ou texto de mensagem."
        : "Busque por texto de mensagem.",
    )}
  </p>{:else if !threadHits.length && !messageHits.length}{#if searchLoading}<InboxSkeleton
      rows={3}
    />{:else if !failure}<p
      data-inbox-search-empty
      class="px-3 py-6 text-center text-[13px] text-muted-foreground"
    >
      {filter.text
        ? vb.t("Nada para “{q}”", { q: filter.text })
        : vb.t("Nenhum resultado")}
    </p>{/if}{:else}{#if threadHits.length}<div
      class="flex items-center px-3 pt-2 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
    >
      {vb.t("Threads")}<span class="ml-auto font-normal normal-case"
        >{threadHits.length}</span
      >
    </div>
    {#each threadHits as row (row.epic.id)}<button
        type="button"
        data-inbox-hit-thread={row.epic.id}
        aria-current={thread === row.epic.id ? "page" : undefined}
        class={cn(
          "relative flex w-full min-w-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent px-3 py-2 text-left font-sans text-[13px] text-sidebar-foreground outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70",
          thread === row.epic.id && "before:bg-sidebar-accent",
        )}
        onclick={() => onopen?.(row.epic.id)}
        ><span class="relative min-w-0 flex-1 truncate font-medium"
          >{@render marked(row.epic.title)}</span
        ><span class="relative shrink-0 text-[11px] text-muted-foreground"
          >{row.at ? vb.ago(row.at) : ""}</span
        ></button
      >{/each}{/if}{#if messageHits.length}<div
      class="flex items-center px-3 pt-2 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
    >
      {vb.t("Mensagens")}<span class="ml-auto font-normal normal-case"
        >{messageHits.length}</span
      >
    </div>
    {#each messageHits as hit (hit.id)}<button
        type="button"
        data-inbox-hit-message={hit.id}
        class="relative flex w-full min-w-0 cursor-pointer gap-2.5 border-0 bg-transparent px-3 py-2 text-left font-sans text-sidebar-foreground outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70"
        onclick={() => onjump(hit.id, hit.thread)}
        ><span
          class="relative grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
          ><Icon icon="message-circle-01" size={15} /></span
        ><span class="relative flex min-w-0 flex-1 flex-col gap-0.5"
          ><span class="flex min-w-0 items-center gap-1.5"
            ><span class="min-w-0 flex-1 truncate text-[12.5px]"
              ><b class="font-medium"
                >{hit.author === room.me && hit.kind !== "agent"
                  ? vb.t("Você")
                  : isBot(hit)
                    ? hit.agent_name || vb.t("Webhook")
                    : vb.name(hit.author)}:</b
              >{" "}{@render marked(
                hit.text ||
                  (hit.files ?? []).map((file) => file.name).join(", "),
              )}</span
            ><span class="shrink-0 text-[11px] text-muted-foreground"
              >{vb.ago(hit.ts)}</span
            ></span
          ><span class="truncate text-[11px] text-muted-foreground"
            >{vb.t("mensagem em")}
            <b class="font-medium text-foreground">{threadName(hit.thread)}</b
            ></span
          ></span
        ></button
      >{/each}{/if}{/if}
{#if failure}
  <div
    data-inbox-search-error
    class="flex flex-col items-center gap-2 px-3 py-4 text-center"
  >
    <p role="status" class="m-0 text-[13px] text-muted-foreground">
      {vb.t("Não deu para buscar.")}
    </p>
    <Button variant="outline" size="sm" onclick={retry}
      >{vb.t("Tentar de novo")}</Button
    >
  </div>
{:else if more}<Button
    variant="ghost"
    size="sm"
    class="my-2 self-center"
    disabled={searchLoading}
    onclick={showMore}>{vb.t("Mostrar mais")}</Button
  >{/if}
