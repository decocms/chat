<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import InboxSkeleton from "../room-sidebar/InboxSkeleton.svelte";
  import ListTopBar from "../list-pills/ListTopBar.svelte";
  import ListPills from "../list-pills/ListPills.svelte";
  import { ROOM_PILL_IDS } from "../list-pills/model";
  import { pillMemory } from "../list-pills/memory";
  import { NO_SEARCH } from "../chat/roomSearch";
  import {
    ROOM_PILLS,
    ROOM_TOP_BAR,
    roomPillRow,
  } from "../room-sidebar/listHead";
  import { untrack, type Snippet } from "svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import {
    COMPOSER_BOX,
    COMPOSER_FRAME,
    COMPOSER_LINE,
    COMPOSER_REST,
    COMPOSER_ROW,
    COMPOSER_SLOT,
  } from "../composer/shape";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import type { IconName } from "../../lib/studio/icons";
  import Icon from "../../lib/studio/Icon.svelte";
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import PhoneBarRow from "../phone-bar/PhoneBarRow.svelte";
  import { paneIcons, paneLabel } from "../documents/paneIcons";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import PlacePill from "./PlacePill.svelte";
  import VibeCube from "../home/VibeCube.svelte";
  import { storedRoomTint } from "../rooms/iconTint";
  import { threadsBox } from "../room-layout/threadsBox";
  import KeptThread from "./KeptThread.svelte";
  import { barLine } from "../phone-bar/model";
  import { barStyle } from "../phone-bar/barStyle";
  import SlotRow from "../composer/SlotRow.svelte";
  import { reviewRow, stoppedRow } from "../composer/slotRows";
  import { reviewJumps } from "../waits/doneAction";
  import type { KeptThread as KeptThreadData } from "./keptThread";
  import { isConversationRoom, roomIcon, switcherDms } from "../home/model";
  import { homeText } from "../home/copy";
  import { createRoomLayoutBrowser } from "../room-layout/browser";
  import {
    roomDocumentOpen,
    roomDocumentWidth,
    roomThreadsOpen,
  } from "../room-layout/preview";
  import { restingPane } from "../room-layout/restingPane";
  import { isChatChannelId, isSmartInboxId } from "../../../shared/dm";
  import {
    HEADER_BUTTON,
    HEADER_COMPACT_BUTTON,
    HEADER_COMPACT_LABEL,
    HEADER_CONTAINER,
    HEADER_ICON_BUTTON,
    HEADER_PANEL_TAB,
    HEADER_PANEL_TAB_CLOSE,
    HEADER_PANEL_TAB_CONTENT,
    HEADER_PANEL_TOGGLE_CARD,
    HEADER_PHONE_ICON,
    HEADER_STATUS_SLOT,
    PHONE_THREAD_BAR_SPACE,
    ROOM_LAYOUT_CONTAINER,
    HEADER_TITLE_MIN,
    MESSAGE_AVATAR,
    MESSAGE_ROW,
  } from "./shape";
  import type { BrowserApplicationServices } from "../application/browser";
  /** A room that is still connecting, drawn in the room's own frame (the cells of
   * RoomLayoutFrame: sidebar, chat with its header and composer, the doc on the
   * right) with the name and icon the home already knows, so nothing moves when
   * the state lands. On a phone it is RoomHeader's one row (back, the room's
   * icon, the title over its subtitle, the search and ⋮) and the composer alone at the bottom. */
  let {
    roomId,
    thread = "main",
    services,
    onhome,
    beside = false,
    kept,
    panel,
  }: {
    /** The room's threads list (ThreadsPreview), in the place of the chat and the composer: the phone's panel. It gets whether the
     *  phone's bottom bar floats over its end. */
    panel?: Snippet<[underBar: boolean]>;
    roomId: string | null;
    /** Drawn beside the Home's list (`?inbox=1`): no room sidebar and no doc, as a DM's. */
    beside?: boolean;
    /** The thread the URL opens (?t=): on a phone, main reads the room's name at once. */
    thread?: string;
    /** The thread of a room that is on this phone (keptThread.ts): the picture that slides in. */
    kept?: KeptThreadData;
    services: BrowserApplicationServices;
    onhome(event: MouseEvent): void;
  } = $props();
  const personal = untrack(() => services.personal.state);
  // Phone: the one bar at the bottom (RoomScene's barOn), for the people who have it.
  const phoneBar = untrack(() => services.phoneBar);
  /** The picture that slides in on a phone: nothing of the computer's frame is built for it. */
  const picture = $derived(!!kept || !!panel);
  // A DM's (or a group conversation's) sidebar is your DM list, already known: draw it for real, so it stays put.
  const dm = $derived(
    !!roomId && isConversationRoom(personal.current.me, roomId),
  );
  // The chat channel is receive-only: no call and no composer, as the room will open.
  const channel = $derived(!!roomId && isChatChannelId(roomId));
  const solo = $derived(!!roomId && isSmartInboxId(roomId));
  // The app shell draws what is at the left (the DM list, or the Home's list): this is the right half.
  const half = $derived(dm || beside || solo);
  // Phone: a room's main thread reads its icon and name, like RoomHeader.
  const roomMain = $derived(thread === "main" && !dm);
  const barOn = $derived($phoneBar && !(solo && thread === "main"));
  let cardHeight = $state.raw(0),
    barHeight = $state.raw(0);
  const room = $derived(
    roomId
      ? personal.current.me?.books.find((book) => book.id === roomId)
      : undefined,
  );
  const icon = $derived(room ? roomIcon(room) : undefined);
  /** `icon` for PlacePill, whose own snippet has that name. */
  const pictureUrl = $derived(icon ?? null);
  const me = $derived(personal.current.me);
  const member = $derived(
    !!me && !!room?.members?.split(",").includes(me.email),
  );
  // A DM: the other person's face (you in "Você"), the same entry your DM list draws.
  const peer = $derived(
    dm ? switcherDms(me).find((entry) => entry.room.id === roomId) : undefined,
  );
  // A DM is named after the other person (yours reads "Você"/"You" in the app's language), as its header will be:
  // the row's own title is the pair's ("Gui · Ana", src/dm.ts).
  const title = $derived(
    peer
      ? peer.self
        ? homeText(services.language, "you")
        : peer.name
      : (room?.title ?? ""),
  );
  const en = $derived(services.language === "en");
  const t = (text: string, vars?: Record<string, string | number>) =>
    services.t(text, vars);
  /** The row of the composer's slot as the thread will open with it. A mention has none: the thread is read as it opens
   *  (shared state's `read`). A question has none either: its thread is not drawn as a picture (keptThread.ts). */
  const waitingRow = $derived.by(() => {
    if (!kept) return null;
    const waits = (me?.waits ?? []).filter(
      (wait) => wait.book_id === roomId && wait.thread === thread,
    );
    const stuck = waits.find((wait) => wait.ref.startsWith("b")),
      jumps = reviewJumps(waits);
    return stuck
      ? stoppedRow(t, { note: stuck.text, done: () => {} })
      : jumps.length
        ? reviewRow(jumps, 0, t)
        : null;
  });
  const browser = typeof window === "undefined" ? undefined : window;
  // The pane as the room will open it (Gimenes #3938). The smart Inbox only has its doc.
  const documentOpen = $derived(!dm && !beside && roomDocumentOpen(browser));
  // The threads bar as the room will open it: closed (B) draws no bar, the chat takes its place.
  const threadsOpen = roomThreadsOpen(browser);
  const closedBox = $derived(half ? $threadsBox : !threadsOpen);
  const savedPane = restingPane(
    browser ? createRoomLayoutBrowser(browser).storage : null,
  );
  const documentPane = $derived(solo ? "doc" : savedPane);
  // A room's bar (not a DM, a group conversation or the smart Inbox): the room's actions and the invite.
  const roomBar = $derived(!dm && !solo);
  // A room's thread has its status first on the right, beside the Inbox's list too.
  const statusSlot = $derived(roomBar && thread !== "main");
  // Phone: a thread of a room (the smart Inbox's too): the room's name over the thread's title (RoomHeader's threadBar).
  const phoneThread = $derived(!dm && thread !== "main");
  // Phone: the room's foot bar, the same in its main chat and its threads (RoomHeader's footBar): not a DM, a group, the
  // smart Inbox's main or the chat channel's. Its panes leave the top bar.
  const phoneFoot = $derived(
    !barOn && !dm && (thread !== "main" || (!solo && !channel)),
  );
  // As RoomHeader's roomThreads: the smart Inbox and the chat channel have no threads list.
  const phoneThreads = $derived(!solo && !channel);
