<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { corporateDomain, isDmId, isSmartInboxId } from "../../../shared/dm";
  import StateBadge from "../waits/StateBadge.svelte";
  import { RAIL_COUNT_AT } from "../rooms/railBadges";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import SortableItem from "../../lib/components/SortableItem.svelte";
  import SortableList from "../../lib/components/SortableList.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { studioType } from "../../lib/components/type";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { cn } from "../../lib/studio/utils";
  import RailButton from "./RailButton.svelte";
  import RailRoom from "./RailRoom.svelte";
  import RailDm from "./RailDm.svelte";
  import RoomMenu from "./RoomMenu.svelte";
  import RailFolder from "./RailFolder.svelte";
  import RailQuiet from "./RailQuiet.svelte";
  import { foldQuiet, isActiveRoom } from "./railActivity";
  import FolderMenu from "./FolderMenu.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import {
    applyIntent,
    dropIntent,
    folderOf,
    newFolderId,
    previewable,
    railEntries,
    sameShape,
    shapeOf,
    type RailEntry,
    type RailHit,
    type RailIntent,
    type RailShape,
    folderLabel,
  } from "./railFolders";
  import RoomSwitcher from "./RoomSwitcher.svelte";
  import RailCube from "../home/RailCube.svelte";
  import AccountRow from "./AccountRow.svelte";
  import CompanyRooms from "./CompanyRooms.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import {
    conversationEntries,
    switcherDms,
    dmIds,
    isGroupRoom,
    roomsOnly,
    roomRailTint,
    type RoomSummary,
  } from "../home/model";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { createApplicationCopy } from "../application/copy";
  import { tour } from "../onboarding/tour";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import FeedbackDialog from "../feedback/FeedbackDialog.svelte";
  import NewsDialog from "../feedback/NewsDialog.svelte";
  import { badge, roomRows } from "../../../shared/state/select";
  import { createNavigationPresentation } from "./presentation";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  import { get } from "svelte/store";
  import { MediaQuery } from "svelte/reactivity";
  import { untrack, type Snippet } from "svelte";
  import type { AppNavigationSession } from "./controller";
  import { railNamesShortcut, searchShortcut } from "./shortcut";
  import { isRailNamesShortcut, railNames } from "./railNames";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  let {
    controller,
    lang,
    onreload = () => location.reload(),
    inRoom = false,
    inInbox = false,
    accountCurrent = false,
    onback,
    pinned,
    away = false,
    loadDialogs = () =>
      import("./AppNavigationDialogs.svelte").then((module) => module.default),
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    onreload?: () => void;
    inRoom?: boolean;
    /** A computer's Inbox, a thread open beside its list: the place is the Inbox, not the thread's room (Pamela,
     *  deco.chat thread a2bc8406, mock "sidebar-box"). */
    inInbox?: boolean;
    /** Settings is open: your face at the rail's foot reads as the current page. */
    accountCurrent?: boolean;
    /** Phones: the bar is only this back (Settings, Gimenes #4068). */
    onback?: () => void;
    /** Desktop: the rooms you starred, right under the cube (application/PinnedRooms). */
    pinned?: Snippet;
    /** Not shown yet (the welcome's first run, AppShell): out of the Tab order and the screen reader's tree too. */
    away?: boolean;
    /** Public-code transport seam; owners and canonical records are never supplied by the loader. */
    loadDialogs?: () => Promise<
      typeof import("./AppNavigationDialogs.svelte").default
    >;
  } = $props();
  const personal = $derived(controller.personal.state),
    facts = $derived(controller.personal.facts),
    draft = $derived(controller.personal.draft),
    nav = $derived(controller.state),
    mutations = $derived(controller.rooms.state),
    search = $derived(controller.search.state),
    company = $derived(controller.company),
    orgs = $derived(controller.orgs);
  const appText = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  // The guide menu's "Novidades" and "Mandar feedback" (deco.chat thread b4b2017f).
  let newsOpen = $state(false),
    feedbackOpen = $state(false);
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const menuRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.menu?.id),
  );
  const archiveRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.archiveId),
  );
  const leaveRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.leaveId),
  );
  const deleteRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.deleteId),
  );
  const renameRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.renameId),
  );
  let homeButton = $state<HTMLButtonElement | null>(null),
    phoneButton = $state<HTMLElement | null>(null);
  const presentation = untrack(() =>
    createNavigationPresentation(controller, loadDialogs),
  );
  const presentationView = presentation.state,
    moduleView = presentation.module.state;
  const Dialogs = $derived($moduleView.component);
  $effect(() => {
    if ($nav.menu && !menuRoom) controller.closeMenu();
    if ($nav.archiveId && !archiveRoom) controller.closeSettings();
    if ($nav.leaveId && !leaveRoom) controller.closeSettings();
    if ($nav.deleteId && !deleteRoom) controller.closeSettings();
    if ($nav.renameId && !renameRoom) controller.closeSettings();
    if (
      renameRoom &&
      $nav.renameSubmitted &&
      !$mutations.pending[`rename:${renameRoom.id}`] &&
      !$mutations.issues[`rename:${renameRoom.id}`] &&
      renameRoom.title === $nav.renameDraft.trim()
    )
      controller.closeSettings();
  });
  onDestroy(() => {
    presentation.dispose();
    controller.pageLeft();
  });
  // A phone does not build the desktop rail. This component still owns its dialogs and shortcuts.
  const phone = new MediaQuery(MOBILE_QUERY);
  const showDesktopRail = $derived(!phone.current);
  // The rail with names (railNames.ts, the deco.chat app's ⌘⇧D): a computer only; a phone's bar does not change.
  const named = $derived($railNames && showDesktopRail);
  onMount(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (isRailNamesShortcut(event) && showDesktopRail && !away) {
        event.preventDefault();
        railNames.toggle("keys");
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        personal.current.me
      ) {
        event.preventDefault();
        if ($search.open) controller.search.close();
        else {
          controller.creator.close();
          controller.closeSettings();
          controller.openSearch(
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : undefined,
          );
        }
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => {
      controller.pageLeft();
      document.removeEventListener("keydown", shortcut);
    };
  });
  const fallback = () =>
    showDesktopRail ? homeButton : !inRoom && !away ? phoneButton : null;
  // Neighbours of one colour stand as a group on a tinted backdrop; everything else stands alone.
  // Your rail: rooms and your folders (railFolders.ts), as drawn: a drop shows
  // at once everywhere (the state module's `rail` intent, until /api/me has
  // it). While a tile is dragged, the rail shows where it would go in its own
  // list (dragShape); a drop on a room, into a folder or out of one shows when
  // it lands.
  const books = $derived(controller.personal.state.current.me?.books ?? []);
  const folders = $derived(controller.personal.state.current.me?.folders ?? []);
  const serverShape = $derived(shapeOf(railEntries(books, folders)));
  let dragShape = $state<RailShape | null>(null),
    intent = $state<RailIntent | null>(null),
    dragging = $state<string | null>(null),
    pointer = $state<{ x: number; y: number } | null>(null),
    railList = $state<HTMLElement | null>(null),
    base: RailShape | null = null;
  const shape = $derived(dragShape ?? serverShape);
  const roomById = $derived(new Map(books.map((room) => [room.id, room])));
  const folderById = $derived(
    new Map(folders.map((folder) => [folder.id, folder])),
  );
  const openFolders = $derived(controller.openFolders);
  // What the rail draws, from `shape` (a folder made by a drop a moment ago is drawn before the server knows it).
  const entries = $derived(
    shape.flatMap((item): RailEntry[] => {
      if ("room" in item) {
        const room = roomById.get(item.room);
        return room ? [{ kind: "room", room }] : [];
      }
      const rooms = item.rooms.flatMap((id) => roomById.get(id) ?? []);
      if (!rooms.length) return [];
      const folder = folderById.get(item.folder) ?? {
        id: item.folder,
        name: null,
        tint: null,
        position: null,
      };
      return [{ kind: "folder", folder, rooms }];
    }),
  );
  // The rooms with no activity for you fold (railActivity.ts; a room you opened in the last 24 h stays): a "+N" at the end of each folder opens its rooms in
  // their places until you fold them again (this tab only); "Outras salas (N)" at the end of the rooms outside folders
  // opens Cmd+K with only them, each with "Ligar agent" (Gui, thread ee29f46e). The rail's order and a drop still work
  // on every room (`shape`); only the drawing leaves the quiet ones out.
  let quietOpen = $state<Record<string, boolean>>({});
  // The 24 h window (RECENT_OPEN_MS) is read against the clock each time /api/me or a room's row changes, which is
  // often: a room leaves the rail at the next change after its window ends.
  const isActive = (room: RoomSummary) =>
    isActiveRoom(room, {
      open: $nav.roomId === room.id,
      row: roomRowById.get(room.id),
      now: Date.now(),
    });
  const looseQuiet = $derived(
    entries.flatMap((entry) =>
      entry.kind === "room" && !isActive(entry.room) ? [entry.room.id] : [],
    ),
  );
  const drawn = $derived(
    entries.flatMap(
      (
        entry,
      ): (
        | Extract<RailEntry, { kind: "room" }>
        | (Extract<RailEntry, { kind: "folder" }> & {
            shown: RoomSummary[];
            quiet: number;
          })
      )[] => {
        if (entry.kind === "room") return isActive(entry.room) ? [entry] : [];
        const { shown, quiet } = foldQuiet(
          entry.rooms,
          isActive,
          !!quietOpen[entry.folder.id],
        );
        return [{ ...entry, shown, quiet }];
      },
    ),
  );
  const toggleQuiet = (key: string) =>
    (quietOpen = { ...quietOpen, [key]: !quietOpen[key] });
  // Neighbours of one colour stand as a group on a tinted backdrop; a folder breaks the run. Each tile carries its
  // run's tint, with the run's corners on its first and last tile.
  const tiles = $derived(
    drawn.map((entry, index) => {
      const tintOf = (other: (typeof drawn)[number] | undefined) =>
        other?.kind === "room" ? roomRailTint(other.room) : undefined;
      const tint = tintOf(entry),
        before = tintOf(drawn[index - 1]),
        after = tintOf(drawn[index + 1]);
      const joinsBefore = !!tint && before === tint,
        joinsAfter = !!tint && after === tint;
      return {
        entry,
        id: entry.kind === "room" ? entry.room.id : entry.folder.id,
        tint,
        joinsBefore,
        joinsAfter,
        first: index === 0,
      };
    }),
  );
  const railIds = $derived(
    drawn.flatMap((entry) =>
      entry.kind === "room"
        ? [entry.room.id]
        : [entry.folder.id, ...entry.shown.map((room) => room.id)],
    ),
  );
  const folderIds = $derived(
    new Set(shape.flatMap((item) => ("folder" in item ? [item.folder] : []))),
  );
  /** The tiles under the pointer, read from the rail as drawn now (not the dragged one, nor dnd-kit's placeholder). */
  function hits(source: string): RailHit[] {
    if (!railList) return [];
    const list: RailHit[] = [];
    for (const element of railList.querySelectorAll<HTMLElement>(
      "[data-rail-item], [data-rail-member]",
    )) {
      if (element.closest("[data-dnd-placeholder]")) continue;
      const box = element.getBoundingClientRect();
      if (!box.height) continue;
      const member = element.dataset.railMember;
      if (member) {
        const folder = element.dataset.railIn ?? "";
        if (member !== source && folder !== source)
          list.push({
            id: member,
            kind: "room",
            in: folder,
            top: box.top,
            bottom: box.bottom,
          });
        continue;
      }
      const id = element.dataset.railItem ?? "";
      if (id === source) continue;
      const kind = element.dataset.railKind === "folder" ? "folder" : "room";
      const head =
        kind === "folder" && openFolders.current.has(id)
          ? element
              .querySelector("[data-rail-folder-head]")
              ?.getBoundingClientRect()
          : undefined;
      list.push({
        id,
        kind,
        in: null,
        top: box.top,
        bottom: box.bottom,
        ...(head ? { head: { top: head.top, bottom: head.bottom } } : {}),
      });
    }
    return list;
  }
  // Press and move a tile (a mouse moves 6 px; a finger holds 250 ms): it follows the pointer (SortableList, Gimenes
  // #3997 #4020). On another room's middle it makes a folder with it; on a folder's, it joins it; at an edge, it goes
  // before or after; out of a folder's block, it leaves the folder (like Discord).
  const drag = {
    move(id: string, x: number, y: number) {
      base ??= shape;
      dragging = id;
      pointer = { x, y };
      const source = {
        id,
        kind: folderIds.has(id) ? ("folder" as const) : ("room" as const),
        in: folderOf(base, id),
      };
      const next = dropIntent(source, y, hits(id));
      intent = next;
      if (next && previewable(base, id, next))
        dragShape = applyIntent(base, id, next, id);
    },
    drop(id: string, canceled: boolean) {
      const from = base,
        last = intent;
      base = null;
      intent = null;
      dragging = null;
      pointer = null;
      dragShape = null;
      if (canceled || !showDesktopRail || !from || !last) return;
      const next = applyIntent(from, id, last, newFolderId());
      if (sameShape(next, from)) return;
      controller.rail(next);
    },
  };
  $effect(() => {
    if (!showDesktopRail && dragging) drag.drop(dragging, true);
  });
  // What the drop would do, drawn on the rail: the room or folder it would go into gets an outline.
  const into = $derived(
    !dragging || !intent
      ? null
      : intent.kind === "combine"
        ? intent.target
        : intent.in !== null && intent.in !== folderOf(base ?? shape, dragging)
          ? intent.in
          : null,
  );
  // What a drop does now, said beside the pointer (Pamela, mock "pastas-descoberta"): on a room "Solte para criar uma
  // pasta", on a folder "Solte para mover para <Nome>", out of its folder "Solte para tirar de <Nome>".
  const folderName = (id: string) => {
    const item = (base ?? shape).find(
      (item) => "folder" in item && item.folder === id,
    );
    const rooms =
      item && "folder" in item
        ? item.rooms.flatMap((room) => roomById.get(room) ?? [])
        : [];
    const folder = folderById.get(id);
    return (
      (folder ? folderLabel(folder, rooms) : rooms[0]?.title) ??
      appText("Pasta")
    );
  };
  // A zero-size box at the pointer: the hint's anchor.
  const pointerAnchor = {
    getBoundingClientRect: (): DOMRect => {
      const x = pointer?.x ?? 0,
        y = pointer?.y ?? 0,
        box = { x, y, width: 0, height: 0 };
      return {
        ...box,
        top: y,
        left: x,
        right: x,
        bottom: y,
        toJSON: () => box,
      };
    },
  };
  const dropHint = $derived.by(() => {
    if (!dragging || !intent || !pointer) return null;
    const from = folderOf(base ?? shape, dragging);
    if (intent.kind === "combine")
      return folderIds.has(intent.target)
        ? {
            icon: "folder" as const,
            text: appText("Solte para mover para {name}", {
              name: folderName(intent.target),
            }),
          }
        : {
            icon: "folder-plus" as const,
            text: appText("Solte para criar uma pasta"),
          };
    if (intent.in !== null && intent.in !== from)
      return {
        icon: "folder" as const,
        text: appText("Solte para mover para {name}", {
          name: folderName(intent.in),
        }),
      };
    if (intent.in === null && from)
      return {
        icon: "log-out-01" as const,
        text: appText("Solte para tirar de {name}", { name: folderName(from) }),
      };
    return null;
  });
  // A DM belongs to your home: there the home logo is the current one.
  // The smart Inbox (everyone, 2026-12-15): the cube opens it, and it is the cube's place.
  const smart = $derived(!!controller.callbacks.smartInbox);
  const atHome = $derived(
    inInbox ||
      !$nav.roomId ||
      (smart && isSmartInboxId($nav.roomId)) ||
      dmIds(personal.current.me).has($nav.roomId) ||
      isDmId($nav.roomId) ||
      isGroupRoom(personal.current.me, $nav.roomId),
  );
  const talkedDms = $derived(switcherDms(personal.current.me));
  // The rail's rooms: their red number and news (the state module's `roomRows`, the rows of Salas); the rail keeps your
  // order (railFolders.ts).
  const roomRowById = $derived(
    new Map(roomRows(facts.current, "rooms").map((row) => [row.room.id, row])),
  );
  // Desktop: DMs with something new sit under Home, a picture with its red number each (like Discord): the unread rows
  // of the DM list, in its order, but the open one.
  const freshDms = $derived.by(() => {
    const entries = conversationEntries(personal.current.me);
    return roomRows(facts.current, "dms").flatMap((row) => {
      const entry = entries.get(row.room.id);
      return row.unread && row.room.id !== $nav.roomId && entry && "dm" in entry
        ? [{ row, entry: entry.dm }]
        : [];
    });
  });
  // The home cube turns while an agent works in any of your rooms: the rooms' busy_until, the same
  // signal as each room tile's turning ✻ (personal's clock ticks `now` when the earliest one ends).
  const working = $derived(
    (personal.current.me?.books ?? []).some(
      (room) => (room.busy_until ?? 0) > personal.current.now,
    ),
  );
  // Phones: the bar is avatar · "Home ▾" · search · +; the ▾ opens every room.
  let switcher = $state(false);
