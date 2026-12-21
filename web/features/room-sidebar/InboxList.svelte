<script lang="ts">
  import ListOrderMenu from "../list-order/ListOrderMenu.svelte";
  import ListOrderChips from "../list-order/ListOrderChips.svelte";
  import { DEFAULT_PREFS, arrangeList, roomList } from "../list-order/model";
  import { listOrder, setListOrder } from "../list-order/store";
  import { showEmpty } from "../list-order/copy";
  import Avatar from "../../lib/components/Avatar.svelte";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import InboxSearchField from "./InboxSearchField.svelte";
  import InboxSearchResults from "./InboxSearchResults.svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import SidebarBarButton from "../../lib/components/SidebarBarButton.svelte";
  import NewThreadButton from "../app-navigation/NewThreadButton.svelte";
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
  import Button from "../../lib/studio/Button.svelte";
  import type { RoomSearchResult } from "../../../shared/schemas";
  import { NO_SEARCH, type SearchFilter } from "../chat/roomSearch";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { MediaQuery } from "svelte/reactivity";
  import Tabs from "../../lib/studio/Tabs.svelte";
  import TabsList from "../../lib/studio/TabsList.svelte";
  import TabsTrigger from "../../lib/studio/TabsTrigger.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import {
    DIGIT_ROWS,
    INBOX_ROW_HEIGHT,
    digitRow,
    inboxCache,
    inboxCreatorAvatar,
    inboxReveal,
    inboxWindow,
    inboxDiff,
    inboxChips,
    inboxLanding,
    inboxLoading,
    openThreads,
    type InboxFace,
    keepForYou,
    nextTask,
    waitKinds,
    withLeaving,
    heldPlace,
    heldRow,
    type HeldRow,
    type InboxRow as InboxRowData,
    inboxRows,
    inboxTaskCount,
    inboxUnreadOnly,
    inboxView,
    type InboxFilter,
    scopedForYou as inScope,
    scopedForYouPreview,
    type ScopedForYou,
  } from "./inbox";
  let {
    room,
    scopedForYou,
    thread,
    vb,
    drafts,
    sending,
    onopen,
    search,
    onjump,
    pinned,
    beforeRows,
    onmenu,
    menuThread,
    request,
    lang = "pt",
  }: {
    room: Room;
    scopedForYou?: ScopedForYou;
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
    /** A live call, between the sidebar header and thread rows. */
    beforeRows?: Snippet;
    /** A thread row's menu (ThreadMenu, drawn by the sidebar): the opener of one thread's row. */
    onmenu?: (id: string, seenId: number, at: number) => OpenRoomMenu;
    /** The thread whose menu is open. */
    menuThread?: string;
    /** The room's own commands: the bar's + makes a thread with them (NewThreadButton). */
    request?: import("../app-navigation/newThread").RunRoomCommand;
    lang?: "pt" | "en";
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
  // The two chips always show (inboxChips). A room opens on the chip you last picked, or on "Todas" when "Pra você"
  // has nothing (inboxLanding): once per room, when its threads are there. Later changes in the room (you close its
  // last thread for you) do not move you: "Pra você" then shows its empty state.
  let picked = $state<InboxFilter>("you");
  // The room whose landing chip is decided: from then on `filter` is the chip.
  let landed = $state("");
  const landing = $derived(
    inboxLoading(room) || scopeLoading || scopedForYou?.retry
      ? picked
      : inboxLanding(picked, whole.counts),
  );
  $effect(() => {
    const id = room.id,
      wait = inboxLoading(room) || scopeLoading || scopedForYou?.retry,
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
    key === "all" ? true : row.forYou;
  // The "Não lidas" toggle beside the search: on, only the unread threads of the chip (inboxUnreadOnly). One choice
  // for every room, kept in this browser like the pins.
  const unreadKey = "vb:inboxUnreadOnly";
  let unreadOnly = $state(false);
  try {
    unreadOnly = localStorage.getItem(unreadKey) === "1";
  } catch {
    unreadOnly = false;
  }
  function toggleUnread() {
    unreadOnly = !unreadOnly;
    try {
      localStorage.setItem(unreadKey, unreadOnly ? "1" : "0");
    } catch {
      /* Disabled storage: the toggle lasts this page. */
    }
  }
  // A phone's threads panel (Gimenes, df22340d msgs 3381, 3427): no Fixados and no "Não lidas", and Pra você | Todas is
  // a full-width segmented control, a finger's height.
  const phone = new MediaQuery(MOBILE_QUERY, false);
  // The ⇅ menu's choice for this room, yours (list-order): Mostrar and Ordenar. The default is every row of the chip,
  // newest first (#1523); "Notificações primeiro" puts the threads with a red number first (notifiedFirst's parts),
  // "Abertas primeiro" the done ones at the end (#1090). The open thread stays where it was drawn when it opened
  // (heldPlace), read or not, in the chip or not, until another one opens (Gui, thread 000df478). `drawn` is the list
  // as last drawn (the effect below).
  const orderList = $derived(roomList(room.id));
  const menuOrder = $derived(listOrder(room.me, orderList));
  // A phone has no ⇅ yet: its list is the default (Recentes, newest first).
  const arranged = $derived(phone.current ? DEFAULT_PREFS : $menuOrder);
  let held: HeldRow = null;
  const view = $derived.by(() => {
    const rows = inboxUnreadOnly(
      arrangeList(
        whole.rows.filter((row) => passes(row, active)),
        arranged,
        (row) => ({
          at: row.at,
          notified:
            !row.done && !row.dismissed && vb.needsYouIn(row.epic.id) > 0,
          done: row.done,
          waitsOnYou: row.need && !row.done && !row.dismissed,
          youWroteLast:
            !!row.last &&
            row.last.author === room.me &&
            row.last.kind !== "agent",
        }),
        (row) => row.epic.id === thread,
      ),
      unreadOnly && !phone.current,
    );
    held = heldPlace(
      held,
      thread,
      drawn?.room === room.id && drawn.filter === active ? drawn.rows : [],
    );
    return { rows: heldRow(rows, whole.rows, held) };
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

  // The magnifier (or /) opens the field over the bar. The list shows thread and message hits.
  let searching = $state(false),
    searchValue = $state(NO_SEARCH),
    searchSurface = $state<HTMLDivElement | null>(null),
    searchTrigger = $state<HTMLButtonElement | null>(null);
  function openSearch() {
    searching = true;
  }
  function closeSearch() {
    searching = false;
    searchValue = NO_SEARCH;
    void tick().then(() => searchTrigger?.focus({ preventScroll: true }));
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
    if (
      event.defaultPrevented ||
      event.key !== "/" ||
      searching ||
      event.metaKey ||
      event.ctrlKey
    )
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
  const loading = $derived(inboxLoading(room));
  function nextPage() {
    if (scopedForYou?.paging) return;
    if (localMore) localPages++;
    else scopedForYou?.more?.();
  }
  /** Calls `ask` when the node comes into view (or near it). A new `key` (a page landed, the paging ended) looks
   *  again, so a short list fills the screen; with no next page the node is gone, so it never asks in a loop. */
  function nearEnd(
    node: HTMLElement,
    params: { ask: () => void; key: string },
  ) {
    let current = params;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) current.ask();
      },
      { rootMargin: "0px 0px 240px 0px" },
    );
    observer.observe(node);
    return {
      update(next: { ask: () => void; key: string }) {
        const again = next.key !== current.key;
        current = next;
        if (!again) return;
        observer.unobserve(node);
        observer.observe(node);
      },
      destroy() {
        observer.disconnect();
      },
    };
  }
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
    broadcast: "um comunicado pra você",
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
  // Always the two, in inboxChips' order, each with its tooltip. Done threads stay in Todas (Gimenes: no Done chip).
  const label = (key: InboxFilter) =>
    key === "you" ? vb.t("Pra você") : vb.t("Todas");
  const tip = (key: InboxFilter) =>
    key === "you"
      ? vb.t("Threads que esperam por você")
      : vb.t("Todas as threads da sala, feitas também");
  const chips = $derived(
    inboxChips().map((key) => [key, label(key), tip(key)] as const),
  );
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
<div
  bind:this={searchSurface}
  data-sidebar-inbox
  class="-mx-2 flex min-h-0 min-w-0 flex-1 flex-col"
>
  {#if phone.current}<div data-inbox-segments class="shrink-0 px-1 pb-2">
      <Tabs
        value={active}
        onValueChange={(value) => {
          if (value === "you" || value === "all") pick(value);
        }}
      >
        <TabsList class="h-touch w-full"
          >{#each chips as [key, label] (key)}<TabsTrigger
              value={key}
              data-inbox-chip={key}
              class="h-9 text-sm">{label}</TabsTrigger
            >{/each}</TabsList
        >
      </Tabs>
    </div>{:else}<SidebarHeader class="@container relative mx-0! px-3!">
      <div
        class={cn(
          "flex min-w-0 gap-1 overflow-x-auto transition-[opacity,translate] duration-[180ms] ease-out [scrollbar-width:none] motion-reduce:transition-none",
          searching && "pointer-events-none -translate-x-3 opacity-0",
        )}
        inert={searching}
        role="tablist"
      >
        {#each chips as [key, label, tip] (key)}<FilterChip
            active={active === key}
            tooltip={tip}
            data-inbox-chip={key}
            onclick={() => pick(key)}>{label}</FilterChip
          >{/each}
      </div>
      <div
        class={cn(
          "ml-auto flex shrink-0 gap-0.5 transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
          searching && "pointer-events-none opacity-0",
        )}
        inert={searching}
      >
        <!-- The filter toggle (inboxUnreadOnly), a toggle like the pins. A narrow sidebar keeps the chips whole: its
           label goes to screen readers only there, and the tooltip stays. Search is always the last button, as in
           the Inbox's bar (SmartSidebar; Gimenes). The + first, as the Inbox's: a new thread here (Gimenes, b1e9be13fb69
           msg 4768). -->
        {#if !room.book.dm && request}<NewThreadButton
            room={room.id}
            {lang}
            run={request}
            {onopen}
          />{/if}<SidebarBarButton
          data-inbox-unread-only
          pressed={unreadOnly}
          label={vb.t("Não lidas")}
          tooltip={vb.t("Só não lidas")}
          onclick={toggleUnread}
          ><Icon icon="mail-01" size={15} /><span class="@max-[20rem]:sr-only"
            >{vb.t("Não lidas")}</span
          ></SidebarBarButton
        >{#if pinned && !phone.current}<SidebarBarButton
            data-inbox-pins
            pressed={pinsOpen}
            label={vb.t("Mostrar fixados")}
            tooltip={vb.t("Fixados")}
            onclick={togglePins}
            ><Icon icon="pin-02" size={15} /></SidebarBarButton
          >{/if}<ListOrderMenu
          list={orderList}
          me={room.me}
          t={vb.t}
        /><SidebarBarButton
          bind:ref={searchTrigger}
          data-inbox-search-open
          aria-expanded={searching}
          label={vb.t("Buscar")}
          tooltip={vb.t("Buscar na sala (/)")}
          class="max-md:hidden"
          onclick={openSearch}
          ><Icon icon="search-md" size={15} /></SidebarBarButton
        >
      </div>
      <InboxSearchField
        open={searching}
        surface={searchSurface}
        bind:value={searchValue}
        members={room.members}
        me={room.me}
        {vb}
        placeholder={vb.t("Buscar threads e mensagens")}
        onclose={closeSearch}
      />
    </SidebarHeader>{/if}
  {#if !searching && !phone.current}<ListOrderChips
      list={orderList}
      me={room.me}
      t={vb.t}
      class="px-3 pb-2"
    />{/if}
  {@render beforeRows?.()}
  <!-- Its own scroller (#869): "Fixados" sticks at its top, 0px. The sidebar's --sidebar-sticky-top (2.75rem, for a
       sidebar that scrolls under the room's name) would hold it 44px down here, and the rows scrolled up showed in
       that gap above it (Gimenes #8683). -->
  {#if pinned && !phone.current}{@const shown =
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
          </div>{:else if !shown.length && arranged.show !== "all"}<div
            data-inbox-empty="list-order"
            class="flex flex-col items-center gap-2 px-3 py-6"
          >
            <p class="m-0 text-center text-[13px] text-muted-foreground">
              {showEmpty(arranged.show, vb.t)}
            </p>
            <Button
              variant="ghost"
              size="sm"
              onclick={() =>
                setListOrder(room.me, orderList, {
                  ...$menuOrder,
                  show: "all",
                })}>{vb.t("Mostrar todas")}</Button
            >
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
                    strong={vb.boldIn(row.epic.id)}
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
                          waits: row.dismissed ? [] : vb.waitsIn(row.epic.id),
                          count: row.dismissed ? 0 : vb.needsYouIn(row.epic.id),
                          level: vb.notificationLevel?.(),
                          // A thread for you has its news (u) in its number; any other is only bold, so the
                          // room's number stays the sum of its threads.
                          news: row.unread > 0,
                        }}
                    t={vb.t}
                    tasks={inboxTaskCount(row.progress, row.done)}
                    {tip}
                    labels={{ you: vb.t("Você") }}
                    onopen={() => onopen(row.epic.id)}
                    menu={out
                      ? undefined
                      : onmenu?.(
                          row.epic.id,
                          draft ? 0 : (row.lastId ?? 0),
                          row.at,
                        )}
                    menuOpen={menuThread === row.epic.id}
                    shortcut={digits.has(row.epic.id)
                      ? digitKeys(digits.get(row.epic.id)!)
                      : null}
                  >
                    {#snippet avatar()}
                      {@const { person, agent } = inboxCreatorAvatar(
                        row.creator.author,
                        row.creator.agent,
                        vb.avatarVersion,
                      )}
                      {#if agent}
                        <span class="relative block size-8 max-md:size-10"
                          ><Avatar
                            subject={agent}
                            size="base"
                            tint
                            class="size-8 text-base max-md:size-10 max-md:text-lg"
                          /><Avatar
                            subject={person}
                            size="xs"
                            class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
                          /></span
                        >
                      {:else}
                        <Avatar
                          subject={person}
                          size="xs"
                          class="size-8 max-md:size-10"
                        />
                      {/if}
                    {/snippet}
                  </InboxRow>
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
        use:nearEnd={{
          ask: nextPage,
          key: `${room.id}/${scopedForYou?.paging}/${view.rows.length}`,
        }}
        class="my-2 flex h-8 items-center justify-center gap-2 text-xs text-muted-foreground"
      >
        {#if scopedForYou?.paging}<Spinner />{/if}{vb.t("Mostrar mais")}
      </div>
    {/if}
  </div>
</div>
