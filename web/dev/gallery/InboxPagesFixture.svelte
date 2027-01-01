<script lang="ts">
  import { onDestroy } from "svelte";
  import { writable } from "svelte/store";
  import { createEvent } from "../../lib/event";
  import InboxNavList from "../../features/application/ThreadInbox.svelte";
  import InboxList from "../../features/room-sidebar/InboxList.svelte";
  import {
    createApplicationInbox,
    INBOX_PAGE,
    inboxFoot,
  } from "../../features/application/inbox";
  import type { ThreadInboxRow } from "../../features/application/threadInbox";
  import { createApplicationCopy } from "../../features/application/copy";
  import type { ListFilter } from "../../features/list-pills/model";
  import type { InboxThread } from "../../../shared/schemas";
  import {
    cursorAfter,
    decodeCursor,
    encodeCursor,
  } from "../../../shared/inboxCursor";
  import type { Epic, Message, Room } from "../../../shared/room";
  // The Inbox's pages under a pill: the real owner (createApplicationInbox) and the real lists over a slow, fake
  // server. `dev/gallery.html?probe=inbox-pages&unread=25`: 35 threads, unread at those places (`unread=all`: each one).
  // `total=`, `delay=` ms, `fail=2`: the second read fails once, `fail=pages`: each next page fails, `filter=all|unread`, `list=room`: a room's Pra você.
  // `pins=N` (with `list=room`): N pinned items (0: none), drawn as the room's `pinned` snippet (a stand-in for PinnedItems,
  // with its add row: a press marks the list `data-pin-added`).
  // The button "Novidade" (`data-inbox-pages-wait`): something waits on you in thread 5, so the list reads again.
  // The room layout browser suite uses it.
  const params = new URL(location.href).searchParams;
  const number = (key: string, or: number) => Number(params.get(key) ?? or);
  const total = number("total", 35);
  const delay = number("delay", 60);
  const fail = number("fail", 0);
  const failPages = params.get("fail") === "pages";
  const inRoom = params.get("list") === "room";
  const filter = (params.get("filter") ?? "unread") as ListFilter;
  const unread = params.get("unread") ?? "";
  const pins = Array.from(
    { length: number("pins", 0) },
    (_, at) => `Fixado ${at + 1}`,
  );
  let pinAdded = $state(false);
  const unreadAt = new Set(unread.split(",").filter(Boolean).map(Number));
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy("pt");
  const ME = "ana@example.test";
  const now = Date.now();
  const isUnread = (at: number) => unread === "all" || unreadAt.has(at);
  const threads = Array.from({ length: total }, (_, at): InboxThread => ({
    book_id: "fixture",
    room: "Site",
    thread: `t${at}`,
    title: `Thread ${at + 1}`,
    why: ["wrote"],
    creator: ME,
    creator_agent: null,
    last: {
      id: at + 1,
      author: ME,
      author_name: "Ana",
      kind: null,
      name: null,
      via: null,
      text: `Mensagem ${at + 1}`,
    },
    ts: now - (at + 1) * 60_000,
    done: false,
    status: "doing",
    tasks: { done: 0, total: 0 },
  }));
  let reads = $state(0);
  let flying = $state(0);
  const read = async (
    _signal?: AbortSignal,
    page?: { limit: number; cursor?: string | null },
  ) => {
    const mine = ++reads;
    flying++;
    await new Promise((done) => setTimeout(done, delay));
    flying--;
    if (mine === fail || (failPages && page?.cursor))
      throw Error("Controlled page failure");
    const place = (row: InboxThread) => ({
      ts: row.ts,
      book: row.book_id,
      thread: row.thread,
    });
    const after = decodeCursor(page?.cursor);
    const rest = [...threads]
      .sort((a, b) => b.ts - a.ts)
      .filter((row) => !after || cursorAfter(place(row), after));
    const limit = page?.limit ?? INBOX_PAGE;
    const rows = rest.slice(0, limit);
    return {
      threads: rows,
      next: rest.length > limit ? encodeCursor(place(rows.at(-1)!)) : null,
    };
  };
  const me = { email: ME, waits: [] as unknown[] };
  const person = { me, identityRevision: 1 };
  const answered = createEvent<unknown>(),
    never = createEvent<never>();
  function wait() {
    const ts = Date.now();
    threads[4] = { ...threads[4]!, ts };
    answered.tell({
      ...me,
      waits: [{ book_id: "fixture", thread: "t4", ref: "u", ts }],
    });
  }
  const owner = createApplicationInbox({
    active: () => true,
    state: writable({ route: { kind: "home" }, navigationGeneration: 1 }),
    stateModule: { setThreads() {} },
    personal: {
      state: { current: person, peek: () => person },
      server: { current: me, peek: () => me },
      answered,
      identified: never,
      followed: never,
      peek: () => me,
      invalidate() {},
      api: { inboxThreads: read },
    },
    actions: { sessionLost() {} },
    rootRoom: { state: writable(null) },
    roomScope: () => null,
    ownsRoom: () => true,
  } as unknown as Parameters<typeof createApplicationInbox>[0]);
  const view = owner.state;
  owner.open();
  onDestroy(() => owner.dispose());
  const rows = $derived(
    $view.threads.map((item): ThreadInboxRow => {
      const red = isUnread(Number(item.thread.slice(1)));
      return {
        key: `fixture/${item.thread}`,
        item,
        status: "doing",
        done: false,
        known: true,
        strong: red,
        badge: { waits: [], count: red ? 1 : 0, level: "mentions" },
        ask: null,
      };
    }),
  );
  const ago = (ts: number) => `${Math.round((now - ts) / 60_000)} min`;
  const foot = $derived(inboxFoot(owner, $view));
  const room = {
    book: { title: "Projeto" },
    pins: pins.map((id) => ({ id })),
    id: "fixture",
    title: "Site",
    me: ME,
    at: 1,
    typing: {},
    unread: [],
    epics: threads.map(
      (one) =>
        ({
          id: one.thread,
          title: one.title,
          owner: "bruno@example.test",
          done: false,
          last: one.ts,
          tasks: [],
        }) as unknown as Epic,
    ),
    messages: threads.map(
      (one, at) =>
        ({
          id: at + 1,
          thread: one.thread,
          author: "bruno@example.test",
          text: `Mensagem ${at + 1}`,
          ts: one.ts,
        }) as Message,
    ),
  } as unknown as Room;
  const vb = {
    t,
    ago,
    name: (email: string) => email,
    avatarVersion: () => null,
    epicBusy: () => null,
    waitsIn: () => [],
    needsYouIn: () => 0,
    boldIn: () => false,
    notificationLevel: () => "mentions" as const,
  };