</script>

{#snippet cubeCount()}<StateBadge
    input={{ count: badge(facts.current, "threads") }}
    {lang}
    size="tray"
    class={cn("pointer-events-none", RAIL_COUNT_AT)}
  />{/snippet}

<div
  data-view="room-navigation"
  data-app-navigation
  inert={away}
  class={cn(
    studioType,
    "col-start-1 row-start-1 min-h-0 min-w-0 w-full items-center gap-2 bg-sidebar px-3 py-2 text-sm text-sidebar-foreground sticky top-0 z-40 md:flex md:h-dvh md:flex-col md:px-2 md:pt-2 md:pb-3",
    inRoom ? "hidden" : "flex flex-row",
    named && "md:items-stretch",
    // A phone's list of conversations draws its own bar (HomePanel), like a chat app's.
    "max-md:group-has-[[data-home-layout=chats]]/shell:hidden",
  )}
>
  <!-- Desktop: the logo sits in a band as tall as a room's header; the divider below it keeps 8px above and below (mock "rail-ajuste", A). -->
  <!-- The cube opens the desktop's Home, the DM list (Início; Gimenes's Inbox v3), and carries what waits on you in the
       Inbox (Gimenes #3967); it turns while an agent works. -->
  {#if showDesktopRail}<span
      class="max-md:hidden md:flex md:h-[51px] md:shrink-0 md:items-center"
      ><span class={cn("relative flex", named && "w-full")} data-tour="inbox"
        ><RailButton
          bind:ref={homeButton}
          label={working
            ? `${smart ? "Inbox" : text("startTitle")} · ${text("agentsWorking")}`
            : smart
              ? "Inbox"
              : text("startTitle")}
          name={named ? (smart ? "Inbox" : text("startTitle")) : undefined}
          current={atHome}
          onclick={(event) => {
            if (!event.currentTarget.isConnected) return;
            // The smart Inbox's first open makes the room: if it fails, the Home opens. On a computer, out of your DMs,
            // the cube reopens the DM you had open last (services.ts `cube`).
            if (smart && controller.callbacks.smartInbox)
              void (
                controller.callbacks.cube ?? controller.callbacks.smartInbox
              )().catch(() => controller.callbacks.home());
            else controller.callbacks.home();
          }}
          badge={cubeCount}><RailCube {working} /></RailButton
        ></span
      ></span
    >
    {@render pinned?.()}
    <span
      aria-hidden="true"
      class={cn(
        "h-6 w-px shrink-0 bg-border max-md:hidden md:-mb-1.5 md:h-px",
        named ? "md:w-full" : "md:w-9",
      )}
    ></span>
    <!-- Desktop: DMs with something new, right under Home (like Discord); the room tiles follow. -->
    {#if freshDms.length}<div
        data-rail-dms
        class={cn(
          "flex shrink-0 flex-col gap-2.5 py-1.5 max-md:hidden",
          named ? "items-stretch" : "items-center",
        )}
      >
        <div
          role="list"
          aria-label={text("dms")}
          class={cn(
            "flex flex-col gap-2.5",
            named ? "items-stretch" : "items-center",
          )}
        >
          {#each freshDms as { row, entry } (row.room.id)}<RailDm
              {entry}
              {row}
              {lang}
              {named}
              onnavigate={controller.callbacks.navigate}
              onmenu={controller.openMenu}
            />{/each}
        </div>
        <span
          aria-hidden="true"
          class={cn("h-px bg-border", named ? "w-full" : "w-9")}
        ></span>
      </div>{/if}{/if}
  {#if onback}<IconButton
      bind:ref={phoneButton}
      label={text("back")}
      data-phone-back
      size="icon"
      class="size-10 rounded-full md:hidden"
      onclick={(event) => {
        if (event.currentTarget.isConnected) onback();
      }}><Icon icon="arrow-left" size={20} /></IconButton
    >{:else}<Button
      bind:ref={phoneButton}
      variant="ghost"
      data-room-switcher
      aria-haspopup="dialog"
      aria-expanded={switcher}
      class="min-w-0 flex-1 justify-start gap-1 px-2 text-base font-semibold md:hidden"
      onclick={() => (switcher = true)}
      ><span class="truncate">{text("startTitle")}</span><Icon
        icon="chevron-down"
        class="shrink-0 text-muted-foreground"
      /></Button
    >{/if}
  {#if showDesktopRail}<div
      class={cn(
        "flex min-h-0 min-w-0 flex-1 flex-row items-center self-stretch overflow-x-auto max-md:hidden px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-2 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:px-2",
        named && "md:items-stretch",
      )}
      role="list"
      aria-label={text("home")}
      data-tour="rooms"
      bind:this={railList}
    >
      <SortableList ids={railIds} onmove={() => {}} manual={drag}>
        {#each tiles as tile, index (tile.id)}<SortableItem
            sortId={tile.id}
            {index}
            role="listitem"
            data-rail-item={tile.id}
            data-rail-kind={tile.entry.kind}
            data-tint-run={tile.tint ? "" : undefined}
            class={cn(
              "shrink-0",
              !tile.first && !tile.joinsBefore && "mt-2.5",
              tile.tint && [tile.tint, !named && "px-1.5"],
              tile.tint && !tile.joinsBefore && "rounded-t-2xl pt-1.5",
              tile.tint && !tile.joinsAfter && "rounded-b-2xl pb-1.5",
              tile.joinsAfter && "pb-2.5",
            )}
          >
            {#if tile.entry.kind === "room"}<div
                data-rail-target={into === tile.id || undefined}
                class={cn(
                  "rounded-xl outline-offset-2",
                  into === tile.id &&
                    "outline-2 outline-solid outline-foreground",
                )}
              >
                <RailRoom
                  room={tile.entry.room}
                  {lang}
                  now={personal.current.now}
                  selected={!inInbox && $nav.roomId === tile.entry.room.id}
                  news={roomRowById.get(tile.entry.room.id)?.news ?? null}
                  waiting={roomRowById.get(tile.entry.room.id)?.red ?? 0}
                  {named}
                  onBlock={!!tile.tint}
                  onnavigate={controller.callbacks.navigate}
                  onmenu={controller.openMenu}
                />
              </div>{:else}{@const folder = tile.entry.folder}{@const open =
                openFolders.current.has(folder.id)}<RailFolder
                {folder}
                rooms={tile.entry.rooms}
                {open}
                {lang}
                {named}
                facts={facts.current}
                selected={!inInbox &&
                  tile.entry.rooms.some((room) => room.id === $nav.roomId)}
                target={into === folder.id}
                ontoggle={() => controller.toggleFolder(folder.id)}
                onmenu={(trigger, point) =>
                  controller.openFolderMenu(folder.id, trigger, point)}
                naming={$nav.folderName?.id === folder.id
                  ? $nav.folderName
                  : null}
                onrename={() => controller.renameFolder(folder.id)}
                onname={(typed) => controller.saveFolderName(folder.id, typed)}
                oncancelname={() => controller.cancelFolderName(folder.id)}
              >
                {#each tile.entry.shown as room, at (room.id)}<SortableItem
                    sortId={room.id}
                    index={at}
                    group={folder.id}
                    disabled={!open}
                    role="listitem"
                    data-rail-member={room.id}
                    data-rail-in={folder.id}
                    class="mt-1.5 shrink-0"
                  >
                    <RailRoom
                      {room}
                      {lang}
                      now={personal.current.now}
                      selected={!inInbox && $nav.roomId === room.id}
                      news={roomRowById.get(room.id)?.news ?? null}
                      waiting={roomRowById.get(room.id)?.red ?? 0}
                      {named}
                      onBlock
                      onnavigate={controller.callbacks.navigate}
                      onmenu={controller.openMenu}
                    />
                  </SortableItem>{/each}
                {#if tile.entry.quiet}<div
                    role="listitem"
                    class={cn(
                      "mt-1.5 flex shrink-0",
                      named ? "pl-2" : "justify-center",
                    )}
                  >
                    <RailQuiet
                      count={tile.entry.quiet}
                      open={!!quietOpen[folder.id]}
                      {lang}
                      ontoggle={() => toggleQuiet(folder.id)}
                    />
                  </div>{/if}
              </RailFolder>{/if}
          </SortableItem>{/each}
      </SortableList>
      {#if looseQuiet.length}<div
          role="listitem"
          data-rail-quiet-loose
          class={cn("mt-2.5 flex shrink-0", !named && "justify-center")}
        >
          <RailQuiet
            count={looseQuiet.length}
            open={false}
            others
            {named}
            {lang}
            ontoggle={(element) => controller.openSearch(element, looseQuiet)}
          />
        </div>{/if}
    </div>
    {#if dropHint && pointer}<!-- Positioned by the popover's floating layer at the pointer, each frame; it takes no focus or pointer. --><Popover
        open
      >
        <PopoverContent
          customAnchor={pointerAnchor}
          side="right"
          align="center"
          sideOffset={16}
          updatePositionStrategy="always"
          trapFocus={false}
          interactOutsideBehavior="ignore"
          escapeKeydownBehavior="ignore"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          data-rail-drop-hint
          role="status"
          class="pointer-events-none flex w-auto max-w-72 items-center gap-1.5 rounded-md border-0 bg-foreground px-2 py-1 font-sans text-xs font-medium text-background shadow-lg"
        >
          <Icon icon={dropHint.icon} class="size-3.5 shrink-0" /><span
            class="truncate">{dropHint.text}</span
          >
        </PopoverContent>
      </Popover>{/if}{/if}
  <!-- The rail with names (Pamela's mock "rail-open", thread 1cc52090; the deco.chat app's option B, chat-desktop
    #464): you are a row (face, name, "Online", ›) over the foot, and the foot is one row of buttons with ◧ at its end,
    their tooltips above them. Only the icons: the column, ◧ last, then you. -->
  {#if named && personal.current.me}<span
      aria-hidden="true"
      class="h-px w-full shrink-0 bg-sidebar-border max-md:hidden"
    ></span>
    <div data-rail-account class="flex shrink-0 max-md:hidden">
      <AccountRow me={personal.current.me} rail current={accountCurrent} />
    </div>{/if}
  <div
    data-rail-foot
    class={cn(
      "flex shrink-0 flex-row items-center gap-1 md:flex-col",
      named && "md:flex-row md:self-stretch",
      onback && "max-md:hidden",
    )}
  >
    <!-- Rooms open to your company that you did not join (2×2 grid): they stay out of the list, join one from here.
      Your deco organizations are on top of it, only with ?preview=orgs (web/features/orgs/flag.ts). -->
    {#if personal.current.me && (corporateDomain(personal.current.me.email) || (ORGS_PREVIEW && $orgs.list.length))}<CompanyRooms
        rooms={$company}
        orgs={$orgs.list}
        orgsState={$orgs.state}
        {lang}
        side={named ? "top" : "right"}
        onjoin={controller.joinCompany}
        onopenorg={controller.openOrg}
        onopen={controller.openCompany}
        onclose={controller.closeCompany}
      />{/if}
    <RailButton
      icon="search-md"
      label={text("search")}
      hint={searchShortcut}
      side={named ? "top" : "right"}
      data-tour="search"
      onclick={(event) => {
        if (event.currentTarget.isConnected)
          controller.openSearch(event.currentTarget);
      }}
    />
    <!-- The guide is a room of your own (src/guide.ts): /guide makes or updates it and opens it. Its menu (the "?",
      Pamela in thread b4b2017f) also shows the onboarding's tour again, what is new and a way to send feedback. -->
    <DropdownMenu>
      <DropdownMenuTrigger>
        {#snippet child({ props })}<RailButton
            {...props}
            icon="help-circle"
            label={text("guide")}
            side={named ? "top" : "right"}
            data-tour="guide"
          />{/snippet}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={named ? "top" : "right"}
        align={named ? "start" : "end"}
        sideOffset={8}
        data-guide-menu
        class={cn(studioType, "w-52")}
      >
        <DropdownMenuItem onSelect={() => window.location.assign("/guide")}
          ><Icon icon="book-open-01" />{appText(
            "Abrir o guia",
          )}</DropdownMenuItem
        >
        <DropdownMenuItem onSelect={() => tour.start()}
          ><Icon icon="play" />{appText("Ver o tour")}</DropdownMenuItem
        >
        <!-- The onboarding from its start, whoever you are (?onboarding=1, web/features/welcome/model.ts). -->
        <DropdownMenuItem
          data-guide-onboarding
          onSelect={() => window.location.assign("/?onboarding=1")}
          ><Icon icon="refresh-cw-01" />{appText(
            "Rever onboarding",
          )}</DropdownMenuItem
        >
        <DropdownMenuSeparator />
        <DropdownMenuItem data-guide-news onSelect={() => (newsOpen = true)}
          ><Icon icon="stars-01" />{appText("Novidades")}</DropdownMenuItem
        >
        <DropdownMenuItem
          data-guide-feedback
          onSelect={() => (feedbackOpen = true)}
          ><Icon icon="message-dots-square" />{appText(
            "Mandar feedback",
          )}</DropdownMenuItem
        >
      </DropdownMenuContent>
    </DropdownMenu>
    <NewsDialog bind:open={newsOpen} lang={lang === "en" ? "en" : "pt"} />
    <FeedbackDialog
      bind:open={feedbackOpen}
      lang={lang === "en" ? "en" : "pt"}
      onSeeInChat={controller.callbacks.smartInbox
        ? () =>
            void controller.callbacks
              .smartInbox?.()
              .catch(() => controller.callbacks.home())
        : undefined}
    />
    <RailButton
      icon="plus"
      label={text("new")}
      side={named ? "top" : "right"}
      data-tour="new"
      onclick={(event) => {
        if (event.currentTarget.isConnected)
          controller.openCreate(event.currentTarget);
      }}
    />
    <!-- ◧ shows or hides the rooms' names (⌘⇧D), the same icon as the threads bar's ◧ (chat-desktop #468). -->
    {#if showDesktopRail}<span
        class={cn("flex max-md:hidden", named && "ml-auto")}
        ><RailButton
          icon="layout-left"
          label={appText(named ? "Esconder nomes" : "Mostrar nomes")}
          hint={railNamesShortcut}
          pressed={named}
          side={named ? "top" : "right"}
          data-rail-names
          onclick={(event) => {
            if (event.currentTarget.isConnected) railNames.toggle("button");
          }}
        /></span
      >{/if}
  </div>
  {#if personal.current.me}<!-- You, at the foot of the rail on a computer (in a room too: the sidebar's user center no longer
       has you), with the online dot; a click opens Settings. A phone's bar has you after search and +. -->
    {#if showDesktopRail && !named}<span
        aria-hidden="true"
        class="h-6 w-px shrink-0 bg-sidebar-border max-md:hidden md:h-px md:w-6"
      ></span>{/if}
    <div
      data-rail-account={named ? undefined : ""}
      class={cn(
        "flex shrink-0",
        onback && "max-md:hidden",
        named && "md:hidden",
      )}
    >
      <AccountRow
        me={personal.current.me}
        row={false}
        rail
        current={accountCurrent}
      />
    </div>
    <RoomSwitcher
      bind:open={switcher}
      rooms={roomsOnly(personal.current.me.books)}
      dms={talkedDms}
      facts={facts.current}
      now={personal.current.now}
      current={$nav.roomId ?? null}
      {lang}
      onhome={controller.callbacks.home}
      onnavigate={controller.callbacks.navigate}
    />{/if}
</div>
<RoomMenu {controller} {lang} />
<FolderMenu {controller} {lang} />
{#if Dialogs}<Dialogs
    {controller}
    {lang}
    {presentation}
    {fallback}
  />{:else if $presentationView}{#key $presentationView}<Snapshot
      value={$presentationView}
      >{#snippet children(intent)}<TitledDialog
          open={presentation.owns(intent)}
          title={text(intent.kind === "create" ? "new" : intent.kind)}
          closeLabel={text("close")}
          onOpenChange={(open) => {
            if (!open && get(moduleView).phase !== "ready")
              presentation.close(intent);
          }}
          returnFocus={() =>
            get(moduleView).phase === "ready"
              ? null
              : presentation.returnFocus(intent, fallback())}
          ><DeferredViewStatus
            phase={$moduleView.phase}
            {lang}
            label={text(intent.kind === "create" ? "new" : intent.kind)}
            current={() => presentation.owns(intent)}
            retry={() => {
              if (presentation.owns(intent)) void presentation.module.retry();
            }}
          /><Button
            variant="outline"
            onclick={(event) => {
              if (
                event.currentTarget.isConnected &&
                get(moduleView).phase !== "ready"
              )
                presentation.close(intent);
            }}>{text("cancel")}</Button
          ></TitledDialog
        >{/snippet}</Snapshot
    >{/key}{/if}

{#if draft.current.unknown && draft.current.unknown.roomId === $nav.roomId}<aside
    data-view="home-notice"
    role="status"
    class="fixed bottom-4 right-4 z-30 flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-2xl bg-popover p-4 font-sans text-sm text-popover-foreground shadow-lg outline-1 outline-hairline"
  >
    <p class="m-0 break-words">
      {text("unknown", { who: draft.current.unknown.names.join(", ") })}
    </p>
    <IconButton
      label={text("dismiss")}
      onclick={(event) => {
        if (event.currentTarget.isConnected) controller.personal.clearNotice();
      }}><Icon icon="x" /></IconButton
    >
  </aside>{/if}

<!-- A new version waits in the user center (UpdateRow), over your account, not over the chat box. -->