</script>

{#snippet composerIcon(icon: IconName)}<span
    class="flex size-8 shrink-0 items-center justify-center self-end"
    ><Icon {icon} size={16} /></span
  >{/snippet}
{#snippet mark(size: string, square = "")}
  {#if peer}<Avatar
      subject={{ kind: "person", email: peer.email, version: peer.version }}
      size="xs"
      class={size}
    />{:else if title}<Avatar
      subject={{ kind: "room", title, picture: icon }}
      size="xs"
      class={[size, square].join(" ")}
    />{:else}<Skeleton
      class={["shrink-0 rounded-md", size, square].join(" ")}
    />{/if}
{/snippet}

<!-- The top bar's + (RoomNewThread), inert while the room loads. -->
{#snippet newThread()}<IconButton size="icon-xs" label={t("Nova thread")}
    ><Icon icon="plus" /></IconButton
  >{/snippet}

<!-- The box's top row: + for a member, then ◫ (Sidebar's barActions). -->
{#snippet listActions()}{#if member}{@render newThread()}{/if}<IconButton
    size="icon"
    label={t("Recolher threads")}><Icon icon="layout-left" /></IconButton
  >{/snippet}

{#snippet desktopIcon(icon: IconName, extra = "")}
  <span
    data-bar-slot
    class={[
      buttonVariants({ variant: "ghost", size: HEADER_ICON_BUTTON }),
      "text-muted-foreground",
      extra,
    ]}><Icon {icon} size={18} /></span
  >
{/snippet}

{#snippet phoneIcon(icon: IconName)}
  <span data-bar-slot class={[HEADER_PHONE_ICON, "grid place-items-center"]}
    ><Icon {icon} size={20} class="size-4" /></span
  >
{/snippet}

{#snippet line(width: string, height = "h-3")}
  <Skeleton class={[height, width, "rounded-full"].join(" ")} />
{/snippet}

<div
  data-room-skeleton
  class={[
    "grid h-full min-h-0 w-full min-w-0 grid-cols-[minmax(0,1fr)] overflow-hidden bg-background font-sans text-sm text-foreground [container-type:inline-size] md:bg-sidebar",
    ROOM_LAYOUT_CONTAINER,
  ]}
>
  <!-- Desktop: the room's one frame (RoomLayoutFrame): sidebar, one top bar over
       chat and doc, hairlines between. Phones: just the chat column below. -->
  <div
    class={[
      "contents md:grid md:min-h-0 md:grid-cols-[auto_minmax(0,1fr)_auto] md:grid-rows-[var(--spacing-room-header)_minmax(0,1fr)] md:overflow-hidden md:bg-background",
      // The frame's inset is a margin, not the root's padding: the root is the room layout's container, as wide as
      // RoomLayoutFrame's, so `@6xl/room-layout` and the doc column's `cqw` match the room's (msg 3382).
      "md:my-2 md:mr-2",
      !half && "md:ml-px",
      // A DM: the app shell draws the DM list and the frame around it (AppShell); this is its right half.
      half
        ? "md:rounded-r-surface md:in-data-list-beside:ml-px md:in-data-list-beside:rounded-surface"
        : "md:rounded-surface md:shadow-edge",
    ]}
  >
    <!-- Sidebar: the room's thread list as it will land (InboxList): the top bar (the search, always open, and the +)
         and the pills, drawn by the same components with the same classes and pills (room-sidebar/listHead.ts), inert,
         then the rows' skeleton. The room's name is in the central bar. -->
    <!-- A DM's list is AppShell's, drawn beside this already (the same instance as on the Inbox): its box keeps its place
         under the top bar, as in RoomLayoutFrame (`data-list-space`). -->
    {#if half}<div
        aria-hidden="true"
        class="hidden w-[280px] md:col-start-1 md:row-start-2 md:in-data-list-open:block"
      ></div>{/if}
    {#if !half && threadsOpen && !picture}<aside
        aria-hidden="true"
        class="hidden m-2 w-room-sidebar min-h-0 flex-col gap-6 overflow-hidden rounded-xl border border-border bg-background p-2 text-sidebar-foreground md:col-start-1 md:row-start-2 md:flex"
      >
        <div
          inert
          data-room-skeleton-list
          class="-mx-2 flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <ListTopBar
            value={NO_SEARCH}
            label={t("Buscar na sala")}
            members={[]}
            me=""
            vb={{ t, name: (email) => email, avatarVersion: () => null }}
            action={listActions}
            class={ROOM_TOP_BAR}
          />
          <!-- The pill the loaded list opens on (InboxList), so it does not change when the room comes. -->
          <ListPills
            pills={roomPillRow(ROOM_PILL_IDS, t)}
            active={roomId ? pillMemory.room(roomId, ROOM_PILL_IDS) : "you"}
            onpick={() => {}}
            label={t("Threads da sala")}
            class={ROOM_PILLS}
          />
          <InboxSkeleton />
        </div>
        <div
          class="mt-auto flex flex-col gap-0.5 rounded-xl bg-sidebar-accent/50 p-1"
        >
          <div class="flex h-11 items-center gap-2.5 px-2.5">
            <Skeleton class="size-7 shrink-0 rounded-full" />
            {@render line("w-28", "h-2.5")}
          </div>
        </div>
      </aside>{/if}

    {#if !picture}<header
        data-room-skeleton-header
        aria-hidden="true"
        class={[
          HEADER_CONTAINER,
          // `isolate` and `overflow-clip`: the place's glow (PlacePill) is behind the bar's content and ends with the bar.
          "pointer-events-none isolate hidden min-w-0 items-center gap-1 overflow-clip border-b border-border pr-3 pl-5 md:col-start-1 md:col-end-3 md:row-start-1 md:flex",
        ]}
      >
        <!-- The title in a box that may shrink under its minimum, as RoomHeader's: in a narrow bar the slots keep the bar's
           end and overlap the title, rather than running past the end (msg 3382). -->
        <div class="flex min-w-0 flex-1 basis-0 items-center gap-1">
          <!-- ◫, as RoomHeader draws it with the threads box closed, so the title does not move when the room lands. -->
          {#if closedBox}<span
              class="-ml-2 grid size-8 shrink-0 place-items-center text-muted-foreground"
              ><Icon icon="layout-left" size={18} /></span
            >{/if}
          <!-- ← →, as RoomHeader's HistoryButtons. -->
          <span
            class={[
              "flex shrink-0 text-muted-foreground",
              closedBox ? "" : "-ml-2",
            ].join(" ")}
            >{#each ["arrow-left", "arrow-right"] as const as icon (icon)}<span
                class="grid size-8 place-items-center"
                ><Icon {icon} size={18} /></span
              >{/each}</span
          >
          {#if half}<span
              class="ml-1 flex min-w-0 shrink-0 items-center gap-1.5"
              ><PlacePill title="Inbox" tint="purple" round
                >{#snippet icon()}<VibeCube size="xs" />{/snippet}</PlacePill
              ><Icon
                icon="chevron-right"
                size={14}
                class="shrink-0 text-subtle-foreground"
              /></span
            >{/if}
          <div
            data-header-title
            class={["flex flex-1 basis-0 items-center", HEADER_TITLE_MIN]}
          >
            {#if solo && thread === "main"}<span
                class="flex min-w-0 flex-col leading-5"
                ><b class="truncate text-sm font-semibold">chat</b><span
                  class="truncate text-xs text-muted-foreground"
                  >{t("Seu Inbox · avisos, novidades e resumo")}</span
                ></span
              >{:else}
              {#if half || !title}{@render mark("size-6")}{/if}
              <span class={["flex min-w-0 items-center gap-1", half && "pl-1"]}>
                {#if !half && title}<PlacePill
                    {title}
                    tint={storedRoomTint(room?.tint, room?.icon_tint)}
                    guess={{ icon: pictureUrl }}
                    >{#snippet icon()}{@render mark(
                        "size-5",
                      )}{/snippet}</PlacePill
                  >{:else if title}<span
                    class="max-w-56 min-w-0 truncate font-medium">{title}</span
                  >
                {:else}{@render line("w-24")}{/if}
                {#if !dm && thread !== "main"}
                  <Icon
                    icon="chevron-right"
                    size={14}
                    class="shrink-0 text-subtle-foreground"
                  />
                  {@render line("w-40")}
                {/if}
              </span>
            {/if}
          </div>
        </div>
        <!-- The loaded bar's slots, in its order and sizes (RoomHeader), from what the route already says (Gimenes msg
           3287): a thread's status, the room's actions (the star only in the room, not beside the Inbox's list), the
           invite, the call, ⋮ without hover, ◫. Nothing here is added or removed when the room lands. -->
        {#if statusSlot}<Skeleton
            data-bar-slot
            class={HEADER_STATUS_SLOT}
          />{/if}
        {#if roomBar && !beside}{@render desktopIcon("star-01")}{/if}
        {#if roomBar}{#each ["link-01", "zap"] as const as icon (icon)}
            {@render desktopIcon(icon)}
          {/each}{/if}
        {#if roomBar && member}{@render desktopIcon("user-plus-01")}{/if}
        {#if !channel && !room?.in_call}<span
            data-bar-slot
            class={[
              buttonVariants({ variant: "ghost", size: HEADER_BUTTON }),
              HEADER_COMPACT_BUTTON,
              "text-muted-foreground",
            ]}
            ><Icon icon="phone" /><span class={HEADER_COMPACT_LABEL}
              >{t("Call")}</span
            ></span
          >{/if}
        {#if thread !== "main" && member}{@render desktopIcon(
            "dots-vertical",
            "[@media(hover:hover)]:hidden",
          )}{/if}
        <!-- ◫ with the panel shut, hidden where the card beside the chat shows: RoomHeader's rule on the same container. -->
        {#if !documentOpen}{@render desktopIcon(
            "layout-right",
            HEADER_PANEL_TOGGLE_CARD,
          )}{/if}
        {#if solo}{@render desktopIcon(
            "cpu-chip-01",
            "size-9 rounded-full",
          )}{/if}
      </header>{/if}

    <main
      class={[
        "flex min-h-0 min-w-0 flex-col bg-background md:col-start-2 md:row-start-2",
        // The chat goes on behind the bar, as in RoomLayoutFrame.
        barOn && "max-md:*:data-under-phone-bar:mb-[calc(var(--phone-bar)*-1)]",
      ]}
      use:barStyle={barOn ? cardHeight + barHeight : undefined}
    >
      <!-- Phones: RoomHeader's row, in RoomLayoutFrame's header cell. -->
      {#if barOn}<div
          class="pt-[env(safe-area-inset-top)] md:hidden"
        ></div>{/if}
      <header
        data-room-skeleton-phone-header
        hidden={barOn || undefined}
        class={[
          "flex min-w-0 shrink-0 items-center gap-1 border-b border-border bg-background px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:hidden",
          barOn && "hidden!",
        ]}
      >
        <IconButton
          label={t("Suas salas")}
          size="icon"
          class={HEADER_PHONE_ICON}
          onclick={onhome}><Icon icon="arrow-left" size={20} /></IconButton
        >
        <div
          data-phone-title
          class="flex min-w-0 flex-1 basis-0 items-center justify-start gap-2 px-1.5 py-1"
        >
          {#if peer && title}<RoomAvatar
              {title}
              {icon}
              person={peer}
              lang={en ? "en" : "pt"}
              surface="background"
            />{:else if !dm && title}<RoomAvatar
              {title}
              {icon}
              lang={en ? "en" : "pt"}
              surface="background"
            />{:else}<!-- RoomAvatar's size (md, 36px): the bar does not grow when the name lands. --><Skeleton
              class="size-9 shrink-0 rounded-[0.6875rem]"
            />{/if}
          <!-- Match the loaded phone title (RoomHeader). A thread: the room's name on a small line, the thread's title in
               bold under it. The thread name and task count arrive with the room. -->
          {#if phoneThread}<span
              class="flex min-w-0 flex-1 flex-col items-start"
              ><span
                class="flex h-4 max-w-full min-w-0 items-center text-xs leading-4 font-medium text-muted-foreground"
                >{#if solo}<span class="truncate">chat</span
                  >{:else if title}<span class="truncate">{title}</span
                  >{:else}{@render line(
                    "w-20",
                    "h-2.5",
                  )}{/if}{#if kept?.tasks}<Icon
                    icon="chevron-right"
                    size={12}
                    class="shrink-0 text-subtle-foreground"
                  /><span class="min-w-0 shrink-[2] truncate font-normal"
                    >{t("{done} de {total} tarefas", kept.tasks)}</span
                  >{/if}</span
              ><span class="flex h-5 max-w-full min-w-0 items-center"
                >{#if kept?.title}<b
                    class="truncate text-base leading-5 font-semibold"
                    >{kept.title}</b
                  >{:else}{@render line("w-32 max-w-full")}{/if}</span
              ></span
            >{:else}<span class="flex min-w-0 flex-col items-start">
              <span
                class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
                >{#if solo && thread === "main"}<span class="truncate"
                    >chat</span
                  >{:else if panel}<span class="min-w-0 truncate"
                    >{t("Threads")}</span
                  >{:else if title}<span class="truncate">{title}</span
                  >{:else}<span class="flex h-5 min-w-0 items-center"
                    >{@render line("w-32 max-w-full")}</span
                  >{/if}</span
              >
              {#if solo && thread === "main"}<span
                  class="max-w-full truncate text-xs leading-4 text-muted-foreground"
                  >{t("Seu Inbox · resumo só seu")}</span
                >{:else if panel}<span
                  class="max-w-full truncate text-xs leading-4 text-muted-foreground"
                  >{title}</span
                >{:else if roomMain}<span class="flex h-4 items-center"
                  >{@render line("w-24", "h-2.5")}</span
                >{/if}
            </span>{/if}
        </div>
        <span aria-hidden="true" class="flex shrink-0 items-center gap-1">
          <!-- With the foot bar the top bar is ← title · search · ⋮: the panes are in the foot bar and ⋮. -->
          {#if solo && !phoneFoot}{@render phoneIcon("cpu-chip-01")}{/if}
          {#if !dm && !phoneFoot}{@render phoneIcon(paneIcons.doc)}{/if}
          {#if !dm && !solo && !phoneFoot}{@render phoneIcon(
              paneIcons.people,
            )}{/if}
          {@render phoneIcon("search-md")}
          {@render phoneIcon("dots-vertical")}
        </span>
      </header>

      {#if panel}{@render panel(barOn)}{:else if kept}<KeptThread
          {kept}
          {services}
          underBar={barOn}
        />{:else}<div
          data-under-phone-bar={barOn ? "" : undefined}
          class={[
            "flex min-h-0 flex-1 flex-col overflow-hidden px-4 md:px-6",
            barOn && "max-md:pb-(--phone-bar)",
          ]}
        >
          <div
            class="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center"
          >
            {@render mark("size-12", "rounded-xl")}
            <!-- The name's line is there before the name lands, so "Carregando…" does not move. -->
            <p class="m-0 min-h-6 max-w-full truncate text-base font-semibold">
              {title}
            </p>
            <p
              role="status"
              class="m-0 text-muted-foreground motion-safe:animate-pulse"
            >
              {t("Carregando…")}
            </p>
          </div>
          <!-- Messages as Message.svelte draws them: a 40px avatar, the name and time, the text (room-shell/shape.ts). Under the
               last one, the line that a loaded chat keeps there (24px, chat/presenceLine.ts) and the chat's own 24px. -->
          <div aria-hidden="true" class="flex flex-col gap-1 pb-12">
            {#each [["w-24", "w-3/5", "w-2/5"], ["w-32", "w-4/5", ""], ["w-20", "w-1/2", ""]] as [name, body, more] (name)}
              <!-- mt-5 pt-1: a message group's gap (chat/Message.svelte). -->
              <div class="mt-5 px-3 pt-1">
                <div class={MESSAGE_ROW}>
                  <div class={MESSAGE_AVATAR}>
                    <Skeleton class={HEADER_PHONE_ICON} />
                  </div>
                  <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
                    <span class="flex items-center gap-2"
                      >{@render line(name, "h-3")}{@render line(
                        "w-10",
                        "h-2.5",
                      )}</span
                    >
                    {@render line(body)}
                    {#if more}{@render line(more)}{/if}
                  </div>
                </div>
              </div>
            {/each}
          </div>
        </div>{/if}

      <!-- The composer, alone at the bottom on phones: it carries the home-bar inset. -->
      <div
        aria-hidden="true"
        bind:offsetHeight={cardHeight}
        class={[
          "shrink-0",
          barOn && "max-md:z-10",
          // The foot bar's place carries the home-bar inset (RoomLayoutFrame's composer cell with tabs).
          !phoneFoot && !barOn && "max-md:pb-[env(safe-area-inset-bottom)]",
        ]}
      >
        <!-- The composer's own shape (composer/shape.ts), so nothing moves when it loads. -->
        {#if !channel && !panel}<div
            class={[barOn ? "max-md:hidden" : "max-md:contents", COMPOSER_SLOT]}
          >
            <div class={COMPOSER_FRAME}>
              <div
                data-chat-box-skeleton
                class={["flex flex-col text-muted-foreground", COMPOSER_BOX]}
              >
                {#if waitingRow}<div
                    data-composer-slot
                    class="border-b border-border font-sans text-sm text-foreground"
                  >
                    <SlotRow row={waitingRow} />
                  </div>{/if}
                <div
                  class={[
                    "flex items-center",
                    picture ? "gap-0.5" : "gap-2",
                    COMPOSER_ROW,
                  ]}
                >
                  {#if picture}<!-- As ChatField draws it with no text. -->{@render composerIcon(
                      "plus",
                    )}<span
                      class={[
                        "flex min-w-0 flex-1 items-center truncate px-1.5 text-[17px] leading-6 text-subtle-foreground",
                        COMPOSER_LINE,
                      ]}>{t("Mensagem…")}</span
                    >{@render composerIcon("face-smile")}{@render composerIcon(
                      "microphone-01",
                    )}{:else}
                    <span
                      class={[
                        "flex min-w-0 flex-1 items-center truncate pl-2.5",
                        COMPOSER_LINE,
                      ]}>{t("Mensagem…")}</span
                    >
                    <Skeleton class="h-8 w-16 rounded-full" />{/if}
                </div>
              </div>
            </div>
          </div>{/if}
        {#if barOn}<!-- The composer at rest (ComposerForm): only what waits for you, over the bar. -->
          {#if waitingRow}<div class={[COMPOSER_REST, "md:hidden"]}>
              <div
                data-chat-box
                data-chat-box-skeleton
                class={["flex flex-col text-muted-foreground", COMPOSER_BOX]}
              >
                <div
                  data-composer-slot
                  class="font-sans text-sm text-foreground"
                >
                  <SlotRow row={waitingRow} />
                </div>
              </div>
            </div>{/if}{/if}
        <!-- A phone with the foot bar: the room's place for it, and the bar (RoomHeader) with its items. -->
        {#if phoneFoot}{#if !panel}<div
              class={["md:hidden", PHONE_THREAD_BAR_SPACE]}
            ></div>{/if}
          <PhoneBar aria-hidden="true" inert
            ><PhoneBarItem
              label={t("Inbox")}
              icon="cube"
              vivid
              {t}
            />{#if phoneThreads}<PhoneBarItem
                label={t("Threads")}
                icon="layers-two-01"
                active={!!panel}
                {t}
              />{/if}<PhoneBarItem
              label={t("Chat")}
              icon="message-dots-square"
              active={!panel}
              {t}
            /><PhoneBarItem
              label={paneLabel("doc", en)}
              icon={paneIcons.doc}
              {t}
            /><PhoneBarItem
              label={t("Mais")}
              icon="dots-horizontal"
              {t}
            /></PhoneBar
          >{/if}
      </div>
      {#if barOn}<div
          bind:offsetHeight={barHeight}
          class="z-10 shrink-0 md:hidden"
        >
          <PhoneBarRow
            {t}
            title={panel
              ? t("Threads")
              : phoneThread
                ? (kept?.title ?? "")
                : title}
            line={barLine(
              {
                waiting: !!waitingRow,
                draft: null,
                normal: !panel && !phoneThread ? "" : solo ? "chat" : title,
              },
              t,
            )}
            pencil={channel || !member
              ? null
              : {
                  label: panel ? t("Nova thread") : t("Escrever mensagem"),
                  draft: false,
                }}
            onback={onhome}
            subtitle={roomMain && !panel && !channel}
            >{#snippet loading(width = "w-32 max-w-full")}{@render line(
                width,
              )}{/snippet}</PhoneBarRow
          >
        </div>{/if}
    </main>

    <!-- The open panel has its own header, in the same column as the pane. -->
    {#if documentOpen && !picture}<section
        data-room-skeleton-document
        aria-hidden="true"
        use:roomDocumentWidth={documentPane}
        class={[
          "pointer-events-none hidden min-h-0 flex-col",
          threadsOpen
            ? "animate-room-document-width"
            : "animate-room-document-width-closed",
          "border-l border-border md:col-start-3 md:row-span-2 md:row-start-1 md:flex",
        ]}
      >
        <div
          class="flex h-room-header shrink-0 items-center gap-1 border-b border-border pr-3 pl-2"
        >
          <span
            class={[
              HEADER_PANEL_TAB,
              HEADER_PANEL_TAB_CONTENT,
              "relative flex shrink-0 items-center border-border bg-card text-sm font-medium text-card-foreground",
            ]}
            ><Icon icon={paneIcons[documentPane]} size={14} />{paneLabel(
              documentPane,
              en,
            )}<span
              class={[
                HEADER_PANEL_TAB_CLOSE,
                "grid place-items-center text-muted-foreground",
              ]}><Icon icon="x" size={14} /></span
            ></span
          >
          {@render desktopIcon("plus")}
          <span class="flex-1"></span>
          {#if documentPane === "doc"}{@render desktopIcon("expand-01")}{/if}
          {@render desktopIcon("layout-right")}
        </div>
        <div class="flex flex-col gap-3 px-4 pt-4">
          {@render line("w-2/5", "h-4")}
          {@render line("w-full")}
          {@render line("w-3/5")}
        </div>
      </section>{/if}
  </div>
</div>