</script>

<main
  data-inbox-pages-probe
  data-reads={reads}
  data-flying={flying}
  class="flex h-dvh flex-col bg-sidebar font-sans text-sidebar-foreground max-md:bg-background"
>
  <button type="button" data-inbox-pages-wait class="sr-only" onclick={wait}
    >Novidade</button
  >
  <div
    class="min-h-0 w-full flex-1 overflow-y-auto md:w-72"
    data-pin-added={pinAdded || undefined}
  >
    {#snippet pinned()}<ul data-pins class="m-0 list-none p-0">
        {#each pins as label (label)}<li
            data-pin-id={label}
            class="px-3 py-2.5"
          >
            {label}
          </li>{/each}
      </ul>
      <button type="button" data-pin-add onclick={() => (pinAdded = true)}
        >Fixar um link</button
      >{/snippet}
    {#if inRoom}<InboxList
        {room}
        pinned={params.has("pins") ? pinned : undefined}
        thread=""
        {vb}
        lang="pt"
        onopen={() => {}}
        scopedForYou={{
          ids: new Set($view.threads.map((row) => row.thread)),
          complete: false,
          previewLimit: INBOX_PAGE,
          loading: !$view.loaded,
          paging: $view.more,
          more: $view.phase === "ready" && $view.next ? foot.onmore : undefined,
          retry: foot.failed ? foot.onretry : undefined,
        }}
      />{:else}<InboxNavList
        {rows}
        me={ME}
        {filter}
        loading={!$view.loaded && !$view.error}
        holding={$view.phase === "loading"}
        {t}
        {ago}
        name={(email) => email}
        avatarVersion={() => null}
        onopen={() => {}}
        roomIcon={() => null}
        lang="pt"
        {...foot}
        empty="Nada novo agora."
      />{/if}
  </div>
</main>
