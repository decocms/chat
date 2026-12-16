<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  // The room's threads as an inbox: chips, then one row per thread (inbox.ts).
  import type { Room } from "../../../shared/room";
  import { agentVia } from "../../lib/components/agent";
  import { cn } from "../../lib/studio/utils";
  import type { SidebarBridge } from "../../app/sidebar";
  import { epicStatusLook } from "./model";
  import { isBot } from "../chat/model";
  import InboxRow from "./InboxRow.svelte";
  import type { OpenRoomMenu } from "../app-navigation/roomMenuTrigger";
  import InboxSkeleton from "./InboxSkeleton.svelte";
  import { tick, untrack, type Snippet } from "svelte";
  import { windowStyle } from "./windowStyle";
  import { createFlipList } from "../../lib/components/flipList";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomSearchResult } from "../../../shared/schemas";
  import {
    matchesQuery,
    matchesSearch,
    mergeHits,
    searchActive,
    type SearchFilter,
  } from "../chat/roomSearch";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import {
    DIGIT_ROWS,
    INBOX_ROW_HEIGHT,
    digitRow,
    inboxCache,
    inboxReveal,
    inboxWindow,
    inboxDiff,
    inboxChips,
    inboxLanding,
    inboxLoading,
    openThreads,
    type InboxFace,
    markParts,
    keepForYou,
    nextTask,
    waitKinds,
    withLeaving,
    type InboxRow as InboxRowData,
    inboxRows,
    inboxView,
    type InboxFilter,
  } from "./inbox";
  let {
    room,
    thread,
    vb,
    drafts,
    sending,
    onopen,
    search,
    onjump,
    pinned,
    onmenu,
    menuThread,
  }: {
    room: Room;
    thread: string;
    vb: SidebarBridge;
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
    /** The room's pinned items (PinnedItems), drawn at the top while the pin button is on. */
    pinned?: Snippet;
    /** A thread row's menu (ThreadMenu, drawn by the sidebar): the opener of one thread's row. */
    onmenu?: (id: string) => OpenRoomMenu;
    /** The thread whose menu is open. */
    menuThread?: string;
  } = $props();
  let filter = $state<InboxFilter>("you");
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
      inboxRows(room, (id) => vb.waitsIn(id).length > 0, sending, cache),
      kept,
    );
  });
  // Every row in one order (inboxOrder) and each chip's count.
  const whole = $derived(inboxView(allRows, "all"));
  // The three chips always show (inboxChips). A room opens on the chip you last picked, or on "Todas" when "Pra você"
  // has nothing (inboxLanding): once per room, when its threads are there. Later changes in the room (you close its
  // last thread for you) do not move you: "Pra você" then shows its empty state.
  let picked = $state<InboxFilter>("you");
  // The room whose landing chip is decided: from then on `filter` is the chip.
  let landed = $state("");
  const landing = $derived(
    inboxLoading(room) ? picked : inboxLanding(picked, whole.counts),
  );
  $effect(() => {
    const id = room.id,
      wait = inboxLoading(room),
      chip = landing;
    untrack(() => {
      if (wait || landed === id) return;
      landed = id;
      filter = chip;
    });
  });
  function pick(key: InboxFilter) {
    landed = room.id;
    filter = picked = key;
  }
  const active = $derived(landed === room.id ? filter : landing);
  // "Pra você" with nothing in it: the room's open threads, and who posted in them last (openThreads).
  const open = $derived(
    active === "you" && !whole.counts.you
      ? openThreads(whole.rows, room.messages, isBot)
      : null,
  );
  // A chip filters the rows' data, and the list draws only the part on screen (inboxWindow): a switch makes about 30
  // rows, whatever the room's size (Gimenes: the chips felt slow; a room with 600 threads crashed the tab).
  const passes = (row: InboxRowData, key: InboxFilter) =>
    key === "all" ? true : key === "done" ? row.done : row.forYou;
  const view = $derived({
    rows: whole.rows.filter((row) => passes(row, active)),
  });

  // The pinned items at the top, on or off per room (this browser).
  const pinsKey = $derived(`vb:inboxPins:${room.id}`);
  let pinsOpen = $state(false);
  $effect(() => {
    const key = pinsKey;
    untrack(() => {
      try {
        pinsOpen = localStorage.getItem(key) === "1";
      } catch {
        pinsOpen = false;
      }
    });
  });
  function togglePins() {
    pinsOpen = !pinsOpen;
    try {
      localStorage.setItem(pinsKey, pinsOpen ? "1" : "0");
    } catch {
      /* Disabled storage: the toggle lasts this page. */
    }
  }

  // Search (v7): the magnifier (or /) opens a field over the bar; results inline, threads then messages.
  let searching = $state(false),
    query = $state(""),
    field = $state<HTMLInputElement | null>(null);
  type Hit = {
    id: number;
    thread: string;
    author: string;
    ts: number;
    text: string;
    kind?: string | null;
    agent_name?: string | null;
    agent_kind?: string | null;
  };
  let remote = $state<Hit[]>([]),
    searchLoading = $state(false);
  const threadHits = $derived(
    searching && searchActive({ text: query, person: "" })
      ? allRows
          .filter((row) => matchesQuery(row.epic.title, query))
          .sort((a, b) => b.at - a.at)
      : [],
  );
  const messageHits = $derived.by(() => {
    if (!searching || !searchActive({ text: query, person: "" })) return [];
    const local = room.messages.filter((m) =>
      matchesSearch(m, { text: query, person: "" }),
    );
    return mergeHits(local, remote, false).slice(0, 30);
  });
  $effect(() => {
    const q = query.trim(),
      on = searching;
    remote = [];
    if (!on || !search || !searchActive({ text: q, person: "" })) {
      searchLoading = false;
      return;
    }
    searchLoading = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search({ text: q, person: "" }, controller.signal).then(
        (result) => {
          if (controller.signal.aborted) return;
          searchLoading = false;
          remote = result.messages.map((m) => ({
            id: m.id,
            thread: m.thread,
            author: m.author,
            ts: m.ts,
            text: m.snippet,
            kind: m.by_agent ? "agent" : null,
            agent_name: m.agent_name,
            agent_kind: m.agent_kind,
          }));
        },
        () => {
          if (!controller.signal.aborted) searchLoading = false;
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
  function openSearch() {
    searching = true;
    // Focus as the field starts to grow (no scroll jump: it is already in place, only narrow).
    tick().then(() => field?.focus({ preventScroll: true }));
  }
  function closeSearch() {
    searching = false;
    query = "";
  }
  // ⌘1 to ⌘8 (digitRow) open the first rows of the list as it is drawn now: the open chip's rows, in their order.
  // Not in the search results (another list), not on a phone, and not under a dialog.
  const mac =
    typeof navigator !== "undefined" &&
    /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  const digits = $derived(
    new Map(
      view.rows
        .slice(0, DIGIT_ROWS)
        .map((row, index) => [row.epic.id, index + 1] as const),
    ),
  );
  function digitKeys(digit: number) {
    return {
      hint: mac ? `⌘${digit}` : `Ctrl+${digit}`,
      aria: mac ? `Meta+${digit} Control+${digit}` : `Control+${digit}`,
      tip: vb.t("Atalho: {keys}", {
        keys: mac ? `⌘${digit}, ⌃${digit}` : `Ctrl+${digit}`,
      }),
    };
  }
  function openDigit(event: KeyboardEvent) {
    const index = digitRow(event, mac);
    if (index === null) return false;
    if (
      event.defaultPrevented ||
      event.repeat ||
      searching ||
      loading ||
      matchMedia(MOBILE_QUERY).matches ||
      document.querySelector(
        "dialog[open], [data-dialog-content], [data-alert-dialog-content]",
      )
    )
      return true;
    const id = [...digits.keys()][index];
    if (!id) return true;
    event.preventDefault();
    onopen(id);
    return true;
  }
  function onwindowkey(event: KeyboardEvent) {
    if (openDigit(event)) return;
    if (event.key !== "/" || searching || event.metaKey || event.ctrlKey)
      return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        "input, textarea, select, [contenteditable=true], [contenteditable='']",
      )
    )
      return;
    event.preventDefault();
    openSearch();
  }
  const threadName = (id: string) =>
    room.epics.find((epic) => epic.id === id)?.title ??
    (id === "main" ? room.book.title : id);
  const loading = $derived(inboxLoading(room));
  const REASON = {
    need: "precisa de você",
    mentioned: "você foi mencionado",
    wrote: "você escreveu",
    agent: "seu agent escreveu",
  } as const;
  const WAIT = {
    question: "uma pergunta pra você",
    review: "uma tarefa sua em revisão",
    agent: "seu agent espera você",
    thread: "sua thread aberta",
    answer: "uma resposta pra você",
  } as const;
  /** The row's tooltip, 3 to 5 short lines from what the room already has: status and progress, the next task, who
   *  owns it and which agent works on it, why it is for you (or what waits on you), its age and last activity. */
  function tipLines(row: InboxRowData) {
    const look = epicStatusLook(row.status);
    const lines = [
      row.progress.total
        ? `${look.label} · ${vb.t("{d}/{n} tarefas", { d: row.progress.done, n: row.progress.total })}`
        : look.label,
    ];
    if (row.progress.total) {
      const next = nextTask(row.epic);
      lines.push(
        next ? `${vb.t("Próxima:")} ${next.title}` : vb.t("Todas feitas"),
      );
    }
    const busy = vb.epicBusy(row.epic);
    const owner = row.epic.owner ? vb.name(row.epic.owner) : null;
    if (owner || busy)
      lines.push(
        [owner && `${vb.t("Dono:")} ${owner}`, busy]
          .filter(Boolean)
          .join(" · "),
      );
    const waits = row.need ? waitKinds(vb.waitsIn(row.epic.id)) : [];
    if (waits.length)
      lines.push(
        `${vb.t("Espera você:")} ${waits.map((k) => vb.t(WAIT[k])).join(", ")}`,
      );
    else if (row.forYou && row.why.length)
      lines.push(
        `${vb.t("Pra você:")} ${row.why.map((k) => vb.t(REASON[k])).join(", ")}`,
      );
    const opened = row.epic.created ? vb.ago(row.epic.created) : null;
    const last = row.at ? vb.ago(row.at) : null;
    if (opened || last)
      lines.push(
        [
          opened && vb.t("aberta há {ago}", { ago: opened }),
          last && vb.t("última há {ago}", { ago: last }),
        ]
          .filter(Boolean)
          .join(" · "),
      );
    return lines.slice(0, 5);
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
    filter: InboxFilter;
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
  const drawnRows = $derived(shown.slice(range.first, range.last));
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
  // Always the three, in inboxChips' order.
  const label = (key: InboxFilter) =>
    key === "you"
      ? vb.t("Pra você")
      : key === "all"
        ? vb.t("Todas")
        : vb.t("Done");
  const chips = $derived(inboxChips().map((key) => [key, label(key)] as const));
</script>

<svelte:window onkeydown={onwindowkey} />
{#snippet marked(
  text: string,
)}{#each markParts(text, query) as part, index (index)}{#if part.hit}<mark
        class="rounded-[3px] bg-warning/20 px-px text-inherit">{part.text}</mark
      >{:else}{part.text}{/if}{/each}{/snippet}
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
  <div class="relative flex h-8 shrink-0 items-center gap-1.5 px-3 pb-2">
    <div
      class={cn(
        "flex min-w-0 gap-1 overflow-x-auto transition-[opacity,translate] duration-[180ms] ease-out [scrollbar-width:none] motion-reduce:transition-none",
        searching && "pointer-events-none -translate-x-3 opacity-0",
      )}
      inert={searching}
      role="tablist"
    >
      {#each chips as [key, label] (key)}<button
          type="button"
          role="tab"
          aria-selected={active === key}
          data-inbox-chip={key}
          class={cn(
            // As tall as the magnifier and pin buttons beside them (26px): one compact row.
            "flex h-[26px] shrink-0 cursor-pointer items-center rounded-full whitespace-nowrap border border-sidebar-border px-2 text-[11px] leading-none",
            active === key
              ? "bg-foreground text-background"
              : "bg-muted text-foreground hover:bg-accent",
          )}
          onclick={() => pick(key)}>{label}</button
        >{/each}
    </div>
    <div
      class={cn(
        "ml-auto flex shrink-0 gap-0.5 transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
        searching && "pointer-events-none opacity-0",
      )}
      inert={searching}
    >
      <button
        type="button"
        data-inbox-search-open
        title={vb.t("Buscar (/)")}
        aria-label={vb.t("Buscar")}
        class="grid size-[26px] cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground max-md:hidden"
        onclick={openSearch}><Icon icon="search-md" size={15} /></button
      >{#if pinned}<button
          type="button"
          data-inbox-pins
          title={vb.t("Fixados")}
          aria-label={vb.t("Mostrar fixados")}
          aria-pressed={pinsOpen}
          class={cn(
            "grid size-[26px] cursor-pointer place-items-center rounded-lg border-0",
            pinsOpen
              ? "bg-foreground text-background"
              : "bg-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
          )}
          onclick={togglePins}><Icon icon="pin-02" size={15} /></button
        >{/if}
    </div>
    <!-- Always mounted: it grows from the magnifier's place over the bar (CSS width), the chips fade and slide out. -->
    <div
      data-inbox-search
      data-open={searching || undefined}
      inert={!searching}
      class={cn(
        "absolute top-0 right-3 z-10 flex h-[26px] min-w-0 items-center gap-1.5 overflow-hidden rounded-full border border-input bg-card pr-1 pl-2.5 transition-[width,opacity] duration-[180ms] ease-out motion-reduce:transition-none",
        searching
          ? "w-[calc(100%-1.5rem)] opacity-100"
          : "pointer-events-none w-[26px] opacity-0",
      )}
    >
      <Icon icon="search-md" size={14} class="shrink-0 text-muted-foreground" />
      <input
        bind:this={field}
        bind:value={query}
        data-inbox-search-input
        placeholder={vb.t("Buscar threads e mensagens")}
        autocomplete="off"
        class="min-w-0 flex-1 border-0 bg-transparent text-[12.5px] text-foreground outline-none"
        onkeydown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closeSearch();
          }
        }}
      />
      <button
        type="button"
        aria-label={vb.t("Fechar busca")}
        class="grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-muted-foreground hover:bg-sidebar-accent"
        onclick={closeSearch}><Icon icon="x" size={12} /></button
      >
    </div>
  </div>
  <!-- Its own scroller (#869): "Fixados" sticks at its top, 0px. The sidebar's --sidebar-sticky-top (2.75rem, for a
       sidebar that scrolls under the room's name) would hold it 44px down here, and the rows scrolled up showed in
       that gap above it (Gimenes #8683). -->
  {#if pinned}{@const shown =
      pinsOpen &&
      !searching}<!-- Always mounted: the pin button slides it open and shut
      (height 0fr ↔ 1fr, a fade and 4px of travel, 200ms; Gimenes #8702), pushing the list smoothly. -->
    <div
      data-inbox-pins-slide
      data-open={shown || undefined}
      inert={!shown}
      aria-hidden={shown ? undefined : "true"}
      class={cn(
        "grid shrink-0 transition-[grid-template-rows,opacity,translate] duration-200 ease-out motion-reduce:transition-none",
        shown
          ? "grid-rows-[1fr] translate-y-0 opacity-100"
          : "pointer-events-none grid-rows-[0fr] -translate-y-1 opacity-0",
      )}
    >
      <div class="min-h-0 overflow-hidden">
        <div
          data-inbox-pinned
          class="mb-1.5 max-h-[40vh] overflow-y-auto overscroll-contain border-b border-sidebar-border pb-1.5 [--sidebar-sticky-top:0px]"
        >
          {@render pinned()}
        </div>
      </div>
    </div>{/if}
  <!-- The one part that scrolls (desktop and phone): the bar and Fixados above stay in place. -->
  <div
    data-inbox-scroll
    bind:this={scroller}
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-2 [overflow-anchor:none]"
  >
    <!-- Results ↔ list: one short fade (CSS), not a cut. -->
    {#key searching}<div
        class={cn(
          "flex min-w-0 flex-col animate-in duration-150 fade-in motion-reduce:animate-none",
          // The empty "Pra você" sits in the middle of the list's area.
          !searching && !loading && open && "flex-1",
        )}
      >
        {#if searching}{#if !searchActive({ text: query, person: "" })}<p
              class="px-3 py-6 text-center text-[13px] text-muted-foreground"
            >
              {vb.t("Busque por título de thread ou texto de mensagem.")}
            </p>{:else if !threadHits.length && !messageHits.length}{#if searchLoading}<InboxSkeleton
                rows={3}
              />{:else}<p
                data-inbox-search-empty
                class="px-3 py-6 text-center text-[13px] text-muted-foreground"
              >
                {vb.t("Nada para “{q}”", { q: query.trim() })}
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
                  onclick={() => onopen(row.epic.id)}
                  ><span class="relative min-w-0 flex-1 truncate font-medium"
                    >{@render marked(row.epic.title)}</span
                  ><span
                    class="relative shrink-0 text-[11px] text-muted-foreground"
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
                  onclick={() =>
                    onjump ? onjump(hit.id, hit.thread) : onopen(hit.thread)}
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
                        >{" "}{@render marked(hit.text)}</span
                      ><span class="shrink-0 text-[11px] text-muted-foreground"
                        >{vb.ago(hit.ts)}</span
                      ></span
                    ><span class="truncate text-[11px] text-muted-foreground"
                      >{vb.t("mensagem em")}
                      <b class="font-medium text-foreground"
                        >{threadName(hit.thread)}</b
                      ></span
                    ></span
                  ></button
                >{/each}{/if}{/if}{:else if loading}<InboxSkeleton
          />{:else if open && !shown.length}<div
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
              {@const look = epicStatusLook(row.status)}
              {@const tip = tipLines(row)}
              {@const agent = row.last?.kind === "agent"}
              {@const youLast =
                !!row.last && row.last.author === room.me && !agent}
              {@const out = leaving.has(row.epic.id)}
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
                  <InboxRow
                    data-inbox-row={row.epic.id}
                    selected={thread === row.epic.id}
                    title={row.epic.title}
                    time={row.at ? vb.ago(row.at) : null}
                    strong={!!row.unread}
                    muted={row.done}
                    done={row.done}
                    draft={draft
                      ? { label: vb.t("Rascunho"), text: draft }
                      : null}
                    preview={row.last
                      ? {
                          text: row.last.text,
                          who: youLast
                            ? { kind: "you" }
                            : agent
                              ? {
                                  kind: "agent",
                                  name: row.last.agent_name || "agent",
                                  via: agentVia(row.last),
                                }
                              : {
                                  kind: "person",
                                  name: vb.name(row.last.author),
                                },
                        }
                      : row.unloaded
                        ? {
                            text:
                              row.unloaded === 1
                                ? vb.t("1 resposta")
                                : vb.t("{n} respostas", { n: row.unloaded }),
                            who: null,
                          }
                        : null}
                    badge={row.done
                      ? null
                      : {
                          waits: vb.waitsIn(row.epic.id),
                          count: vb.needsYouIn(row.epic.id),
                          // A thread for you has its news (u) in its number; any other is only bold, so the
                          // room's number stays the sum of its threads.
                          news: row.unread > 0,
                        }}
                    t={vb.t}
                    progress={{ value: row.progress.width, color: look.text }}
                    {tip}
                    labels={{ you: vb.t("Você") }}
                    onopen={() => onopen(row.epic.id)}
                    menu={out ? undefined : onmenu?.(row.epic.id)}
                    menuOpen={menuThread === row.epic.id}
                    shortcut={digits.has(row.epic.id)
                      ? digitKeys(digits.get(row.epic.id)!)
                      : null}
                  >
                    {#snippet avatar()}{#if row.creator.agent && row.creator.author}<!-- The chat's agent avatar (Message.svelte): its tile, the person it speaks for in the corner. -->
                        <span class="relative block size-8 max-md:size-10"
                          ><Avatar
                            subject={{
                              kind: "agent",
                              via: agentVia(row.creator.agent),
                            }}
                            size="base"
                            tint
                            class="size-8 text-base max-md:size-10 max-md:text-lg"
                          /><Avatar
                            subject={{
                              kind: "person",
                              email: row.creator.author,
                              version: vb.avatarVersion(row.creator.author),
                            }}
                            size="xs"
                            class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
                          /></span
                        >{:else}<Avatar
                          subject={{
                            kind: "person",
                            email: row.creator.author ?? undefined,
                            version: row.creator.author
                              ? vb.avatarVersion(row.creator.author)
                              : undefined,
                          }}
                          size="xs"
                          class="size-8 max-md:size-10"
                        />{/if}{/snippet}
                  </InboxRow>
                </div>
              </div>
            {/each}
          </div>{/if}
      </div>{/key}
  </div>
</div>
