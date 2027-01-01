<script lang="ts">
  import { AUTH_REQUEST_TIMEOUT } from "../auth/owner";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { onDestroy } from "svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import {
    AGENT_NAMES,
    agentProvider,
    agentVia,
  } from "../../lib/components/agent";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import type { RoomSearchResult } from "../../../shared/schemas";
  import {
    matchesQuery,
    matchesSearch,
    mergeHits,
    NO_SEARCH,
    roomSearch,
    searchActive,
    searchOf,
    type SearchFilter,
  } from "./roomSearch";
  import BotTag from "../hooks/BotTag.svelte";
  import { isBot } from "./model";
  import { botAvatarUrl } from "../../../shared/avatar";
  import { agentPictureOf } from "../../lib/components/avatar";
  /**
   * The room's message search, in the pane beside the chat (like Discord's): by words, by a person, or both. It lists
   * the matches this room has loaded and the server's pages of the room's history, newest first, with "Mostrar mais"
   * for the next page. A click jumps to the message. On a phone it is the room's one search: the field is in the top bar
   * (RoomHeader), and the threads whose title matches come first, as in the computer's sidebar (InboxSearchResults).
   */
  type Hit = {
    id: number;
    thread: string;
    author: string;
    ts: number;
    text: string;
    /** Written by the person's agent (kind "agent"), in their name. */
    kind?: string | null;
    via?: string | null;
    /** Its @name and kind when it posted (src/agentNames.ts); absent on older messages. */
    agent_name?: string | null;
    agent_kind?: string | null;
    agent_id?: string | null;
    deleted?: number | null;
    files?: readonly { name: string }[] | null;
  };
  let {
    roomId,
    messages,
    me,
    phone = false,
    threads = [],
    onopen,
    epicTitle,
    vb,
    agentsById,
    search,
    onjump,
  }: {
    roomId: string;
    messages: readonly Hit[];
    me: string;
    /** A phone: the pane says what to do while the search is empty, and what to do when the server's search failed. */
    phone?: boolean;
    /** The room's threads, found by their title (a phone; a person has no titles). */
    threads?: readonly { id: string; title: string; at: number }[];
    onopen?: (thread: string) => void;
    epicTitle: (thread: string) => string | null;
    vb: {
      t: (text: string, vars?: Record<string, string | number>) => string;
      name: (email: string) => string;
      ago: (ts: number) => string;
      avatarVersion: (email: string) => number | null | undefined;
    };
    /** The room's roster by agent id: an agent's own picture comes from it. */
    agentsById?: Readonly<Record<string, { avatar?: number | null }>>;
    search: (
      filter: SearchFilter & { before?: number },
      signal: AbortSignal,
    ) => Promise<RoomSearchResult>;
    onjump: (id: number, thread: string) => void;
  } = $props();
  const agentPicture = (hit: Hit) =>
    agentPictureOf(roomId, hit.agent_id, agentsById);
  const filter = $derived(searchOf($roomSearch, roomId));
  const active = $derived(searchActive(filter));
  let remote = $state<Hit[]>([]),
    more = $state(false),
    loading = $state(false),
    paging = $state(false),
    failed = $state<{ before?: number } | null>(null),
    timer: ReturnType<typeof setTimeout> | undefined,
    abort: AbortController | null = null;
  let pending:
    (SearchFilter & { roomId: string; me: string; until: number }) | undefined;
  /** The search of the server's last first page: the empty line names its words, not the words typed since. */
  let searched = $state<SearchFilter>(NO_SEARCH);
  const local = $derived(
    active ? messages.filter((m) => matchesSearch(m, filter)) : [],
  );
  const hits = $derived(mergeHits(local, remote, more));
  const titles = $derived(
    active && filter.text.trim() && !filter.person
      ? threads
          .filter((thread) => matchesQuery(thread.title, filter.text))
          .sort((a, b) => b.at - a.at)
      : [],
  );
  const found = $derived(titles.length + hits.length);
  const toHit = (m: RoomSearchResult["messages"][number]): Hit => ({
    id: m.id,
    thread: m.thread,
    author: m.author,
    ts: m.ts,
    text: m.snippet,
    kind: m.by_agent ? "agent" : null,
    via: m.via,
    agent_name: m.agent_name,
    agent_kind: m.agent_kind,
    agent_id: m.agent_id,
    files: m.files,
  });
  /** One page from the server, then `done` with it (null: it failed, the list keeps what it has), unless a newer
   *  search replaced this one. */
  function ask(
    next: SearchFilter,
    before: number | undefined,
    done: (result: RoomSearchResult | null) => void,
  ) {
    abort?.abort();
    const controller = new AbortController();
    abort = controller;
    search({ ...next, before }, controller.signal).then(
      (result) => !controller.signal.aborted && done(result),
      () => !controller.signal.aborted && done(null),
    );
  }
  // One value each: the room is a new object at each of its events, and that alone must not search again.
  const words = $derived(filter.text),
    person = $derived(filter.person),
    room = $derived(roomId),
    account = $derived(me);
  $effect(() => {
    const next = { text: words.trim(), person };
    // Only share a first page already sent. Use global search's deadline so
    // editing a stalled query can still retry it.
    if (
      pending &&
      pending.roomId === room &&
      pending.me === account &&
      pending.text === next.text &&
      pending.person === next.person &&
      performance.now() < pending.until
    )
      return;
    pending = undefined;
    clearTimeout(timer);
    abort?.abort();
    remote = [];
    more = false;
    paging = false;
    failed = null;
    if (!searchActive(next)) {
      loading = false;
      return;
    }
    loading = true;
    timer = setTimeout(() => first(next, room, account), 300);
  });
  function first(next: SearchFilter, room: string, account: string) {
    loading = true;
    failed = null;
    pending = {
      ...next,
      roomId: room,
      me: account,
      until: performance.now() + AUTH_REQUEST_TIMEOUT,
    };
    ask(next, undefined, (result) => {
      pending = undefined;
      loading = false;
      searched = next;
      if (!result) {
        failed = {};
        return;
      }
      remote = result.messages.map(toHit);
      more = result.more;
    });
  }
  /** "Tentar de novo": the page that failed, the first or the next one. */
  function retry() {
    if (failed?.before) showMore();
    else first({ text: filter.text.trim(), person: filter.person }, roomId, me);
  }
  function showMore() {
    if (paging || !remote.length) return;
    const next = { text: filter.text.trim(), person: filter.person };
    const before = Math.min(...remote.map((hit) => hit.id));
    paging = true;
    failed = null;
    ask(next, before, (result) => {
      paging = false;
      if (!result) {
        failed = { before };
        return;
      }
      remote = [...remote, ...result.messages.map(toHit)];
      more = result.more;
    });
  }
  onDestroy(() => {
    clearTimeout(timer);
    abort?.abort();
  });
  /** The query's words marked in a line of the message. */
  function parts(value: string, q: string) {
    const words = q
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 1);
    if (!words.length) return [{ text: value, hit: false }];
    const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return value
      .split(new RegExp(`(${escaped.join("|")})`, "ig"))
      .filter(Boolean)
      .map((piece) => ({
        text: piece,
        hit: words.some((w) => w.toLowerCase() === piece.toLowerCase()),
      }));
  }
  /** What a row shows: the text, or the names of the files of a message without text. */
  const line = (hit: Hit) =>
    hit.text || (hit.files ?? []).map((file) => file.name).join(", ");
  /** A group's name, when the list has threads and messages. */
  const GROUP =
    "px-2.5 pt-2 pb-0.5 text-xs font-semibold text-muted-foreground";
