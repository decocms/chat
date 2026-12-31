<script lang="ts">
  import ListTopBar from "../list-pills/ListTopBar.svelte";
  import HomeSearch from "../home/HomeSearch.svelte";
  import ListPills from "../list-pills/ListPills.svelte";
  import { ROOM_PILLS, ROOM_TOP_BAR, roomPillRow } from "./listHead";
  import {
    arrangeList,
    listCounts,
    roomFilter,
    ROOM_PILL_IDS,
    type ListRowFacts,
    type RoomPill,
  } from "../list-pills/model";
  import { pillMemory } from "../list-pills/memory";
  import Avatar from "../../lib/components/Avatar.svelte";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import InboxSearchResults from "./InboxSearchResults.svelte";
  // The room's threads as an inbox: chips, then one row per thread (inbox.ts).
  import type { Room } from "../../../shared/room";
  import { agentVia } from "../../lib/components/agent";
  import { cn } from "../../lib/studio/utils";
  import type { SidebarBridge } from "../../app/sidebar";
  import { isBot } from "../chat/model";
  import ThreadRow from "./ThreadRow.svelte";
  import { rowShortcut, type ThreadRowAbout } from "./threadRow";
  import { dismissSeenId, inboxAsk } from "./threadAsk";
  import { digitTarget } from "./rowKeys";
  import { macKeys } from "../app-navigation/shortcut";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  import InboxSkeleton from "./InboxSkeleton.svelte";
  import { tick, untrack, type Snippet } from "svelte";
  import { windowStyle } from "./windowStyle";
  import { createFlipList } from "../../lib/components/flipList";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { FOOT_AT_REST, nearEnd } from "./nearEnd";
  import type { RoomSearchResult } from "../../../shared/schemas";
  import {
    NO_SEARCH,
    searchActive,
    type SearchFilter,
  } from "../chat/roomSearch";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { MediaQuery, SvelteMap } from "svelte/reactivity";
  import {
    DIGIT_ROWS,
    INBOX_ROW_HEIGHT,
    inboxCache,
    inboxReveal,
    inboxWindow,
    inboxDiff,
    inboxLoading,
    openThreads,
    type InboxFace,
    keepForYou,
    nextTask,
    withLeaving,
    heldPlace,
    heldRow,
    type HeldRow,
    type InboxRow as InboxRowData,
    inboxRows,
    inboxView,
    scopedForYou as inScope,
    scopedForYouPreview,
    type ScopedForYou,
  } from "./inbox";
  let {
    room,
    scopedForYou,
    thread,
    vb,
    lang,
    drafts,
    sending,
    onopen,
    search,
    onjump,
    pinned,
    beforeRows,
    onmenu,
    menuThread,
    action,
    roomIcon,
    most,
  }: {
    /** Draw at most this many rows: a picture of the list's first screen (room-shell/ThreadsPreview). */
    most?: number;
    /** The bar's + (Sidebar: Nova thread in this room), after the search; on a phone (`true`), the home's floating +. */
    action?: Snippet<[boolean?]>;
    /** The room's icon URL: the rows' 50/50 icon (ThreadRow `tile`). */
    roomIcon?: string;
    room: Room;
    scopedForYou?: ScopedForYou;
    thread: string;
    vb: SidebarBridge;
    lang: "pt" | "en";
    /** The threads with an unsent draft on this device, each with its line (composer/drafts.ts `unsent`). */
    drafts?: ReadonlyMap<string, string>;
    /** When you last sent in each thread, before the room's copy (composer/drafts.ts `sending`): its row goes up at once. */
    sending?: ReadonlyMap<string, number>;
    onopen: (id: string) => void;
    /** The room's message search, the one the top bar used (GET /api/books/:id/search): the inline results' history. */
    search?: (
      filter: SearchFilter & { before?: number },
      signal: AbortSignal,
    ) => Promise<RoomSearchResult>;
    /** Open a message hit in its thread. */
    onjump?: (id: number, thread: string) => void;
    /** The room's pinned items (PinnedItems): the "Fixados" block at the top of the list, under every pill. */
    pinned?: Snippet;
    /** A live call, between the sidebar header and thread rows. */
    beforeRows?: Snippet;
    /** A thread row's menu (ThreadMenu, drawn by the sidebar): the opener of one thread's row. */
    onmenu?: (id: string, seenId: number, at: number) => OpenRoomMenu;
    /** The thread whose menu is open. */
    menuThread?: string;
  } = $props();
  // The threads seen as for you in this room (keepForYou): a row never flickers out when a select reloads messages.
  let keptRoom = "";
  let kept = new Set<string>();
  // The rows of this room only (inboxCache): a room update rebuilds the threads it touched, not all of them. A room
  // switch drops it, so no other room's rows stay in memory.
  let cache = inboxCache();
  const allRows = $derived.by(() => {
    if (keptRoom !== room.id) {
      keptRoom = room.id;
      kept = new Set();
      cache = inboxCache();
    }
    return keepForYou(
      inboxRows(
        room,
        (id) => vb.waitsIn(id).length > 0,
        sending,
        cache,
        vb.readPoint?.(),
      ),
      kept,
    );
  });
  // Sort once. The server page and the bounded preview share the room's display order.
  const all = $derived(inboxView(allRows, "all"));
  // Pra você's next page (Gimenes, df22340d msg 3381: no click, the list's foot asks for it): first more of the
  // room's threads from its local copy (the bounded preview grows by a page), then the server's next page.
  let localPages = $state(0);
  let pagedRoom = "";
  $effect(() => {
    const id = room.id;
    untrack(() => {
      if (pagedRoom !== id) localPages = 0;
      pagedRoom = id;
    });
  });
  const preview = $derived(
    scopedForYou
      ? scopedForYouPreview(all.rows, {
          ...scopedForYou,
          previewLimit: scopedForYou.previewLimit * (1 + localPages),
        })
      : new Set<string>(),
  );
  // The local copy has more threads for you than the preview draws.
  const localMore = $derived(
    !!scopedForYou &&
      !scopedForYou.complete &&
      all.rows.filter(
        (row) => row.forYou && !row.need && !row.done && !row.dismissed,
      ).length > preview.size,
  );
  const whole = $derived.by(() => {
    const scope = scopedForYou;
    if (!scope) return all;
    let you = 0;
    const rows = all.rows.map((row) => {
      const forYou = inScope(row, scope, preview);
      if (forYou) you++;
      return forYou === row.forYou ? row : { ...row, forYou };
    });
    return { rows, counts: { ...all.counts, you } };
  });
  let missingPreview = "";
  $effect(() => {
    const scope = scopedForYou;
    if (scope && !scope.replicaChanged) return;
    const missing = scope
      ? [...preview]
          .filter((id) => !scope.ids.has(id) && !scope.dismissed?.has(id))
          .sort()
          .join(",")
      : "";
    if (missing && missing !== missingPreview)
      untrack(() => scope?.replicaChanged?.());
    missingPreview = missing;
  });
  const scopeLoading = $derived(!!scopedForYou?.loading && !whole.counts.you);
  // The pills (version B; Gimenes, deco.chat df22340d msgs 4726, 4745): Pra você and Todas (the room's chips, inboxChips)
  // and Não lidas (the room's threads with something new for you, list-pills/model.ts). A room opens on "Pra você" (Pamela, deco.chat b1e9be13fb69 thread c0078524, m6025), also when it has
  // nothing for you: its empty state points to Todas. Once you click a pill in a room, that room opens on it, after a
  // reload too (Gimenes, 2026-12-22; list-pills/memory.ts).
  let picks = $state(0);
  function pick(key: RoomPill) {
    pillMemory.saveRoom(room.id, key);
    picks++;
  }
  const phone = new MediaQuery(MOBILE_QUERY, false);
  const active = $derived.by<RoomPill>(() => {
    void picks;
    return pillMemory.room(room.id, ROOM_PILL_IDS);
  });
  // The room's pinned items on top of the list, under every pill, on a computer and a phone (Gui, deco.chat b1e9be13fb69
  // thread 88ee3af0, m12181: B as Pamela made it, m12117): a "Fixados N" block on the list's own background, that its
  // header opens and closes, with a thin line before the threads while it is open. It starts open, or closed in a room
  // with no pins (Gui, same thread: "se o pinned esta vazio ele pode vir fechado default"); this browser keeps the
  // choice you made per room (localStorage, like the rail's folders), and that wins.
  const PINS_OPEN = "vb:room-pins-open";
  const pinsChoice = new SvelteMap<string, boolean>(
    (() => {
      try {
        const saved: unknown = JSON.parse(
          localStorage.getItem(PINS_OPEN) ?? "{}",
        );
        return saved && typeof saved === "object"
          ? Object.entries(saved).map(([id, v]) => [id, v === true] as const)
          : [];
      } catch {
        return [];
      }
    })(),
  );
  const pinsOpen = $derived(
    pinsChoice.get(room.id) ?? Boolean(room.pins?.length),
  );
  function setPins(open: boolean) {
    pinsChoice.delete(room.id);
    pinsChoice.set(room.id, open);
    try {
      // ponytail: the newest 300 rooms with a choice; a dropped room goes back to the default (open with pins).
      localStorage.setItem(
        PINS_OPEN,
        JSON.stringify(Object.fromEntries([...pinsChoice].slice(-300))),
      );
    } catch {
      /* Disabled storage: the block stays as it is for this page. */
    }
  }
  // Closed, the header keeps a + so "Fixar um link" is one click away (in an empty room it starts closed): it opens the
  // block and presses its add row, which owns the dialog.
  async function addPin() {
    setPins(true);
    await tick();
    scroller?.querySelector<HTMLButtonElement>("[data-pin-add]")?.click();
  }
  // "Pra você" with nothing in it: the room's open threads, and who posted in them last (openThreads).
  const open = $derived(
    active === "you" && !whole.counts.you
      ? openThreads(whole.rows, room.messages, isBot)
      : null,
  );
  // A pill filters the rows' data, and the list draws only the part on screen (inboxWindow): a switch makes about 30
  // rows, whatever the room's size (Gimenes: the chips felt slow; a room with 600 threads crashed the tab).
  const facts = (row: InboxRowData): ListRowFacts => ({
    at: row.at,
    unread: vb.boldIn(row.epic.id),
    waitsOnYou: !!askOf(row),
    open: !row.done,
  });
  const counts = $derived(listCounts(whole.rows, facts));
  // Newest first (msg 4594), through the pill. The open thread stays where it was drawn when it opened (heldPlace),
  // read or not, in the pill or not, until another one opens (Gui, thread 000df478). `drawn` is the list as last drawn
  // (the effect below).
  let held: HeldRow = null;
  const view = $derived.by(() => {
    const rows = arrangeList(
      whole.rows.filter((row) => active !== "you" || row.forYou),
      roomFilter(active),
      facts,
      (row) => row.epic.id === thread,
    );
    held = heldPlace(
      held,
      thread,
      drawn?.room === room.id && drawn.filter === active ? drawn.rows : [],
    );
    return {
      rows: heldRow(rows, whole.rows, held),
    };
  });

  // The search, always open in the bar (ListTopBar; "/" focuses it): words in it put the thread and message hits in
  // the list's place.
  let searchValue = $state(NO_SEARCH);
  const searching = $derived(searchActive(searchValue));
  // ⌘1 to ⌘8 (rowKeys.ts) open the first rows of the list as it is drawn now: the open chip's rows, in their order.
  // Not in the search results (another list).
  const digits = $derived(
    view.rows.slice(0, DIGIT_ROWS).map((row) => row.epic.id),
  );
  function onwindowkey(event: KeyboardEvent) {
    if (searching || loading) return;
    const id = digitTarget(event, digits);
    if (id) onopen(id);
  }
  const loading = $derived(inboxLoading(room));
  function nextPage() {
    if (scopedForYou?.paging) return;
    if (localMore) localPages++;
    else scopedForYou?.more?.();
  }
  /** What waits on you in the thread, as the Inbox says it. A done or dismissed thread asks nothing. */
  const askOf = (row: InboxRowData) =>
    row.need && !row.done && !row.dismissed
      ? inboxAsk(vb.waitsIn(row.epic.id))
      : null;
  /** What the row's tooltip says from what the room already has: the next task, who owns the thread and which agent
   *  works on it, why it is for you, and its age. */
  function about(row: InboxRowData): ThreadRowAbout {
    return {
      status: row.status,
      next: nextTask(row.epic)?.title,
      owner: row.epic.owner ? vb.name(row.epic.owner) : null,
      busy: vb.epicBusy(row.epic),
      why: row.forYou ? row.why : null,
      opened: row.epic.created ? vb.ago(row.epic.created) : null,
    };
  }
  // Rows coming in and going out of the filter move as the agents list's rows (AgentRows.svelte): in with
  // animate-row-arrive, out with the grid rows to 0 and a fade (200 ms). A row that moves (a new message took it to
  // the top) slides to its new place, as in the DM list and the Inbox (flipList.ts). A new filter, another room or the
  // first draw does not animate; prefers-reduced-motion turns all of it off.
  const LEAVE_MS = 200;
  const reduced = () =>
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  let leaving = $state(new Map<string, { row: InboxRowData; index: number }>());
  let fresh = $state(new Set<string>());
  let drawn: {
    room: string;
    filter: RoomPill;
    rows: InboxRowData[];
  } | null = null;
  $effect(() => {
    const rows = view.rows,
      key = active,
      id = room.id;
    if (loading) return;
    untrack(() => {
      const before = drawn;
      drawn = { room: id, filter: key, rows };
      if (!before || before.filter !== key || before.room !== id) {
        leaving = new Map();
        fresh = new Set();
        return;
      }
      const { entered, left } = inboxDiff(
        before.rows.map((row) => row.epic.id),
        rows.map((row) => row.epic.id),
      );
      if (entered.length) fresh = new Set(entered);
      if (!left.length || reduced()) return;
      const next = new Map(leaving);
      for (const id of left) {
        // Its place in the chip's list as it was drawn.
        const index = before.rows.findIndex((row) => row.epic.id === id);
        if (index < 0) continue;
        next.set(id, { row: before.rows[index]!, index });
        setTimeout(() => {
          const after = new Map(leaving);
          after.delete(id);
          leaving = after;
        }, LEAVE_MS);
      }
      leaving = next;
    });
  });
  const shown = $derived(withLeaving(view.rows, leaving));
  const flip = createFlipList(() =>
    list
      ? list.querySelectorAll<HTMLElement>(":scope > [data-inbox-wrap]")
      : [],
  );
  let flipScope = "";

  // The window: only the rows on screen, and INBOX_OVERSCAN more on each side, are drawn; the others are the list's
  // padding (windowStyle). Every thread row has one height (InboxRow's lines are fixed), measured on a drawn row.
  let scroller = $state<HTMLElement | null>(null),
    list = $state<HTMLElement | null>(null);
  let rowHeight = $state(INBOX_ROW_HEIGHT),
    offset = $state(0),
    viewport = $state(0);
  // The focused row stays drawn when it scrolls a little out of the window (its focus is not lost).
  let focusId = $state<string | null>(null);
  function measure() {
    if (!scroller || !list) return;
    const box = scroller.getBoundingClientRect(),
      top = Math.max(box.top, 0),
      bottom = Math.min(box.bottom, window.innerHeight);
    // The button, not its wrapper: a wrapper that comes in or goes out animates its height.
    const row = list.querySelector(
      ":scope > [data-inbox-wrap]:not([data-leaving]) [data-inbox-row]",
    );
    const height = row?.getBoundingClientRect().height ?? 0;
    if (height > 0 && Math.abs(height - rowHeight) > 0.01) rowHeight = height;
    // The visible part of the list, also when a parent scrolls instead (a DM's threads).
    offset = top - list.getBoundingClientRect().top;
    viewport = bottom - top;
  }
  let frame = 0;
  function schedule() {
    if (frame || typeof requestAnimationFrame !== "function") return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }
  $effect(() => {
    const node = scroller;
    if (!node) return;
    // Its own scroll or a parent's; another part of the page that scrolls (the chat) does not move the list.
    const onscroll = (event: Event) => {
      const target = event.target;
      if (
        target === document ||
        (target instanceof Node && target.contains(node))
      )
        schedule();
    };
    window.addEventListener("scroll", onscroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", schedule);
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(schedule)
        : null;
    observer?.observe(node);
    return () => {
      window.removeEventListener("scroll", onscroll, { capture: true });
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
  });
  // Measure again when the rows change (the first draw, a chip, the search closed).
  $effect(() => {
    void shown.length;
    void list;
    schedule();
  });
  const range = $derived(
    inboxWindow({
      count: shown.length,
      rowHeight,
      offset,
      viewport,
      keep: [focusId, menuThread]
        .filter((id): id is string => !!id)
        .map((id) => shown.findIndex((row) => row.epic.id === id)),
    }),
  );
  const drawnRows = $derived(
    shown.slice(range.first, Math.min(range.last, most ?? range.last)),
  );
  // The rows' order, per room and chip: a reorder in the same list slides, a new list does not.
  const order = $derived(drawnRows.map((row) => row.epic.id).join());
  $effect.pre(() => {
    void order;
    const scope = `${room.id}/${active}`;
    untrack(() => {
      if (scope === flipScope) flip.measure();
      else flip.forget();
      flipScope = scope;
    });
  });
  $effect(() => {
    void order;
    untrack(flip.play);
  });
  // The open thread scrolls into view when it changes, when the list first shows (also the phone's drawer that
  // opens) and when the search closes: never when its row moves because of a new message. A thread that is not in
  // the chip does nothing.
  const onScreen = $derived(viewport > 0);
  let revealed = "";
  $effect(() => {
    const id = thread;
    if (loading || searching || !onScreen) {
      revealed = "";
      return;
    }
    if (revealed === id) return;
    revealed = id;
    untrack(() =>
      tick().then(() => {
        measure();
        if (!scroller || !list) return;
        // The scroller's own box, not the part on screen: a drawer that still slides in shows only a part of it.
        const by = inboxReveal({
          index: shown.findIndex((row) => row.epic.id === id),
          rowHeight,
          offset:
            scroller.getBoundingClientRect().top -
            list.getBoundingClientRect().top,
          viewport: scroller.clientHeight,
        });
        if (by) scroller.scrollTop += by;
      }),
    );
  });
  // Pra você and Todas, then Não lidas, each with its tooltip (listHead.ts, shared with RoomSkeleton).
  const pillRow = $derived(roomPillRow(ROOM_PILL_IDS, vb.t, counts.unread));
</script>

<svelte:window onkeydown={onwindowkey} />
{#snippet openFace(face: InboxFace)}{#if face.kind === "person"}<Avatar
      subject={{
        kind: "person",
        email: face.author,
        version: vb.avatarVersion(face.author),
      }}
      size="xs"
      class="size-[18px] ring-2 ring-sidebar-accent"
    />{:else if face.kind === "bot"}<Avatar
      subject={{ kind: "bot" }}
      size="xs"
      class="size-[18px] ring-2 ring-sidebar-accent"
    />{:else}<Avatar
      subject={face.kind === "vibe"
        ? { kind: "agent", mark: "✦" }
        : { kind: "agent", via: face.message ? agentVia(face.message) : null }}
      size="xs"
      tint
      class="size-[18px] ring-2 ring-sidebar-accent"
    />{/if}{/snippet}
<div data-sidebar-inbox class="-mx-2 flex min-h-0 min-w-0 flex-1 flex-col">
  <!-- The top bar and the pills (version B, msg 4745). A phone draws the phone home's search field and floating +
       (Gimenes, df22340d msg 5184): the same components, the field filtering this room's threads. -->
  {#if phone.current}<div data-room-phone-search class="px-1 pt-2 pb-1">
      <HomeSearch
        room={{
          value: searchValue.text,
          onedit: (text) => (searchValue = { ...searchValue, text }),
          label: vb.t("Buscar na sala"),
          placeholder: vb.t("Buscar na sala"),
          clear: vb.t("Limpar busca"),
        }}
      />
    </div>
    {@render action?.(true)}{:else}<ListTopBar
      bind:value={searchValue}
      label={vb.t("Buscar na sala")}
      members={room.members}
      me={room.me}
      {vb}
      {action}
      class={ROOM_TOP_BAR}
    />{/if}
  {#if !searching}<ListPills
      pills={pillRow}
      {active}
      onpick={pick}
      label={vb.t("Threads da sala")}
      still={most !== undefined}
      class={ROOM_PILLS}
    />{/if}
  {@render beforeRows?.()}
  <!-- The one part that scrolls (desktop and phone): the bar and the pills above stay in place. Its own scroller (#869). -->
  <div
    data-inbox-scroll
    bind:this={scroller}
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-2 max-md:pb-24 [overflow-anchor:none] [--sidebar-sticky-top:0px]"
  >
    {#if pinned && !searching}<div
        data-inbox-pinned
        data-open={pinsOpen || undefined}
        class="flex shrink-0 flex-col"
      >
        <div class="flex shrink-0 items-center pr-1.5">
          <button
            type="button"
            data-inbox-pinned-toggle
            aria-expanded={pinsOpen}
            class="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-3 text-left font-sans text-[13px] leading-5 text-muted-foreground outline-none transition-colors hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            onclick={() => setPins(!pinsOpen)}
            ><Icon
              icon={pinsOpen ? "chevron-down" : "chevron-right"}
              size={14}
            /><span>{vb.t("Fixados")}</span>{#if room.pins?.length}<span
                class="tabular-nums">{room.pins.length}</span
              >{/if}</button
          >
          {#if !pinsOpen}<button
              type="button"
              data-inbox-pinned-add
              aria-label={vb.t("Fixar um link")}
              title={vb.t("Fixar um link")}
              class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              onclick={addPin}><Icon icon="plus" size={14} /></button
            >{/if}
        </div>
        {#if pinsOpen}{@render pinned()}
          <div class="mx-3 my-1 h-px shrink-0 bg-border"></div>{/if}
      </div>{/if}
    <!-- Results ↔ list: one short fade (CSS), not a cut. -->
    {#key searching}<div
        class={cn(
          "flex min-w-0 flex-col animate-in duration-150 fade-in motion-reduce:animate-none",
          // The empty "Pra você" sits in the middle of the list's area.
          !searching && !loading && open && "flex-1",
        )}
      >
        {#if searching}<InboxSearchResults
            value={searchValue}
            {room}
            {vb}
            {thread}
            threads={allRows}
            {onopen}
            {search}
            onjump={(id, thread) =>
              onjump ? onjump(id, thread) : onopen(thread)}
          />{:else if loading || (active === "you" && scopeLoading)}<InboxSkeleton
          />{:else if active === "you" && scopedForYou?.retry && !shown.length}
          <p class="px-3 py-6 text-center text-[13px] text-muted-foreground">
            {vb.t("Não deu para carregar as threads.")}
          </p>
        {:else if open && !shown.length}<div
            data-inbox-empty="you"
            class="flex flex-1 flex-col items-center justify-center gap-2.5 px-3 py-6"
          >
            <p
              class="m-0 text-center text-[13px] leading-5 text-muted-foreground"
            >
              {vb.t("Nada esperando você")}
            </p>
            {#if open.count}{@const openLabel =
                open.count === 1
                  ? vb.t("1 thread aberta")
                  : vb.t("{n} threads abertas", { n: open.count })}<button
                type="button"
                data-inbox-open-threads
                aria-label={vb.t("Ver {label} em Todas", { label: openLabel })}
                class="inline-flex h-7 cursor-pointer items-center gap-2 rounded-full border-0 bg-sidebar-accent/70 pr-2.5 pl-1.5 font-sans text-xs leading-4 text-foreground outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                onclick={() => pick("all")}
                >{#if open.faces.length}<AvatarStack
                    size="pill"
                    items={open.faces}
                    key={(face) => face.key}
                    face={openFace}
                  />{/if}<span>{openLabel}</span></button
              >{/if}
          </div>{:else if !shown.length}<p
            data-inbox-empty
            class="px-3 py-6 text-center text-[13px] text-muted-foreground"
          >
            {!room.epics.length
              ? vb.t("Nenhuma conversa ainda")
              : vb.t("Nenhuma thread aqui.")}
          </p>{:else}<div
            bind:this={list}
            data-inbox-list
            use:windowStyle={{ before: range.before, after: range.after }}
            class="flex min-w-0 flex-col pt-(--inbox-before) pb-(--inbox-after)"
            onfocusin={(event) => {
              focusId =
                (event.target as HTMLElement)
                  .closest("[data-inbox-wrap]")
                  ?.getAttribute("data-inbox-wrap") ?? null;
            }}
            onfocusout={(event) => {
              if (!list?.contains(event.relatedTarget as Node | null))
                focusId = null;
            }}
          >
            {#each drawnRows as row (row.epic.id)}
              {@const out = leaving.has(row.epic.id)}
              {@const digit = digits.indexOf(row.epic.id) + 1}
              {@const ask = askOf(row)}
              {@const draft =
                thread === row.epic.id ? undefined : drafts?.get(row.epic.id)}
              <div
                data-inbox-wrap={row.epic.id}
                data-leaving={out || undefined}
                class={cn(
                  "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
                  out
                    ? "pointer-events-none grid-rows-[0fr] opacity-0"
                    : "grid-rows-[1fr] opacity-100",
                  fresh.has(row.epic.id) &&
                    "animate-row-arrive motion-reduce:animate-none",
                )}
              >
                <div class="min-h-0 overflow-hidden">
                  <ThreadRow
                    data-inbox-row={row.epic.id}
                    selected={thread === row.epic.id}
                    title={row.epic.title}
                    at={row.at}
                    strong={vb.boldIn(row.epic.id)}
                    done={row.done}
                    progress={row.progress}
                    creator={row.creator}
                    last={row.last && {
                      author: row.last.author,
                      text: row.last.text,
                      kind: row.last.kind,
                      agentName: row.last.agent_name,
                      via: agentVia(row.last),
                    }}
                    replies={row.unloaded}
                    about={about(row)}
                    {draft}
                    {ask}
                    {lang}
                    tile={{ title: room.book.title, icon: roomIcon ?? null }}
                    data-inbox-waiting={ask?.kind}
                    badge={row.done
                      ? null
                      : {
                          waits: row.dismissed ? [] : vb.waitsIn(row.epic.id),
                          count: row.dismissed ? 0 : vb.needsYouIn(row.epic.id),
                          level: vb.notificationLevel?.(),
                          // A thread for you has its news (u) in its number; any other is only bold, so the
                          // room's number stays the sum of its threads.
                          news: row.unread > 0,
                        }}
                    me={room.me}
                    name={vb.name}
                    avatarVersion={vb.avatarVersion}
                    ago={vb.ago}
                    t={vb.t}
                    onopen={() => onopen(row.epic.id)}
                    menu={out
                      ? undefined
                      : onmenu?.(
                          row.epic.id,
                          dismissSeenId({ ask, lastId: row.lastId }, draft),
                          row.at,
                        )}
                    menuOpen={menuThread === row.epic.id}
                    shortcut={digit ? rowShortcut(digit, macKeys, vb.t) : null}
                  />
                </div>
              </div>
            {/each}
          </div>{/if}
      </div>{/key}
    {#if !searching && active === "you" && scopedForYou?.retry}
      <Button
        variant="ghost"
        size="sm"
        class="my-2 self-center"
        onclick={scopedForYou.retry}>{vb.t("Tentar de novo")}</Button
      >
    {:else if !searching && active === "you" && !loading && !scopeLoading && (localMore || scopedForYou?.more)}
      <!-- The list's foot: in view, it loads the next page (no click, msg 3381). -->
      <div
        data-inbox-more
        role="status"
        class={scopedForYou?.paging ? undefined : FOOT_AT_REST}
        use:nearEnd={{
          ask: nextPage,
          key: `${room.id}/${scopedForYou?.paging}/${localPages}/${view.rows.length}`,
        }}
        aria-label={vb.t("Carregando…")}
      >
        <InboxSkeleton rows={1} />
      </div>
    {/if}
  </div>
</div>