</script>

{#snippet marked(
  text: string,
)}{#each parts(text, filter.text) as piece, at (at)}{#if piece.hit}<mark
        class="rounded-sm bg-brand/30 px-px text-inherit">{piece.text}</mark
      >{:else}{piece.text}{/if}{/each}{/snippet}

<section
  data-room-search
  aria-label={vb.t("Buscar nesta sala")}
  class="flex min-h-0 flex-1 flex-col font-sans text-sm text-foreground"
>
  <!-- Desktop: the field is in the top bar; here only how many it found (like Discord's "N Results"). -->
  {#if active}<p
      role="status"
      class="m-0 flex shrink-0 items-center gap-2 px-4 pt-3 pb-1 text-xs font-semibold text-muted-foreground"
    >
      {more
        ? vb.t("{n}+ resultados", { n: found })
        : vb.t(found === 1 ? "1 resultado" : "{n} resultados", {
            n: found,
          })}{#if loading}<Spinner size="xs" />{/if}
    </p>{:else if phone}<p
      class="m-0 px-4 py-10 text-center text-sm text-muted-foreground"
    >
      {vb.t(
        threads.length
          ? "Busque por threads e mensagens, ou escolha uma pessoa."
          : "Busque por palavras ou escolha uma pessoa.",
      )}
    </p>{/if}
  <ol
    class="m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-2"
  >
    {#if titles.length}<li class={GROUP}>{vb.t("Threads")}</li>
      {#each titles as thread (thread.id)}<li>
          <button
            type="button"
            data-search-thread={thread.id}
            class="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            onclick={() => onopen?.(thread.id)}
            ><span class="min-w-0 flex-1 truncate font-medium"
              >{@render marked(thread.title)}</span
            ><span class="shrink-0 text-xs text-muted-foreground"
              >{thread.at ? vb.ago(thread.at) : ""}</span
            ></button
          >
        </li>{/each}
      {#if hits.length}<li class={GROUP}>{vb.t("Mensagens")}</li>{/if}{/if}
    {#each hits as hit (hit.id)}<li>
        <button
          type="button"
          data-search-hit={hit.id}
          class="flex w-full cursor-pointer gap-3 rounded-lg border-0 bg-transparent p-2.5 text-left font-sans text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onclick={() => onjump(hit.id, hit.thread)}
          ><!-- Who wrote it, drawn as in the chat: the chat icon, an agent's tile with its person in the corner, or the person. -->
          {#if hit.author === "ai"}<Avatar
              subject={{ kind: "chat" }}
              size="sm"
              class="text-sm"
            />{:else if isBot(hit)}<Avatar
              subject={{ kind: "bot", picture: botAvatarUrl(roomId, hit) }}
              size="base"
              class="size-8 rounded-lg"
            />{:else if hit.kind === "agent"}<span
              class="relative size-8 shrink-0"
              ><Avatar
                subject={{
                  kind: "agent",
                  via: agentVia(hit),
                  picture: agentPicture(hit),
                }}
                size="sm"
                tint
                class="text-base"
              /><Avatar
                subject={{
                  kind: "person",
                  email: hit.author,
                  version: vb.avatarVersion(hit.author),
                }}
                size="2xs"
                class="absolute -right-1 -bottom-1 size-4 ring-2 ring-background"
              /></span
            >{:else}<Avatar
              subject={{
                kind: "person",
                email: hit.author,
                version: vb.avatarVersion(hit.author),
              }}
              size="sm"
            />{/if}<span class="flex min-w-0 flex-1 flex-col gap-0.5"
            ><span class="flex min-w-0 items-center gap-2 text-xs"
              ><b
                class={[
                  "truncate text-sm font-semibold",
                  hit.kind === "agent" &&
                    !isBot(hit) &&
                    AGENT_NAMES[agentProvider(agentVia(hit))],
                ]}
                >{hit.author === "ai"
                  ? "chat"
                  : isBot(hit)
                    ? hit.agent_name || vb.t("Webhook")
                    : hit.kind === "agent"
                      ? vb.t("{via} de {who}", {
                          via: hit.agent_name || hit.via || "agent",
                          who: vb.name(hit.author),
                        })
                      : vb.name(hit.author)}</b
              >{#if isBot(hit)}<BotTag
                  label={vb.t("Mensagem enviada por um bot")}
                />{:else if hit.kind === "agent"}<Badge size="sm">agent</Badge
                >{/if}<span class="shrink-0 text-muted-foreground"
                >{vb.ago(hit.ts)}</span
              >{#if hit.thread !== "main" && epicTitle(hit.thread)}<span
                  class="min-w-0 truncate text-muted-foreground"
                  >› {epicTitle(hit.thread)}</span
                >{/if}</span
            ><span class="line-clamp-3 break-words leading-5"
              >{@render marked(line(hit))}</span
            ></span
          ></button
        >
      </li>{/each}
    {#if phone && failed}<li
        data-search-error
        class="flex flex-col items-center gap-2 px-4 py-4 text-center"
      >
        <span role="status" class="text-muted-foreground"
          >{vb.t("Não deu para buscar.")}</span
        ><Button variant="outline" class="h-11" onclick={retry}
          >{vb.t("Tentar de novo")}</Button
        >
      </li>{:else if more && !loading}<li class="flex justify-center p-2">
        <Button
          variant="ghost"
          size="sm"
          data-search-more
          disabled={paging}
          aria-busy={paging || undefined}
          onclick={showMore}
          >{#if paging}<Spinner size="xs" />{/if}{vb.t("Mostrar mais")}</Button
        >
      </li>{/if}
    {#if active && !loading && !found && !(phone && failed)}<li
        class="px-4 py-10 text-center text-muted-foreground"
      >
        <span class="line-clamp-2 break-words"
          >{searchActive({ text: searched.text, person: "" })
            ? vb.t("Nada encontrado para “{q}”", { q: searched.text })
            : vb.t("Nada encontrado nesta sala")}</span
        >
      </li>{/if}
  </ol>
</section>
